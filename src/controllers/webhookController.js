'use strict';

const AppError = require('../utils/AppError');
const { memoryStore } = require('../store/memoryStore');
const { validateWebhookPayload } = require('../validators/webhookValidator');
const { processApprovedCallbackJob } = require('../services/callbackProcessor');

/**
 * POST /api/webhooks/callback-job
 * n8n-compatible webhook endpoint that accepts fictional approved callback jobs.
 */
async function handleCallbackJobWebhook(req, res, next) {
  try {
    const validation = validateWebhookPayload(req.body, req.headers);

    if (!validation.valid) {
      memoryStore.stats.rejectedWebhooks += 1;

      if (validation.jobId) {
        memoryStore.appendStatusEvent({
          jobId: validation.jobId,
          callId: null,
          status: 'rejected',
          message: validation.message,
          error: {
            code: validation.code,
            message: validation.message
          }
        });
      }

      return next(
        new AppError({
          message: validation.message,
          statusCode: validation.statusCode,
          code: validation.code,
          details: validation.details
        })
      );
    }

    const result = await processApprovedCallbackJob(validation.value);
    const { job, call, error, duplicate, duplicateType } = result;

    const responseData = {
      jobId: job.jobId,
      callId: job.callId,
      status: job.status,
      callStatus: job.callStatus,
      deliveryCount: job.deliveryCount,
      providerAttemptCount: job.providerAttemptCount,
      ...(call ? { call } : {})
    };

    if (error) {
      return res.status(error.statusCode || 502).json({
        success: false,
        duplicate,
        duplicateType,
        message: duplicate
          ? 'Duplicate delivery matched a previously failed callback job; no new mock call was attempted.'
          : 'Callback job failed during local mock Vomyra call initiation.',
        data: responseData,
        error: {
          code: error.code,
          message: error.message
        }
      });
    }

    const httpStatus = duplicate ? 200 : 201;
    return res.status(httpStatus).json({
      success: true,
      duplicate,
      duplicateType,
      message: duplicate
        ? 'Duplicate delivery suppressed; returning existing mock Vomyra call.'
        : 'Mock Vomyra callback call initiated successfully.',
      data: responseData
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  handleCallbackJobWebhook
};
