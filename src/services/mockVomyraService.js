'use strict';

const config = require('../config');
const AppError = require('../utils/AppError');
const { generateMockCallId, nowIso } = require('../utils/ids');
const { memoryStore } = require('../store/memoryStore');
const { validateVomyraCallRequest } = require('../validators/vomyraCallValidator');

/**
 * Helper to simulate async provider latency without making any network calls.
 */
function simulateDelay(ms) {
  if (!ms || ms <= 0) {
    return Promise.resolve();
  }
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Local mock implementation of the Vomyra Initiate Call API (POST /v1/calls).
 * Reference URL: https://docs.vomyra.com/docs/api-reference/calls/create
 *
 * CONTRACT VERIFICATION NOTE:
 * - The official documentation page could not be accessed directly in this
 *   environment, and search summaries conflict on `phone_number` vs
 *   `customer_number`. Exact live field names/response properties are NOT
 *   claimed as verified; this service implements a local mock contract modeled
 *   on the available summaries.
 *
 * SAFETY GUARANTEE:
 * - Never performs HTTP requests to api.vomyra.com or any external host.
 * - Never reads, accepts, or stores real API keys or real credentials.
 * - Generates unmistakably fictional Call IDs (`mock_call_<hex>`).
 */
async function initiateCall(rawPayload, { delayMs = config.mockApiDelayMs, onAttempt } = {}) {
  const validation = validateVomyraCallRequest(rawPayload);
  if (!validation.valid) {
    throw new AppError({
      message: 'Mock Vomyra Initiate Call payload failed contract validation.',
      statusCode: 422,
      code: 'validation_error',
      details: validation.errors
    });
  }

  const request = validation.value;
  const { simulate_outcome: simulateOutcome, ...vomyraBody } = request;

  // Count every actual invocation reaching the mock provider layer.
  memoryStore.stats.totalProviderAttempts += 1;
  if (typeof onAttempt === 'function') {
    onAttempt();
  }

  // Small async delay simulates real network RTT so concurrent duplicate tests genuinely overlap.
  await simulateDelay(delayMs);

  if (simulateOutcome === 'failure') {
    memoryStore.stats.failedProviderCalls += 1;
    throw new AppError({
      message: 'Mock Vomyra provider simulated an outbound call initiation failure.',
      statusCode: 502,
      code: 'mock_provider_failure',
      details: {
        provider: 'mock-vomyra-local',
        simulated: true,
        phone_number: vomyraBody.phone_number,
        assistant_id: vomyraBody.assistant_id
      }
    });
  }

  const callId = generateMockCallId();
  const createdAt = nowIso();
  const assistantName =
    config.mockAssistantDirectory[vomyraBody.assistant_id] || 'Mock Callback Assistant';

  // Local mock response envelope modeled on summaries (unverified against live page).
  const callData = {
    id: callId,
    assistant: {
      id: vomyraBody.assistant_id,
      name: assistantName
    },
    call_type: 'phone',
    direction: 'outbound',
    phone_number: vomyraBody.phone_number,
    ...(vomyraBody.customer_name !== undefined ? { customer_name: vomyraBody.customer_name } : {}),
    status: 'queued',
    active: true,
    is_demo_call: true,
    additional_data: vomyraBody.additional_data,
    created_at: createdAt
  };

  memoryStore.calls.set(callId, {
    ...callData,
    job_id: vomyraBody.additional_data?.job_id || null,
    provider: 'mock-vomyra-local'
  });
  memoryStore.stats.successfulProviderCalls += 1;

  return {
    success: true,
    data: callData
  };
}

module.exports = {
  initiateCall
};
