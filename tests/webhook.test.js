'use strict';

const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');

const { createApp } = require('../src/app');
const { memoryStore } = require('../src/store/memoryStore');
const approvedFixture = require('../fixtures/approvedCallbackJob.json');
const failedFixture = require('../fixtures/failedCallbackJob.json');
const concurrentFixture = require('../fixtures/concurrentCallbackJob.json');
const unapprovedFixture = require('../fixtures/unapprovedCallbackJob.json');
const invalidFixture = require('../fixtures/invalidCallbackJob.json');

describe('Mock Vomyra Callback Webhook System', () => {
  let server;
  let baseUrl;

  before(async () => {
    const app = createApp();
    await new Promise((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const address = server.address();
        baseUrl = `http://127.0.0.1:${address.port}`;
        resolve();
      });
    });
  });

  after(async () => {
    await new Promise((resolve) => server.close(resolve));
  });

  beforeEach(() => {
    memoryStore.reset();
  });

  async function postJson(path, body, headers = {}) {
    const response = await fetch(`${baseUrl}${path}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...headers
      },
      body: JSON.stringify(body)
    });
    const json = await response.json();
    return { status: response.status, json };
  }

  async function getJson(path) {
    const response = await fetch(`${baseUrl}${path}`);
    const json = await response.json();
    return { status: response.status, json };
  }

  it('returns service metadata and healthy stats', async () => {
    const root = await getJson('/');
    assert.equal(root.status, 200);
    assert.equal(root.json.mode, 'mock-local');

    const health = await getJson('/api/health');
    assert.equal(health.status, 200);
    assert.equal(health.json.status, 'ok');
    assert.equal(health.json.stats.totalCalls, 0);
    assert.equal(health.json.stats.totalProviderAttempts, 0);
  });

  it('processes an approved callback job, stores mock Call ID, and updates status feed', async () => {
    const res = await postJson('/api/webhooks/callback-job', approvedFixture, {
      'X-Webhook-Source': 'n8n',
      'X-Idempotency-Key': 'test-key-success-001'
    });

    assert.equal(res.status, 201);
    assert.equal(res.json.success, true);
    assert.equal(res.json.duplicate, false);
    assert.equal(res.json.data.jobId, approvedFixture.jobId);
    assert.match(res.json.data.callId, /^mock_call_[a-f0-9]{16}$/);
    assert.equal(res.json.data.status, 'initiated');
    assert.equal(res.json.data.callStatus, 'queued');
    assert.equal(res.json.data.call.call_type, 'phone');
    assert.equal(res.json.data.call.direction, 'outbound');
    assert.equal(res.json.data.call.is_demo_call, true);
    assert.equal(res.json.data.call.phone_number, approvedFixture.phoneNumber);
    assert.equal(res.json.data.call.assistant.id, approvedFixture.assistantId);
    assert.equal(res.json.data.call.additional_data.webhook_source, 'n8n');

    // Stored call can be fetched individually and from the job record and list endpoints.
    const callRes = await getJson(`/api/calls/${res.json.data.callId}`);
    assert.equal(callRes.status, 200);
    assert.equal(callRes.json.data.id, res.json.data.callId);
    assert.equal(callRes.json.data.status, 'queued');

    const jobRes = await getJson(`/api/jobs/${approvedFixture.jobId}`);
    assert.equal(jobRes.status, 200);
    assert.equal(jobRes.json.data.callId, res.json.data.callId);
    assert.equal(jobRes.json.data.callStatus, 'queued');
    assert.equal(jobRes.json.data.status, 'initiated');

    const callsListRes = await getJson('/api/calls');
    assert.equal(callsListRes.json.count, 1);
    assert.equal(callsListRes.json.data[0].id, res.json.data.callId);

    // Status feed reflects processing -> initiated with jobId, callId, status, timestamp.
    const feedRes = await getJson(`/api/status-feed?jobId=${approvedFixture.jobId}&order=asc`);
    assert.equal(feedRes.status, 200);
    assert.equal(feedRes.json.count, 2);
    assert.equal(feedRes.json.data[0].status, 'processing');
    assert.equal(feedRes.json.data[1].status, 'initiated');
    assert.equal(feedRes.json.data[1].callId, res.json.data.callId);
    assert.ok(feedRes.json.data[1].timestamp);
  });

  it('handles simulated callback failure cleanly and records it in status feed', async () => {
    const res = await postJson('/api/webhooks/callback-job', failedFixture);

    assert.equal(res.status, 502);
    assert.equal(res.json.success, false);
    assert.equal(res.json.duplicate, false);
    assert.equal(res.json.data.jobId, failedFixture.jobId);
    assert.equal(res.json.data.callId, null);
    assert.equal(res.json.data.status, 'failed');
    assert.equal(res.json.error.code, 'mock_provider_failure');

    const callsRes = await getJson('/api/calls');
    assert.equal(callsRes.json.count, 0);
    assert.equal(callsRes.json.providerAttempts, 1);

    const feedRes = await getJson(`/api/status-feed?jobId=${failedFixture.jobId}&order=asc`);
    assert.equal(feedRes.json.count, 2);
    assert.equal(feedRes.json.data[1].status, 'failed');
    assert.equal(feedRes.json.data[1].callId, null);
  });

  it('rejects unapproved jobs without locking jobId for future approved delivery', async () => {
    const rejected = await postJson('/api/webhooks/callback-job', unapprovedFixture);
    assert.equal(rejected.status, 403);
    assert.equal(rejected.json.success, false);
    assert.equal(rejected.json.error.code, 'job_not_approved');
    assert.equal(memoryStore.calls.size, 0);
    assert.equal(memoryStore.stats.totalProviderAttempts, 0);

    // Rejected job is audited in status feed.
    const feedRes = await getJson(`/api/status-feed?jobId=${unapprovedFixture.jobId}`);
    assert.equal(feedRes.json.count, 1);
    assert.equal(feedRes.json.data[0].status, 'rejected');

    // A later genuinely approved submission for the same jobId is allowed.
    const approvedRetry = await postJson('/api/webhooks/callback-job', {
      ...unapprovedFixture,
      approved: true,
      approvalStatus: 'approved'
    });
    assert.equal(approvedRetry.status, 201);
    assert.equal(approvedRetry.json.success, true);
    assert.equal(memoryStore.calls.size, 1);
  });

  it('rejects invalid approvalStatus, malformed payloads, invalid JSON, and non-JSON content types', async () => {
    const pendingStatus = await postJson('/api/webhooks/callback-job', {
      ...approvedFixture,
      jobId: 'JOB-PENDING-001',
      approvalStatus: 'pending'
    });
    assert.equal(pendingStatus.status, 403);
    assert.equal(pendingStatus.json.error.code, 'job_not_approved');

    const invalid = await postJson('/api/webhooks/callback-job', invalidFixture);
    assert.equal(invalid.status, 400);
    assert.equal(invalid.json.error.code, 'validation_error');
    assert.ok(Array.isArray(invalid.json.error.details));
    assert.ok(invalid.json.error.details.length >= 2);

    const malformedJsonResponse = await fetch(`${baseUrl}/api/webhooks/callback-job`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{ invalid json'
    });
    assert.equal(malformedJsonResponse.status, 400);
    const malformedJsonBody = await malformedJsonResponse.json();
    assert.equal(malformedJsonBody.error.code, 'invalid_json');

    const nonJsonResponse = await fetch(`${baseUrl}/api/webhooks/callback-job`, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain' },
      body: 'hello'
    });
    assert.equal(nonJsonResponse.status, 415);

    const edgeCases = [
      { body: {}, expectedField: 'jobId' },
      { body: { ...approvedFixture, jobId: 'bad id!' }, expectedField: 'jobId' },
      { body: { ...approvedFixture, approved: 'true' }, expectedField: 'approved' },
      { body: { ...approvedFixture, phoneNumber: '' }, expectedField: 'phoneNumber' },
      { body: { ...approvedFixture, assistantId: '123' }, expectedField: 'assistantId' },
      { body: { ...approvedFixture, customerName: '' }, expectedField: 'customerName' },
      { body: { ...approvedFixture, additionalData: ['not', 'object'] }, expectedField: 'additionalData' },
      { body: { ...approvedFixture, simulateOutcome: 'maybe' }, expectedField: 'simulateOutcome' },
      { body: { ...approvedFixture, idempotencyKey: '   ' }, expectedField: 'idempotencyKey' }
    ];

    for (const testCase of edgeCases) {
      const res = await postJson('/api/webhooks/callback-job', testCase.body);
      assert.equal(res.status, 400, `Expected 400 for invalid ${testCase.expectedField}`);
      assert.equal(res.json.error.code, 'validation_error');
      assert.ok(
        res.json.error.details.some((d) => d.field === testCase.expectedField),
        `Expected error detail for field ${testCase.expectedField}`
      );
    }

    const emptyHeaderKey = await postJson('/api/webhooks/callback-job', approvedFixture, {
      'X-Idempotency-Key': '   '
    });
    assert.equal(emptyHeaderKey.status, 400);
    assert.equal(memoryStore.calls.size, 0);
  });

  it('creates exactly ONE mock call for 2 concurrent deliveries of the same job', async () => {
    const [resA, resB] = await Promise.all([
      postJson('/api/webhooks/callback-job', concurrentFixture, { 'X-Webhook-Source': 'n8n-a' }),
      postJson('/api/webhooks/callback-job', concurrentFixture, { 'X-Webhook-Source': 'n8n-b' })
    ]);

    const statuses = [resA.status, resB.status].sort();
    assert.deepEqual(statuses, [200, 201]);

    const duplicates = [resA.json.duplicate, resB.json.duplicate].sort();
    assert.deepEqual(duplicates, [false, true]);

    assert.equal(resA.json.data.callId, resB.json.data.callId);
    assert.equal(memoryStore.calls.size, 1);
    assert.equal(memoryStore.stats.totalProviderAttempts, 1);
    assert.equal(memoryStore.stats.duplicateDeliveriesSuppressed, 1);

    const jobRes = await getJson(`/api/jobs/${concurrentFixture.jobId}`);
    assert.equal(jobRes.status, 200);
    assert.equal(jobRes.json.data.deliveryCount, 2);
    assert.equal(jobRes.json.data.providerAttemptCount, 1);
  });

  it('creates exactly ONE mock call under a burst of 10 concurrent deliveries and a later replay', async () => {
    const requests = Array.from({ length: 10 }, (_, idx) =>
      postJson('/api/webhooks/callback-job', {
        ...concurrentFixture,
        jobId: 'JOB-BURST-001'
      }, { 'X-Webhook-Source': `worker-${idx}` })
    );

    const responses = await Promise.all(requests);
    const createdCount = responses.filter((r) => r.status === 201).length;
    const duplicateCount = responses.filter((r) => r.status === 200 && r.json.duplicate === true).length;
    const uniqueCallIds = new Set(responses.map((r) => r.json.data.callId));

    assert.equal(createdCount, 1);
    assert.equal(duplicateCount, 9);
    assert.equal(uniqueCallIds.size, 1);
    assert.equal(memoryStore.calls.size, 1);
    assert.equal(memoryStore.stats.totalProviderAttempts, 1);

    // Sequential replay after completion also suppresses duplicate call creation.
    const replay = await postJson('/api/webhooks/callback-job', {
      ...concurrentFixture,
      jobId: 'JOB-BURST-001'
    });
    assert.equal(replay.status, 200);
    assert.equal(replay.json.duplicate, true);
    assert.equal(replay.json.duplicateType, 'replay');
    assert.equal(replay.json.data.callId, responses[0].json.data.callId);
    assert.equal(memoryStore.calls.size, 1);
    assert.equal(memoryStore.stats.totalProviderAttempts, 1);
  });

  it('suppresses duplicate concurrent attempts for failing jobs too', async () => {
    const [resA, resB] = await Promise.all([
      postJson('/api/webhooks/callback-job', failedFixture),
      postJson('/api/webhooks/callback-job', failedFixture)
    ]);

    assert.equal(resA.status, 502);
    assert.equal(resB.status, 502);
    assert.deepEqual([resA.json.duplicate, resB.json.duplicate].sort(), [false, true]);
    assert.equal(memoryStore.stats.totalProviderAttempts, 1);
    assert.equal(memoryStore.stats.failedProviderCalls, 1);
    assert.equal(memoryStore.calls.size, 0);
  });

  it('deduplicates concurrent requests for the same jobId even with different X-Idempotency-Key headers', async () => {
    const [resA, resB] = await Promise.all([
      postJson('/api/webhooks/callback-job', {
        ...concurrentFixture,
        jobId: 'JOB-DIFF-KEYS-001'
      }, { 'X-Idempotency-Key': 'diff-key-a' }),
      postJson('/api/webhooks/callback-job', {
        ...concurrentFixture,
        jobId: 'JOB-DIFF-KEYS-001'
      }, { 'X-Idempotency-Key': 'diff-key-b' })
    ]);

    assert.deepEqual([resA.status, resB.status].sort(), [200, 201]);
    assert.equal(resA.json.data.callId, resB.json.data.callId);
    assert.equal(memoryStore.calls.size, 1);
    assert.equal(memoryStore.stats.totalProviderAttempts, 1);
  });

  it('rejects reusing the same X-Idempotency-Key for two different jobs', async () => {
    const first = await postJson('/api/webhooks/callback-job', {
      ...approvedFixture,
      jobId: 'JOB-IDEM-A'
    }, { 'X-Idempotency-Key': 'shared-key-001' });
    assert.equal(first.status, 201);

    const conflict = await postJson('/api/webhooks/callback-job', {
      ...approvedFixture,
      jobId: 'JOB-IDEM-B'
    }, { 'X-Idempotency-Key': 'shared-key-001' });
    assert.equal(conflict.status, 409);
    assert.equal(conflict.json.error.code, 'idempotency_key_conflict');
    assert.equal(memoryStore.calls.size, 1);
  });

  it('processes different jobs concurrently and independently', async () => {
    const start = Date.now();
    const [resA, resB, resC] = await Promise.all([
      postJson('/api/webhooks/callback-job', {
        ...approvedFixture,
        jobId: 'JOB-IND-1',
        phoneNumber: '+12025550121'
      }),
      postJson('/api/webhooks/callback-job', {
        ...approvedFixture,
        jobId: 'JOB-IND-2',
        phoneNumber: '+12025550122'
      }),
      postJson('/api/webhooks/callback-job', {
        ...approvedFixture,
        jobId: 'JOB-IND-3',
        phoneNumber: '+12025550123'
      })
    ]);
    const elapsedMs = Date.now() - start;

    assert.equal(resA.status, 201);
    assert.equal(resB.status, 201);
    assert.equal(resC.status, 201);

    const callIds = new Set([resA.json.data.callId, resB.json.data.callId, resC.json.data.callId]);
    assert.equal(callIds.size, 3);
    assert.equal(memoryStore.calls.size, 3);
    assert.equal(memoryStore.stats.totalProviderAttempts, 3);
    // 3 * 120ms = 360ms if serialized; parallel execution completes well under that.
    assert.ok(elapsedMs < 320, `Expected concurrent execution < 320ms, got ${elapsedMs}ms`);
  });

  it('supports the standalone local mock Vomyra POST /v1/calls contract', async () => {
    const valid = await postJson('/v1/calls', {
      phone_number: '+12025550131',
      assistant_id: '66aa00000000000000000001',
      customer_name: 'Riley Morgan',
      additional_data: {
        job_id: 'JOB-DIRECT-001'
      }
    });
    assert.equal(valid.status, 201);
    assert.equal(valid.json.success, true);
    assert.match(valid.json.data.id, /^mock_call_[a-f0-9]{16}$/);
    assert.equal(valid.json.data.status, 'queued');

    const invalid = await postJson('/v1/calls', {
      phone_number: '12345',
      assistant_id: 'bad'
    });
    assert.equal(invalid.status, 422);
    assert.equal(invalid.json.error.code, 'validation_error');

    const simulatedFailure = await postJson('/v1/calls', {
      phone_number: '+12025550132',
      assistant_id: '66aa00000000000000000002',
      additional_data: {
        job_id: 'JOB-DIRECT-FAIL-001'
      },
      simulate_outcome: 'failure'
    });
    assert.equal(simulatedFailure.status, 502);
    assert.equal(simulatedFailure.json.error.code, 'mock_provider_failure');

    const failFeed = await getJson('/api/status-feed?jobId=JOB-DIRECT-FAIL-001');
    assert.equal(failFeed.json.count, 1);
    assert.equal(failFeed.json.data[0].status, 'failed');

    const missing = await getJson('/v1/calls/mock_call_does_not_exist');
    assert.equal(missing.status, 404);
    assert.equal(missing.json.error.code, 'call_not_found');
  });

  it('filters status feed by status, order, and limit, validates query params, and returns 404 on unknown routes', async () => {
    await postJson('/api/webhooks/callback-job', approvedFixture);
    await postJson('/api/webhooks/callback-job', failedFixture);

    const initiatedOnly = await getJson('/api/status-feed?status=initiated');
    assert.equal(initiatedOnly.status, 200);
    assert.equal(initiatedOnly.json.count, 1);
    assert.equal(initiatedOnly.json.data[0].jobId, approvedFixture.jobId);

    const limited = await getJson('/api/status-feed?order=asc&limit=2');
    assert.equal(limited.status, 200);
    assert.equal(limited.json.count, 2);
    assert.equal(limited.json.data[0].status, 'processing');

    const badOrder = await getJson('/api/status-feed?order=sideways');
    assert.equal(badOrder.status, 400);

    const badLimit = await getJson('/api/status-feed?limit=9999');
    assert.equal(badLimit.status, 400);

    const unknownRoute = await getJson('/api/does-not-exist');
    assert.equal(unknownRoute.status, 404);
    assert.equal(unknownRoute.json.error.code, 'not_found');
  });
});
