'use strict';

const config = require('./config');
const { createApp } = require('./app');

const app = createApp();

const server = app.listen(config.port, () => {
  console.log(`Mock Vomyra Callback Webhook System running on http://localhost:${config.port}`);
  console.log(`Mode: ${config.mode} (no real Vomyra API calls or real phone numbers)`);
  console.log(`Webhook endpoint: POST http://localhost:${config.port}/api/webhooks/callback-job`);
  console.log(`Status feed:      GET  http://localhost:${config.port}/api/status-feed`);
  console.log(`Mock Vomyra API:  POST http://localhost:${config.port}/v1/calls`);
});

function shutdown(signal) {
  console.log(`\nReceived ${signal}. Shutting down gracefully...`);
  server.close(() => {
    process.exit(0);
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

module.exports = server;
