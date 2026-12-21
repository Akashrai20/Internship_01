'use strict';

const { nowIso } = require('../utils/ids');
const { memoryStore } = require('../store/memoryStore');
const { runWithJobIdempotency } = require('./idempotencyService');
const mockVomyraService = require('./mockVomyraService');

/**
 * Maps an internal approved callback job into the local mock Initiate Call
 * (POST /v1/calls) request body contract.
 * (Exact live Vomyra field names could not be directly verified; see README.md.)
 */
function buildVomyraRequestPayload(job) {
  return {
    phone_number: job.phoneNumber,
    assistant_id: job.assistantId,
    ...(job.customerName !== undefined ? { customer_name: job.customerName } : {}),
    additional_data: {
      ...job.additionalData,
      job_id: job.jobId,
      webhook_source: job.webhookSource
    },
    simulate_outcome: job.simulateOutcome
  };
}

/**
 * Processes a validated, approved callback job with idempotency and per-job
 * concurrency protection, calling only the local mock Vomyra service.
 */
async function processApprovedCallbackJob(jobPayload) {
  return runWithJobIdempotency({
    jobId: jobPayload.jobId,
    idempotencyKey: jobPayload.idempotencyKey,
    initialJobData: {
      approved: jobPayload.approved,
      phoneNumber: jobPayload.phoneNumber,
      assistantId: jobPayload.assistantId,
      ...(jobPayload.customerName !== undefined ? { customerName: jobPayload.customerName } : {}),
      webhookSource: jobPayload.webhookSource,
      simulateOutcome: jobPayload.simulateOutcome
    },
    onDuplicate: (job, reason) => {
      const label = reason === 'concurrent_duplicate'
        ? 'Concurrent duplicate delivery suppressed; reused in-flight job result.'
        : 'Duplicate webhook replay suppressed; no new mock call created.';

      memoryStore.appendStatusEvent({
        jobId: job.jobId,
        callId: job.callId,
        status: 'duplicate_suppressed',
        callStatus: job.callStatus,
        message: label
      });
    },
    execute: async (jobRecord) => {
      memoryStore.appendStatusEvent({
        jobId: jobRecord.jobId,
        callId: null,
        status: 'processing',
        message: `Approved callback job accepted from ${jobRecord.webhookSource}; initiating local mock call.`
      });

      const vomyraPayload = buildVomyraRequestPayload(jobPayload);

      try {
        const mockResponse = await mockVomyraService.initiateCall(vomyraPayload, {
          onAttempt: () => {
            jobRecord.providerAttemptCount += 1;
          }
        });
        const createdCall = mockResponse.data;

        jobRecord.status = 'initiated';
        jobRecord.callId = createdCall.id;
        jobRecord.callStatus = createdCall.status;
        jobRecord.error = null;
        jobRecord.updatedAt = nowIso();

        memoryStore.appendStatusEvent({
          jobId: jobRecord.jobId,
          callId: createdCall.id,
          status: 'initiated',
          callStatus: createdCall.status,
          message: `Mock Vomyra call ${createdCall.id} queued successfully.`
        });

        return {
          job: jobRecord,
          call: createdCall,
          error: null
        };
      } catch (err) {
        const normalizedError = {
          code: err?.code || 'mock_provider_failure',
          statusCode: err?.statusCode || 502,
          message: err?.message || 'Mock Vomyra call initiation failed.'
        };

        jobRecord.status = 'failed';
        jobRecord.callId = null;
        jobRecord.callStatus = 'failed';
        jobRecord.error = normalizedError;
        jobRecord.updatedAt = nowIso();

        memoryStore.appendStatusEvent({
          jobId: jobRecord.jobId,
          callId: null,
          status: 'failed',
          callStatus: 'failed',
          message: normalizedError.message,
          error: normalizedError
        });

        return {
          job: jobRecord,
          call: null,
          error: normalizedError
        };
      }
    }
  });
}

module.exports = {
  buildVomyraRequestPayload,
  processApprovedCallbackJob
};
