'use strict';

const { createApp } = require('../src/app');
const { memoryStore } = require('../src/store/memoryStore');

const approvedFixture = require('../fixtures/approvedCallbackJob.json');
const failedFixture = require('../fixtures/failedCallbackJob.json');
const concurrentFixture = require('../fixtures/concurrentCallbackJob.json');
const unapprovedFixture = require('../fixtures/unapprovedCallbackJob.json');
const invalidFixture = require('../fixtures/invalidCallbackJob.json');

async function postWebhook(baseUrl, payload, extraHeaders = {}) {
  const response = await fetch(`${baseUrl}/api/webhooks/callback-job`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Webhook-Source': 'demo-script',
      ...extraHeaders
    },
    body: JSON.stringify(payload)
  });

  const body = await response.json();
  return { status: response.status, body };
}

async function getJson(baseUrl, path) {
  const response = await fetch(`${baseUrl}${path}`);
  const body = await response.json();
  return { status: response.status, body };
}

function printSection(title) {
  console.log(`\n=== ${title} ===`);
}

async function runDemos() {
  const externalBaseUrl = process.env.API_BASE_URL;
  let server = null;
  let baseUrl = externalBaseUrl;

  if (!baseUrl) {
    memoryStore.reset();
    const app = createApp();
    await new Promise((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const address = server.address();
        baseUrl = `http://127.0.0.1:${address.port}`;
        resolve();
      });
    });
    console.log(`Started self-contained local mock server at ${baseUrl}`);
  } else {
    console.log(`Running demos against configured server at ${baseUrl}`);
  }

  try {
    // 1. Successful callback demo
    printSection('1. Success Callback Demo');
    const successRes = await postWebhook(baseUrl, approvedFixture, {
      'X-Idempotency-Key': 'demo-success-key-001'
    });
    console.log(JSON.stringify(successRes, null, 2));

    // 2. Failed callback demo
    printSection('2. Failure Callback Demo');
    const failureRes = await postWebhook(baseUrl, failedFixture, {
      'X-Idempotency-Key': 'demo-failure-key-001'
    });
    console.log(JSON.stringify(failureRes, null, 2));

    // 3. Unapproved & invalid payload rejection demos
    printSection('3. Unapproved Job Rejection');
    const unapprovedRes = await postWebhook(baseUrl, unapprovedFixture);
    console.log(JSON.stringify(unapprovedRes, null, 2));

    printSection('4. Invalid Payload Rejection');
    const invalidRes = await postWebhook(baseUrl, invalidFixture);
    console.log(JSON.stringify(invalidRes, null, 2));

    // 4. Concurrent duplicate deliveries for the SAME job
    printSection('5. Concurrent Duplicate Prevention (2 simultaneous deliveries, same jobId)');
    const callsBeforeConcurrent = (await getJson(baseUrl, '/api/calls')).body;
    const [dupA, dupB] = await Promise.all([
      postWebhook(baseUrl, concurrentFixture, { 'X-Webhook-Source': 'n8n-worker-A' }),
      postWebhook(baseUrl, concurrentFixture, { 'X-Webhook-Source': 'n8n-worker-B' })
    ]);
    const callsAfterConcurrent = (await getJson(baseUrl, '/api/calls')).body;

    console.log('Response A:', JSON.stringify({
      httpStatus: dupA.status,
      duplicate: dupA.body.duplicate,
      duplicateType: dupA.body.duplicateType,
      jobId: dupA.body.data?.jobId,
      callId: dupA.body.data?.callId,
      providerAttemptCount: dupA.body.data?.providerAttemptCount
    }, null, 2));
    console.log('Response B:', JSON.stringify({
      httpStatus: dupB.status,
      duplicate: dupB.body.duplicate,
      duplicateType: dupB.body.duplicateType,
      jobId: dupB.body.data?.jobId,
      callId: dupB.body.data?.callId,
      providerAttemptCount: dupB.body.data?.providerAttemptCount
    }, null, 2));
    console.log('Same Call ID?:', dupA.body.data?.callId === dupB.body.data?.callId);
    console.log('New mock calls created:', callsAfterConcurrent.count - callsBeforeConcurrent.count);
    console.log('New provider attempts:', callsAfterConcurrent.providerAttempts - callsBeforeConcurrent.providerAttempts);

    // 5. Independent concurrent jobs
    printSection('6. Independent Jobs Processed Concurrently');
    const start = Date.now();
    const [indA, indB] = await Promise.all([
      postWebhook(baseUrl, {
        jobId: 'JOB-DEMO-INDEPENDENT-A',
        approved: true,
        phoneNumber: '+12025550111',
        assistantId: '66aa00000000000000000001',
        customerName: 'Taylor Kim'
      }),
      postWebhook(baseUrl, {
        jobId: 'JOB-DEMO-INDEPENDENT-B',
        approved: true,
        phoneNumber: '+12025550112',
        assistantId: '66aa00000000000000000003',
        customerName: 'Jamie Chen'
      })
    ]);
    const elapsedMs = Date.now() - start;
    console.log('Job A Call ID:', indA.body.data?.callId);
    console.log('Job B Call ID:', indB.body.data?.callId);
    console.log('Distinct Call IDs?:', indA.body.data?.callId !== indB.body.data?.callId);
    console.log(`Elapsed time (ms): ${elapsedMs}`);

    // 6. Status feed & final summary
    printSection('7. Local Status Feed Snapshot');
    const feedRes = await getJson(baseUrl, '/api/status-feed?order=asc&limit=50');
    console.log(JSON.stringify(feedRes.body.data, null, 2));

    printSection('8. Health & Store Summary');
    const healthRes = await getJson(baseUrl, '/api/health');
    console.log(JSON.stringify(healthRes.body, null, 2));
  } finally {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
  }
}

runDemos().catch((err) => {
  console.error('Demo run failed:', err);
  process.exit(1);
});
