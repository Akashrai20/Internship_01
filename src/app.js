'use strict';

const express = require('express');
const healthRoutes = require('./routes/healthRoutes');
const webhookRoutes = require('./routes/webhookRoutes');
const statusFeedRoutes = require('./routes/statusFeedRoutes');
const { apiRouter, mockVomyraRouter } = require('./routes/callRoutes');
const notFoundHandler = require('./middleware/notFoundHandler');
const errorHandler = require('./middleware/errorHandler');

/**
 * Creates and configures the Express application instance without binding a port,
 * making it easy to import in automated tests and demo scripts.
 */
function createApp() {
  const app = express();

  app.disable('x-powered-by');
  app.use(express.json({ limit: '100kb' }));

  // Lightweight root banner describing the local mock service.
  app.get('/', (req, res) => {
    res.status(200).json({
      success: true,
      name: 'Mock Vomyra Callback Webhook System',
      mode: 'mock-local',
      note: 'Local simulation only. No real calls, numbers, credentials, or external Vomyra API requests.',
      endpoints: {
        health: 'GET /api/health',
        webhook: 'POST /api/webhooks/callback-job',
        statusFeed: 'GET /api/status-feed',
        calls: 'GET /api/calls',
        callById: 'GET /api/calls/:callId',
        jobs: 'GET /api/jobs',
        jobById: 'GET /api/jobs/:jobId',
        mockVomyraInitiateCall: 'POST /v1/calls'
      }
    });
  });

  app.use('/api/health', healthRoutes);
  app.use('/api/webhooks', webhookRoutes);
  app.use('/api/status-feed', statusFeedRoutes);
  app.use('/api', apiRouter);
  app.use('/v1', mockVomyraRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

module.exports = {
  createApp
};
