'use strict';

/**
 * Centralized application configuration.
 * This project runs strictly in local mock mode and never uses real API keys,
 * phone numbers, credentials, or external network calls.
 */
const config = {
  port: Number(process.env.PORT) || 3000,
  mockApiDelayMs: process.env.MOCK_API_DELAY_MS !== undefined
    ? Math.max(0, Number(process.env.MOCK_API_DELAY_MS))
    : 120,
  mode: 'mock-local',
  mockAssistantDirectory: Object.freeze({
    '66aa00000000000000000001': 'Mock Sales Callback Assistant',
    '66aa00000000000000000002': 'Mock Support Callback Assistant',
    '66aa00000000000000000003': 'Mock Onboarding Callback Assistant'
  }),
  defaultStatusFeedLimit: 50,
  maxStatusFeedLimit: 500
};

module.exports = config;
