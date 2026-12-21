'use strict';

const { generateEventId, nowIso } = require('../utils/ids');

/**
 * Single in-memory store holding jobs, mock Vomyra calls, idempotency bindings,
 * status feed events, and invocation counters.
 *
 * Note: Data is intentionally ephemeral (in-memory only) for this local assignment.
 */
class MemoryStore {
  constructor() {
    /** @type {Map<string, object>} jobId -> JobRecord */
    this.jobs = new Map();

    /** @type {Map<string, object>} callId -> MockCallRecord */
    this.calls = new Map();

    /** @type {Map<string, string>} idempotencyKey -> jobId */
    this.idempotencyKeyToJobId = new Map();

    /** @type {Map<string, Promise<object>>} jobId -> active execution Promise */
    this.inFlightJobs = new Map();

    /** @type {Array<object>} Chronological append-only status feed */
    this.statusFeed = [];

    /** Tracks exact number of mock provider invocations (proves deduplication) */
    this.stats = {
      totalProviderAttempts: 0,
      successfulProviderCalls: 0,
      failedProviderCalls: 0,
      duplicateDeliveriesSuppressed: 0,
      rejectedWebhooks: 0
    };
  }

  /**
   * Appends a status event to the local status feed.
   */
  appendStatusEvent({ jobId, callId = null, status, callStatus = null, message, error = null }) {
    const entry = {
      eventId: generateEventId(),
      jobId: jobId || null,
      callId,
      status,
      ...(callStatus ? { callStatus } : {}),
      message,
      ...(error ? { error } : {}),
      timestamp: nowIso()
    };

    this.statusFeed.push(entry);
    return entry;
  }

  /**
   * Queries the local status feed with optional filters and sorting.
   */
  getStatusFeed({ jobId, status, order = 'desc', limit = 50 } = {}) {
    let entries = this.statusFeed;

    if (jobId) {
      entries = entries.filter((entry) => entry.jobId === jobId);
    }

    if (status) {
      entries = entries.filter((entry) => entry.status === status);
    }

    const ordered = order === 'asc' ? [...entries] : [...entries].reverse();
    return ordered.slice(0, limit);
  }

  /**
   * Returns all mock calls sorted newest-first.
   */
  listCalls() {
    return Array.from(this.calls.values()).reverse();
  }

  /**
   * Returns all job records sorted newest-first.
   */
  listJobs() {
    return Array.from(this.jobs.values()).reverse();
  }

  /**
   * Returns summary counters for health checks and verification demos.
   */
  getSummary() {
    return {
      totalJobs: this.jobs.size,
      inFlightJobs: this.inFlightJobs.size,
      totalCalls: this.calls.size,
      totalStatusEvents: this.statusFeed.length,
      ...this.stats
    };
  }

  /**
   * Clears all in-memory state. Intended strictly for automated tests.
   * Refuses to run while jobs are actively in-flight to prevent inconsistent state.
   */
  reset() {
    if (this.inFlightJobs.size > 0) {
      throw new Error(
        `Cannot reset MemoryStore while ${this.inFlightJobs.size} job(s) are still in-flight.`
      );
    }

    this.jobs.clear();
    this.calls.clear();
    this.idempotencyKeyToJobId.clear();
    this.inFlightJobs.clear();
    this.statusFeed.length = 0;
    this.stats = {
      totalProviderAttempts: 0,
      successfulProviderCalls: 0,
      failedProviderCalls: 0,
      duplicateDeliveriesSuppressed: 0,
      rejectedWebhooks: 0
    };
  }
}

const memoryStore = new MemoryStore();

module.exports = {
  MemoryStore,
  memoryStore
};
