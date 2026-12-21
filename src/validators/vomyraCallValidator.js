'use strict';

const E164_PHONE_REGEX = /^\+[1-9]\d{7,14}$/;
const OBJECT_ID_REGEX = /^[a-fA-F0-9]{24}$/;

/**
 * Checks whether a value is a plain JSON object (not null, not an array).
 */
function isPlainObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Validates a request payload for the local mock Initiate Call endpoint
 * (POST /v1/calls).
 *
 * NOTE: The official docs page (https://docs.vomyra.com/docs/api-reference/calls/create)
 * could not be fetched directly in this offline environment, and search summaries
 * disagreed on `phone_number` vs `customer_number`. This validator enforces the
 * project's documented local mock contract (`phone_number`, `assistant_id`, optional
 * `customer_name`, optional `additional_data`).
 *
 * Returns { valid: true, value } or { valid: false, errors }.
 */
function validateVomyraCallRequest(body) {
  const errors = [];

  if (!isPlainObject(body)) {
    return {
      valid: false,
      errors: [{ field: 'body', message: 'Request body must be a JSON object.' }]
    };
  }

  const rawPhone = body.phone_number;
  let phoneNumber;
  if (typeof rawPhone !== 'string' || rawPhone.trim().length === 0) {
    errors.push({ field: 'phone_number', message: 'phone_number is required and must be a string.' });
  } else {
    phoneNumber = rawPhone.trim();
    if (!E164_PHONE_REGEX.test(phoneNumber)) {
      errors.push({
        field: 'phone_number',
        message: 'phone_number must be in E.164 format (e.g., +12025550101).'
      });
    }
  }

  const rawAssistantId = body.assistant_id;
  let assistantId;
  if (typeof rawAssistantId !== 'string' || rawAssistantId.trim().length === 0) {
    errors.push({ field: 'assistant_id', message: 'assistant_id is required and must be a string.' });
  } else {
    assistantId = rawAssistantId.trim();
    if (!OBJECT_ID_REGEX.test(assistantId)) {
      errors.push({
        field: 'assistant_id',
        message: 'assistant_id must be a 24-character hexadecimal ObjectId string.'
      });
    }
  }

  let customerName;
  if (body.customer_name !== undefined) {
    if (typeof body.customer_name !== 'string') {
      errors.push({ field: 'customer_name', message: 'customer_name must be a string when provided.' });
    } else {
      customerName = body.customer_name.trim();
      if (customerName.length < 1 || customerName.length > 200) {
        errors.push({
          field: 'customer_name',
          message: 'customer_name must be between 1 and 200 characters.'
        });
      }
    }
  }

  let additionalData = {};
  if (body.additional_data !== undefined) {
    if (!isPlainObject(body.additional_data)) {
      errors.push({ field: 'additional_data', message: 'additional_data must be a plain JSON object.' });
    } else {
      additionalData = { ...body.additional_data };
    }
  }

  let simulateOutcome = 'success';
  if (body.simulate_outcome !== undefined) {
    if (body.simulate_outcome !== 'success' && body.simulate_outcome !== 'failure') {
      errors.push({
        field: 'simulate_outcome',
        message: 'simulate_outcome must be either "success" or "failure".'
      });
    } else {
      simulateOutcome = body.simulate_outcome;
    }
  }

  if (errors.length > 0) {
    return { valid: false, errors };
  }

  return {
    valid: true,
    value: {
      phone_number: phoneNumber,
      assistant_id: assistantId,
      ...(customerName !== undefined ? { customer_name: customerName } : {}),
      additional_data: additionalData,
      simulate_outcome: simulateOutcome
    }
  };
}

module.exports = {
  E164_PHONE_REGEX,
  OBJECT_ID_REGEX,
  isPlainObject,
  validateVomyraCallRequest
};
