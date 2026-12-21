'use strict';

const crypto = require('node:crypto');

/**
 * Generates an unmistakably fictional local Call ID for mock Vomyra calls.
 * Example: mock_call_a1b2c3d4e5f6a7b8
 */
function generateMockCallId() {
  return `mock_call_${crypto.randomBytes(8).toString('hex')}`;
}

/**
 * Generates a unique ID for each entry recorded in the local status feed.
 * Example: evt_a1b2c3d4e5f6
 */
function generateEventId() {
  return `evt_${crypto.randomBytes(6).toString('hex')}`;
}

/**
 * Returns the current UTC timestamp in ISO-8601 format.
 */
function nowIso() {
  return new Date().toISOString();
}

module.exports = {
  generateMockCallId,
  generateEventId,
  nowIso
};
