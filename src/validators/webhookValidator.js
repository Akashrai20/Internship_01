'use strict';

const {
  E164_PHONE_REGEX,
  OBJECT_ID_REGEX,
  isPlainObject
} = require('./vomyraCallValidator');

const JOB_ID_REGEX = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;

/**
 * Validates an incoming n8n-compatible callback webhook request body and headers.
 *
 * Distinguishes between:
 * - validation_error (400): malformed or missing required fields
 * - job_not_approved (403): valid jobId, but approved === false or approvalStatus !== "approved"
 */
function validateWebhookPayload(body, headers = {}) {
  if (!isPlainObject(body)) {
    return {
      valid: false,
      statusCode: 400,
      code: 'validation_error',
      message: 'Webhook payload must be a JSON object.',
      details: [{ field: 'body', message: 'Expected a JSON object.' }],
      jobId: null
    };
  }

  const errors = [];

  let jobId = null;
  if (typeof body.jobId !== 'string' || body.jobId.trim().length === 0) {
    errors.push({ field: 'jobId', message: 'jobId is required and must be a non-empty string.' });
  } else {
    const trimmedJobId = body.jobId.trim();
    if (!JOB_ID_REGEX.test(trimmedJobId)) {
      errors.push({
        field: 'jobId',
        message: 'jobId must be 1-64 characters containing letters, numbers, hyphens, or underscores.'
      });
    } else {
      jobId = trimmedJobId;
    }
  }

  // Reject unapproved jobs early (403) when we have a valid jobId to audit in the status feed.
  if (body.approved === false) {
    return {
      valid: false,
      statusCode: 403,
      code: 'job_not_approved',
      message: 'Callback job is not approved and was rejected.',
      details: [{ field: 'approved', message: 'Only approved jobs (approved: true) are accepted.' }],
      jobId
    };
  }

  if (body.approvalStatus !== undefined) {
    if (typeof body.approvalStatus !== 'string') {
      errors.push({ field: 'approvalStatus', message: 'approvalStatus must be a string when provided.' });
    } else if (body.approvalStatus.trim().toLowerCase() !== 'approved') {
      return {
        valid: false,
        statusCode: 403,
        code: 'job_not_approved',
        message: `Callback job approvalStatus "${body.approvalStatus}" is not approved.`,
        details: [{ field: 'approvalStatus', message: 'approvalStatus must be "approved".' }],
        jobId
      };
    }
  }

  if (body.approved !== true) {
    errors.push({
      field: 'approved',
      message: 'approved is required and must be the boolean value true.'
    });
  }

  let phoneNumber;
  if (typeof body.phoneNumber !== 'string' || body.phoneNumber.trim().length === 0) {
    errors.push({ field: 'phoneNumber', message: 'phoneNumber is required and must be a string.' });
  } else {
    phoneNumber = body.phoneNumber.trim();
    if (!E164_PHONE_REGEX.test(phoneNumber)) {
      errors.push({
        field: 'phoneNumber',
        message: 'phoneNumber must be in E.164 format using a fictional number (e.g., +12025550101).'
      });
    }
  }

  let assistantId;
  if (typeof body.assistantId !== 'string' || body.assistantId.trim().length === 0) {
    errors.push({ field: 'assistantId', message: 'assistantId is required and must be a string.' });
  } else {
    assistantId = body.assistantId.trim();
    if (!OBJECT_ID_REGEX.test(assistantId)) {
      errors.push({
        field: 'assistantId',
        message: 'assistantId must be a 24-character hexadecimal ObjectId string.'
      });
    }
  }

  let customerName;
  if (body.customerName !== undefined) {
    if (typeof body.customerName !== 'string') {
      errors.push({ field: 'customerName', message: 'customerName must be a string when provided.' });
    } else {
      customerName = body.customerName.trim();
      if (customerName.length < 1 || customerName.length > 200) {
        errors.push({
          field: 'customerName',
          message: 'customerName must be between 1 and 200 characters.'
        });
      }
    }
  }

  let additionalData = {};
  if (body.additionalData !== undefined) {
    if (!isPlainObject(body.additionalData)) {
      errors.push({ field: 'additionalData', message: 'additionalData must be a plain JSON object.' });
    } else {
      additionalData = { ...body.additionalData };
    }
  }

  let simulateOutcome = 'success';
  if (body.simulateOutcome !== undefined) {
    if (body.simulateOutcome !== 'success' && body.simulateOutcome !== 'failure') {
      errors.push({
        field: 'simulateOutcome',
        message: 'simulateOutcome must be either "success" or "failure".'
      });
    } else {
      simulateOutcome = body.simulateOutcome;
    }
  }

  // Optional idempotency key (from header or body). Job deduplication always enforces jobId too.
  const headerIdempotencyKey = headers['x-idempotency-key'];
  const rawIdempotencyKey = headerIdempotencyKey !== undefined ? headerIdempotencyKey : body.idempotencyKey;
  let idempotencyKey = null;
  if (rawIdempotencyKey !== undefined) {
    if (typeof rawIdempotencyKey !== 'string' || rawIdempotencyKey.trim().length === 0) {
      errors.push({
        field: 'idempotencyKey',
        message: 'idempotencyKey (or X-Idempotency-Key header) must be a non-empty string.'
      });
    } else if (rawIdempotencyKey.trim().length > 128) {
      errors.push({
        field: 'idempotencyKey',
        message: 'idempotencyKey must be at most 128 characters.'
      });
    } else {
      idempotencyKey = rawIdempotencyKey.trim();
    }
  }

  const rawWebhookSource = headers['x-webhook-source'];
  const webhookSource = typeof rawWebhookSource === 'string' && rawWebhookSource.trim().length > 0
    ? rawWebhookSource.trim().slice(0, 64)
    : 'webhook';

  if (errors.length > 0) {
    return {
      valid: false,
      statusCode: 400,
      code: 'validation_error',
      message: 'Incoming callback webhook payload failed validation.',
      details: errors,
      jobId
    };
  }

  return {
    valid: true,
    value: {
      jobId,
      approved: true,
      approvalStatus: 'approved',
      phoneNumber,
      assistantId,
      ...(customerName !== undefined ? { customerName } : {}),
      additionalData,
      simulateOutcome,
      idempotencyKey,
      webhookSource
    }
  };
}

module.exports = {
  JOB_ID_REGEX,
  validateWebhookPayload
};
