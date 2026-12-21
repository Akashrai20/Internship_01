'use strict';

const AppError = require('../utils/AppError');
const { memoryStore } = require('../store/memoryStore');
const mockVomyraService = require('../services/mockVomyraService');

/**
 * POST /v1/calls
 * Direct local mock endpoint simulating the Vomyra Initiate Call API.
 * Exact live docs could not be fetched directly; see README.md for caveats.
 * Never calls api.vomyra.com or requires a real API key.
 */
async function createMockCall(req, res, next) {
  try {
    const result = await mockVomyraService.initiateCall(req.body);
    const createdCall = result.data;
    const jobId = createdCall.additional_data?.job_id || null;

    memoryStore.appendStatusEvent({
      jobId,
      callId: createdCall.id,
      status: 'initiated',
      callStatus: createdCall.status,
      message: `Mock Vomyra call ${createdCall.id} created via local /v1/calls endpoint.`
    });

    return res.status(201).json(result);
  } catch (err) {
    if (err && err.code === 'mock_provider_failure') {
      const jobId = req.body?.additional_data?.job_id || null;
      memoryStore.appendStatusEvent({
        jobId,
        callId: null,
        status: 'failed',
        callStatus: 'failed',
        message: err.message,
        error: {
          code: err.code,
          statusCode: err.statusCode,
          message: err.message
        }
      });
    }
    return next(err);
  }
}

/**
 * GET /api/calls and GET /v1/calls
 * Returns all stored mock Vomyra calls.
 */
function listCalls(req, res) {
  const calls = memoryStore.listCalls();
  return res.status(200).json({
    success: true,
    count: calls.length,
    providerAttempts: memoryStore.stats.totalProviderAttempts,
    data: calls
  });
}

/**
 * GET /api/calls/:callId and GET /v1/calls/:callId
 * Retrieves a single mock call record by its generated fictional Call ID.
 */
function getCallById(req, res, next) {
  const call = memoryStore.calls.get(req.params.callId);
  if (!call) {
    return next(
      new AppError({
        message: `Mock call not found: ${req.params.callId}`,
        statusCode: 404,
        code: 'call_not_found'
      })
    );
  }

  return res.status(200).json({
    success: true,
    data: call
  });
}

/**
 * GET /api/jobs
 * Lists all accepted callback jobs with delivery and provider attempt counts.
 */
function listJobs(req, res) {
  const jobs = memoryStore.listJobs();
  return res.status(200).json({
    success: true,
    count: jobs.length,
    data: jobs
  });
}

/**
 * GET /api/jobs/:jobId
 * Retrieves a single processed or in-flight callback job by jobId.
 */
function getJobById(req, res, next) {
  const job = memoryStore.jobs.get(req.params.jobId);
  if (!job) {
    return next(
      new AppError({
        message: `Callback job not found: ${req.params.jobId}`,
        statusCode: 404,
        code: 'job_not_found'
      })
    );
  }

  return res.status(200).json({
    success: true,
    data: job
  });
}

module.exports = {
  createMockCall,
  listCalls,
  getCallById,
  listJobs,
  getJobById
};
