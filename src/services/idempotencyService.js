'use strict';

const AppError = require('../utils/AppError');
const { nowIso } = require('../utils/ids');
const { memoryStore } = require('../store/memoryStore');

/**
 * Local single-process, in-memory idempotency helper (not distributed locking).
 *
 * Runs `execute` at most once per `jobId`, even when multiple identical requests
 * arrive concurrently in the same event-loop tick or replay after completion.
 *
 * Different `jobId` values never block each other (per-job lock, no global mutex).
 *
 * Correctness relies on Node.js executing all Map checks and reservations
 * synchronously before the first `await`.
 */
async function runWithJobIdempotency({
  jobId,
  idempotencyKey = null,
  initialJobData = {},
  execute,
  onDuplicate
}) {
  // Prevent the same explicit idempotency key from being reused across two different jobs.
  if (idempotencyKey) {
    const boundJobId = memoryStore.idempotencyKeyToJobId.get(idempotencyKey);
    if (boundJobId && boundJobId !== jobId) {
      throw new AppError({
        message: `Idempotency key "${idempotencyKey}" is already bound to a different job (${boundJobId}).`,
        statusCode: 409,
        code: 'idempotency_key_conflict',
        details: { idempotencyKey, existingJobId: boundJobId, requestedJobId: jobId }
      });
    }
  }

  // Case 1: Another request for the exact same job is currently in-flight.
  const activePromise = memoryStore.inFlightJobs.get(jobId);
  if (activePromise) {
    const existingJob = memoryStore.jobs.get(jobId);
    if (existingJob) {
      existingJob.deliveryCount += 1;
    }

    const settledResult = await activePromise;
    memoryStore.stats.duplicateDeliveriesSuppressed += 1;
    if (onDuplicate) {
      onDuplicate(settledResult.job, 'concurrent_duplicate');
    }

    return {
      ...settledResult,
      duplicate: true,
      duplicateType: 'concurrent'
    };
  }

  // Case 2: This job has already finished (initiated or failed).
  const finishedJob = memoryStore.jobs.get(jobId);
  if (finishedJob) {
    finishedJob.deliveryCount += 1;
    memoryStore.stats.duplicateDeliveriesSuppressed += 1;
    if (onDuplicate) {
      onDuplicate(finishedJob, 'replay');
    }

    return {
      job: finishedJob,
      call: finishedJob.callId ? memoryStore.calls.get(finishedJob.callId) || null : null,
      error: finishedJob.error || null,
      duplicate: true,
      duplicateType: 'replay'
    };
  }

  // Case 3: First delivery for this job — reserve synchronously before any `await`.
  if (idempotencyKey) {
    memoryStore.idempotencyKeyToJobId.set(idempotencyKey, jobId);
  }

  const timestamp = nowIso();
  // Spread caller metadata first so protected lifecycle/tracking fields cannot be overwritten.
  const jobRecord = {
    ...initialJobData,
    jobId,
    idempotencyKey,
    status: 'processing',
    callId: null,
    callStatus: null,
    deliveryCount: 1,
    providerAttemptCount: 0,
    error: null,
    createdAt: timestamp,
    updatedAt: timestamp
  };

  memoryStore.jobs.set(jobId, jobRecord);

  // Defer starting execute() to a microtask so inFlightJobs is populated
  // synchronously before any line of execute() runs.
  const executionPromise = Promise.resolve().then(async () => {
    try {
      return await execute(jobRecord);
    } catch (err) {
      if (jobRecord.status === 'processing') {
        jobRecord.status = 'failed';
        jobRecord.callId = null;
        jobRecord.callStatus = 'failed';
        jobRecord.error = {
          code: (err && err.code) || 'execution_error',
          statusCode: (err && err.statusCode) || 500,
          message: (err && err.message) || 'Callback job execution failed unexpectedly.'
        };
        jobRecord.updatedAt = nowIso();
      }
      throw err;
    } finally {
      if (memoryStore.inFlightJobs.get(jobId) === executionPromise) {
        memoryStore.inFlightJobs.delete(jobId);
      }
    }
  });

  memoryStore.inFlightJobs.set(jobId, executionPromise);

  const firstResult = await executionPromise;
  return {
    ...firstResult,
    duplicate: false,
    duplicateType: null
  };
}

module.exports = {
  runWithJobIdempotency
};
