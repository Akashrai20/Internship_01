'use strict';

const express = require('express');
const requireJson = require('../middleware/requireJson');
const {
  createMockCall,
  listCalls,
  getCallById,
  listJobs,
  getJobById
} = require('../controllers/callController');

const apiRouter = express.Router();
apiRouter.get('/calls', listCalls);
apiRouter.get('/calls/:callId', getCallById);
apiRouter.get('/jobs', listJobs);
apiRouter.get('/jobs/:jobId', getJobById);

// Standalone local mock mirroring Vomyra's /v1/calls endpoints.
const mockVomyraRouter = express.Router();
mockVomyraRouter.post('/calls', requireJson, createMockCall);
mockVomyraRouter.get('/calls', listCalls);
mockVomyraRouter.get('/calls/:callId', getCallById);

module.exports = {
  apiRouter,
  mockVomyraRouter
};
