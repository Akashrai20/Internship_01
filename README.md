# Mock Vomyra Callback Webhook System

A local Express.js backend built for the **Vomyra Full Stack Developer (MERN) Internship** assignment. It receives fictional approved callback jobs through an n8n-compatible webhook endpoint, validates payloads, prevents duplicate/concurrent call creation via per-job idempotency locking, invokes a **local mock** of the Vomyra Initiate Call API (`POST /v1/calls`), and tracks every lifecycle event in an in-memory status feed.

> **Safety Notice:** This project runs strictly in **local mock mode**. It contains zero real phone numbers, API keys, credentials, or external network requests. It never calls `api.vomyra.com` or places real calls/messages. All sample phone numbers use the reserved NANPA fictional range (`+120255501XX`).

---

## Project Overview

1. **n8n-Compatible Webhook Ingestion (`POST /api/webhooks/callback-job`)**
   - Accepts JSON callback job payloads from n8n HTTP Request nodes, `curl`, PowerShell, or automated scripts.
   - Supports optional `X-Webhook-Source` and `X-Idempotency-Key` headers.
   - Rejects invalid payloads (`400 Bad Request`), non-JSON requests (`415 Unsupported Media Type`), malformed JSON (`400 Bad Request`), and unapproved jobs (`403 Forbidden`).
   - Rejected unapproved jobs are audited in the status feed **without** locking the `jobId`, so a legitimately approved retry for the same `jobId` can still succeed.
2. **Idempotency & Concurrent Duplicate Prevention**
   - Uses atomic synchronous `Map` check-and-set reservations before the first `await` in Node.js's single-threaded event loop (`src/services/idempotencyService.js`).
   - Two (or ten) concurrent deliveries for the same `jobId` share a single in-flight promise and create **exactly ONE** mock Vomyra call.
   - Sequential replays after completion return the stored outcome without invoking the mock provider again.
   - Explicit `X-Idempotency-Key` reuse across two *different* `jobId`s is rejected with `409 Conflict`.
   - Locking is strictly **per `jobId`** (no global mutex), so different jobs execute concurrently and independently.
3. **Local Mock Vomyra Initiate Call Service (`POST /v1/calls` Mock)**
   - Targets the reference endpoint `https://docs.vomyra.com/docs/api-reference/calls/create`.
   - **Contract Verification Note:** The official docs page could not be fetched directly in this environment, and search summaries conflicted on the recipient number field (`phone_number` vs `customer_number`). This service therefore implements an **unverified local mock contract** (`phone_number`, `assistant_id`, optional `customer_name`, optional `additional_data`, and `{ success, data }` / `{ success, error }` envelopes) rather than claiming exact live schema verification.
   - Simulates async provider latency (`MOCK_API_DELAY_MS`, default `120ms`) locally so concurrent duplicate requests genuinely overlap in-flight.
   - Generates unmistakably fictional Call IDs (`mock_call_<16-hex>`) and stores each returned Call ID, call status (`queued`), and full call record in memory.
   - Also mounts a standalone local mock route (`POST /v1/calls`, `GET /v1/calls`, `GET /v1/calls/:callId`) for direct local testing without authentication or external calls (logging both `initiated` and simulated `failed` outcomes to the status feed).
4. **Local Status Feed (`GET /api/status-feed`)**
   - Records every event (`processing`, `initiated`, `duplicate_suppressed`, `failed`, `rejected`) with `eventId`, `jobId`, `callId`, `status`, `message`, optional `callStatus`/`error`, and UTC ISO `timestamp`.
   - Supports filtering via `?jobId=`, `?status=`, `?order=asc|desc` (default `desc`), and `?limit=1..500`.
5. **Local Fixtures, Demo Script & Automated Tests**
   - Ready-to-use JSON fixtures in `fixtures/`, including an importable sample `n8n` workflow (`fixtures/n8n-workflow.example.json`).
   - One-command demo runner (`npm run demo`) and automated test suite (`npm test` using Node's built-in test runner).

---

## Tech Stack

- **Runtime:** Node.js (`>=18.0.0`, tested on `v24.13.0`)
- **Framework:** Express.js (`^5.3.0`)
- **Language:** JavaScript (CommonJS)
- **Storage:** Local in-memory `Map` and array store (`src/store/memoryStore.js`)
- **Testing:** Built-in `node:test` and `node:assert/strict` (zero extra test dependencies)
- **Integration:** n8n-compatible JSON HTTP webhook (`POST /api/webhooks/callback-job`)

---

## Folder Structure

```text
Internship_Project/
├── .gitignore
├── package.json
├── README.md
├── fixtures/
│   ├── approvedCallbackJob.json      # Valid approved job (success demo)
│   ├── concurrentCallbackJob.json    # Valid approved job (concurrency demo)
│   ├── failedCallbackJob.json        # Valid approved job (simulated failure demo)
│   ├── invalidCallbackJob.json       # Malformed fields (400 rejection demo)
│   ├── n8n-workflow.example.json     # Sample local n8n HTTP Request workflow
│   └── unapprovedCallbackJob.json    # approved: false (403 rejection demo)
├── scripts/
│   └── runDemos.js                   # End-to-end demo script (npm run demo)
├── src/
│   ├── app.js                        # Express app setup (importable for tests)
│   ├── server.js                     # HTTP server entrypoint & graceful shutdown
│   ├── config/index.js               # Port, mock delay, fictional assistant directory
│   ├── controllers/
│   │   ├── callController.js         # /api/calls, /api/jobs, and local /v1/calls
│   │   ├── healthController.js       # /api/health
│   │   ├── statusFeedController.js   # /api/status-feed
│   │   └── webhookController.js      # /api/webhooks/callback-job
│   ├── middleware/
│   │   ├── errorHandler.js           # Standardized Vomyra-style error envelope
│   │   ├── notFoundHandler.js        # 404 handler
│   │   └── requireJson.js            # Enforces Content-Type: application/json
│   ├── routes/
│   │   ├── callRoutes.js
│   │   ├── healthRoutes.js
│   │   ├── statusFeedRoutes.js
│   │   └── webhookRoutes.js
│   ├── services/
│   │   ├── callbackProcessor.js      # Orchestrates job mapping, idempotency & feed
│   │   ├── idempotencyService.js     # Atomic per-job in-flight deduplication
│   │   └── mockVomyraService.js      # Local mock of Vomyra POST /v1/calls
│   ├── store/memoryStore.js          # In-memory jobs, calls, feed & counters
│   ├── utils/
│   │   ├── AppError.js               # Structured HTTP error class
│   │   └── ids.js                    # Fictional Call ID, Event ID & timestamp helpers
│   └── validators/
│       ├── vomyraCallValidator.js    # Vomyra POST /v1/calls contract validator
│       └── webhookValidator.js       # Webhook payload & approval validator
└── tests/
    └── webhook.test.js               # 13 automated integration tests
```

---

## Installation Instructions

1. Clone the repository and enter the project directory:
   ```bash
   git clone <your-repo-url>
   cd Internship_Project
   ```
2. Install dependencies:
   ```bash
   npm install
   ```
   No `.env` file, database, API key, or external account is required.

---

## How to Run the Project

### Start the Server

```bash
npm start
```

Or run with auto-reload during development (requires Node.js 18.11+):

```bash
npm run dev
```

Default server URL: `http://localhost:3000`

Optional environment variables (no secrets):
- `PORT` — HTTP port (default: `3000`)
- `MOCK_API_DELAY_MS` — simulated local mock latency in ms (default: `120`)

### Run the Automated Test Suite

```bash
npm test
```

### Run the Self-Contained Demo Script

```bash
npm run demo
```

To run the demo script against a server you already started on port `3000` (note: running it a second time against the same in-memory server replays the same fixture `jobId`s and returns `duplicate: true` as expected):

```powershell
# PowerShell
$env:API_BASE_URL="http://localhost:3000"; npm run demo
```

```bash
# macOS / Linux / Git Bash
API_BASE_URL=http://localhost:3000 npm run demo
```

---

## API Endpoints

| Method | Endpoint | Description | Status Codes |
| :--- | :--- | :--- | :--- |
| `GET` | `/` | Service banner and endpoint list | `200` |
| `GET` | `/api/health` | Health status, mock mode, and store counters | `200` |
| `POST` | `/api/webhooks/callback-job` | n8n-compatible approved callback webhook | `201`, `200` (dup), `400`, `403`, `409`, `415`, `502` |
| `GET` | `/api/status-feed` | Local status feed (`?jobId=`, `?status=`, `?order=asc\|desc`, `?limit=1..500`) | `200`, `400` |
| `GET` | `/api/calls` | List all stored mock calls & provider attempt count | `200` |
| `GET` | `/api/calls/:callId` | Fetch a single mock call by Call ID | `200`, `404` |
| `GET` | `/api/jobs` | List all processed/in-flight jobs & delivery counts | `200` |
| `GET` | `/api/jobs/:jobId` | Fetch a single job record by Job ID | `200`, `404` |
| `POST` | `/v1/calls` | Standalone local mock of Vomyra Initiate Call API | `201`, `400`, `415`, `422`, `502` |
| `GET` | `/v1/calls` | List stored mock calls (local mirror) | `200` |
| `GET` | `/v1/calls/:callId` | Fetch a stored mock call by Call ID (local mirror) | `200`, `404` |

### Webhook Payload Schema (`POST /api/webhooks/callback-job`)

| Field | Type | Required | Description |
| :--- | :--- | :--- | :--- |
| `jobId` | string | Yes | Unique job ID (`1–64` chars, `[A-Za-z0-9_-]`) |
| `approved` | boolean | Yes | Must be strictly `true`; `false` returns `403` |
| `approvalStatus` | string | No | When provided, must equal `"approved"` (case-insensitive) |
| `phoneNumber` | string | Yes | Fictional E.164 phone number (e.g., `+12025550101`) |
| `assistantId` | string | Yes | 24-character hex ObjectId string |
| `customerName` | string | No | Customer name (`1–200` chars) |
| `additionalData` | object | No | Plain JSON object forwarded as `additional_data` |
| `simulateOutcome` | string | No | `"success"` (default) or `"failure"` (for local failure demo) |
| `idempotencyKey` | string | No | Optional idempotency key (can also be sent via `X-Idempotency-Key` header) |

Optional headers:
- `X-Webhook-Source` — e.g., `n8n` (recorded inside `additional_data.webhook_source` and status messages)
- `X-Idempotency-Key` — prevents reusing the same key across two different `jobId`s (`409 Conflict`)

---

## n8n Integration

Import `fixtures/n8n-workflow.example.json` into a local n8n instance. It sends a `POST` request to `http://localhost:3000/api/webhooks/callback-job` with `Content-Type: application/json`, `X-Webhook-Source: n8n`, `X-Idempotency-Key`, and a fictional approved callback payload.

---

## Demos & Expected Outputs

With the server running (`npm start`), run the following commands to reproduce each scenario. (All dynamic IDs and timestamps will differ on each run.)

### 1. Success Callback Demo

**Bash / curl:**
```bash
curl -i -X POST http://localhost:3000/api/webhooks/callback-job \
  -H "Content-Type: application/json" \
  -H "X-Webhook-Source: n8n" \
  -H "X-Idempotency-Key: demo-success-key-001" \
  --data @fixtures/approvedCallbackJob.json
```

**PowerShell:**
```powershell
Invoke-RestMethod -Method Post `
  -Uri "http://localhost:3000/api/webhooks/callback-job" `
  -Headers @{ "X-Webhook-Source" = "n8n"; "X-Idempotency-Key" = "demo-success-key-001" } `
  -ContentType "application/json" `
  -InFile "fixtures/approvedCallbackJob.json" | ConvertTo-Json -Depth 6
```

**Expected Output (`201 Created`):**
```json
{
  "success": true,
  "duplicate": false,
  "duplicateType": null,
  "message": "Mock Vomyra callback call initiated successfully.",
  "data": {
    "jobId": "JOB-DEMO-SUCCESS-001",
    "callId": "mock_call_f23e6442b0552484",
    "status": "initiated",
    "callStatus": "queued",
    "deliveryCount": 1,
    "providerAttemptCount": 1,
    "call": {
      "id": "mock_call_f23e6442b0552484",
      "assistant": {
        "id": "66aa00000000000000000001",
        "name": "Mock Sales Callback Assistant"
      },
      "call_type": "phone",
      "direction": "outbound",
      "phone_number": "+12025550101",
      "customer_name": "Alex Rivera",
      "status": "queued",
      "active": true,
      "is_demo_call": true,
      "additional_data": {
        "order_id": "ORD-MOCK-1001",
        "reason": "scheduled_callback_demo",
        "plan": "starter",
        "job_id": "JOB-DEMO-SUCCESS-001",
        "webhook_source": "demo-script"
      },
      "created_at": "2026-12-21T10:24:17.239Z"
    }
  }
}
```

### 2. Failure Callback Demo

**Bash / curl:**
```bash
curl -i -X POST http://localhost:3000/api/webhooks/callback-job \
  -H "Content-Type: application/json" \
  -H "X-Webhook-Source: n8n" \
  --data @fixtures/failedCallbackJob.json
```

**Expected Output (`502 Bad Gateway`):**
```json
{
  "success": false,
  "duplicate": false,
  "duplicateType": null,
  "message": "Callback job failed during local mock Vomyra call initiation.",
  "data": {
    "jobId": "JOB-DEMO-FAILURE-001",
    "callId": null,
    "status": "failed",
    "callStatus": "failed",
    "deliveryCount": 1,
    "providerAttemptCount": 1
  },
  "error": {
    "code": "mock_provider_failure",
    "message": "Mock Vomyra provider simulated an outbound call initiation failure."
  }
}
```

### 3. Unapproved & Invalid Job Rejection

**Unapproved job (`fixtures/unapprovedCallbackJob.json`):**
```bash
curl -i -X POST http://localhost:3000/api/webhooks/callback-job \
  -H "Content-Type: application/json" \
  --data @fixtures/unapprovedCallbackJob.json
```

**Expected Output (`403 Forbidden`):**
```json
{
  "success": false,
  "error": {
    "code": "job_not_approved",
    "message": "Callback job is not approved and was rejected.",
    "details": [
      {
        "field": "approved",
        "message": "Only approved jobs (approved: true) are accepted."
      }
    ]
  }
}
```

**Invalid payload (`fixtures/invalidCallbackJob.json`):** returns `400 Bad Request` with `code: "validation_error"` listing every failing field (`phoneNumber` and `assistantId`).

### 4. Concurrent Request Testing (Duplicate Prevention)

Send two simultaneous requests for the exact same `jobId` (`JOB-DEMO-CONCURRENT-001`):

**Node.js one-liner (cross-platform):**
```bash
node -e "
const fs = require('fs');
const body = fs.readFileSync('fixtures/concurrentCallbackJob.json', 'utf8');
const send = (src) => fetch('http://localhost:3000/api/webhooks/callback-job', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', 'X-Webhook-Source': src },
  body
}).then(async (r) => ({ status: r.status, body: await r.json() }));
Promise.all([send('n8n-worker-A'), send('n8n-worker-B')]).then((res) => console.log(JSON.stringify(res, null, 2)));
"
```

**Bash (parallel background curls):**
```bash
curl -s -X POST http://localhost:3000/api/webhooks/callback-job \
  -H "Content-Type: application/json" -H "X-Webhook-Source: n8n-worker-A" \
  --data @fixtures/concurrentCallbackJob.json &
curl -s -X POST http://localhost:3000/api/webhooks/callback-job \
  -H "Content-Type: application/json" -H "X-Webhook-Source: n8n-worker-B" \
  --data @fixtures/concurrentCallbackJob.json &
wait
```

**Expected Result (verified via both `npm run demo` and live `node src/server.js`):**
- Request A returns `201 Created` with `duplicate: false`, `providerAttemptCount: 1`, and a generated `callId` (e.g., `mock_call_0d063e3345e1a651` in `npm run demo`, `mock_call_2249f02002b87a18` in the live `src/server.js` test).
- Request B returns `200 OK` with `duplicate: true`, `duplicateType: "concurrent"`, `providerAttemptCount: 1`, and the **exact same `callId`**.
- `GET /api/jobs/JOB-DEMO-CONCURRENT-001` reports `deliveryCount: 2` and `providerAttemptCount: 1`.
- `GET /api/calls` shows only **1** mock call created (`providerAttempts: 1` on the isolated live test).
- Two *different* `jobId`s sent concurrently return **2 distinct `callId`s** in ~`138ms` (parallel, not serialized).

### 5. Retrieving the Local Status Feed

```bash
curl "http://localhost:3000/api/status-feed?order=asc&limit=50"
```

**Expected Output Snippet (actual `npm run demo` output showing success, concurrent deduplication, and timestamps):**
```json
[
  {
    "eventId": "evt_7e0da1358d6c",
    "jobId": "JOB-DEMO-SUCCESS-001",
    "callId": null,
    "status": "processing",
    "message": "Approved callback job accepted from demo-script; initiating local mock call.",
    "timestamp": "2026-12-21T10:24:17.103Z"
  },
  {
    "eventId": "evt_29f26b44c974",
    "jobId": "JOB-DEMO-SUCCESS-001",
    "callId": "mock_call_f23e6442b0552484",
    "status": "initiated",
    "callStatus": "queued",
    "message": "Mock Vomyra call mock_call_f23e6442b0552484 queued successfully.",
    "timestamp": "2026-12-21T10:24:17.239Z"
  },
  {
    "eventId": "evt_2941c36ec983",
    "jobId": "JOB-DEMO-CONCURRENT-001",
    "callId": null,
    "status": "processing",
    "message": "Approved callback job accepted from n8n-worker-A; initiating local mock call.",
    "timestamp": "2026-12-21T10:24:17.398Z"
  },
  {
    "eventId": "evt_2fc2d87e86ff",
    "jobId": "JOB-DEMO-CONCURRENT-001",
    "callId": "mock_call_0d063e3345e1a651",
    "status": "initiated",
    "callStatus": "queued",
    "message": "Mock Vomyra call mock_call_0d063e3345e1a651 queued successfully.",
    "timestamp": "2026-12-21T10:24:17.523Z"
  },
  {
    "eventId": "evt_5e862731ab09",
    "jobId": "JOB-DEMO-CONCURRENT-001",
    "callId": "mock_call_0d063e3345e1a651",
    "status": "duplicate_suppressed",
    "callStatus": "queued",
    "message": "Concurrent duplicate delivery suppressed; reused in-flight job result.",
    "timestamp": "2026-12-21T10:24:17.523Z"
  }
]
```

### 6. Automated Test Output (`npm test`)

```text
▶ Mock Vomyra Callback Webhook System
  ✔ returns service metadata and healthy stats (63.9815ms)
  ✔ processes an approved callback job, stores mock Call ID, and updates status feed (168.5779ms)
  ✔ handles simulated callback failure cleanly and records it in status feed (136.7777ms)
  ✔ rejects unapproved jobs without locking jobId for future approved delivery (134.6361ms)
  ✔ rejects invalid approvalStatus, malformed payloads, invalid JSON, and non-JSON content types (18.0224ms)
  ✔ creates exactly ONE mock call for 2 concurrent deliveries of the same job (142.6378ms)
  ✔ creates exactly ONE mock call under a burst of 10 concurrent deliveries and a later replay (138.8522ms)
  ✔ suppresses duplicate concurrent attempts for failing jobs too (137.8548ms)
  ✔ deduplicates concurrent requests for the same jobId even with different X-Idempotency-Key headers (125.6334ms)
  ✔ rejects reusing the same X-Idempotency-Key for two different jobs (126.5714ms)
  ✔ processes different jobs concurrently and independently (124.2797ms)
  ✔ supports the standalone local mock Vomyra POST /v1/calls contract (250.7824ms)
  ✔ filters status feed by status, order, and limit, validates query params, and returns 404 on unknown routes (253.9323ms)
✔ Mock Vomyra Callback Webhook System (1849.2118ms)
ℹ tests 13
ℹ suites 1
ℹ pass 13
ℹ fail 0
```

### 7. Live Server Concurrent Smoke Test (`node src/server.js`)

Sending 2 simultaneous `Promise.all` requests with `fixtures/concurrentCallbackJob.json` against `http://localhost:3000`:

```json
{
  "statuses": [200, 201],
  "duplicates": [false, true],
  "sameCallId": true,
  "callId": "mock_call_2249f02002b87a18",
  "storedCallCount": 1,
  "providerAttempts": 1,
  "feedStatuses": ["processing", "initiated", "duplicate_suppressed"]
}
```

---

## Limitations & Production Notes

- **In-memory storage** resets whenever the server restarts. In a production MERN deployment, replace `memoryStore` with MongoDB (unique index on `jobId` + atomic `findOneAndUpdate` / idempotency collection) or Redis locks.
- **Official API Contract NOT Directly Verified:** The live documentation page (`https://docs.vomyra.com/docs/api-reference/calls/create`) could not be fetched directly in this offline sandbox environment. Indexed search summaries disagree on the recipient phone field (`phone_number` vs `customer_number`), so exact live request/response field names remain unverified. Before integrating with the real Vomyra API outside this assignment, compare `src/validators/vomyraCallValidator.js` and `src/services/mockVomyraService.js` against the live docs page.
- **Mock provider only:** `POST /v1/calls` runs purely in-process with zero external API traffic.
- **No real credentials or phone numbers:** Authentication headers are intentionally not required in local mock mode; never point this service at real phone numbers or paste real API keys into payloads.

---

## License

MIT
