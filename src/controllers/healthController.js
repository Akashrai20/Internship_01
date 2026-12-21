'use strict';

const config = require('../config');
const { memoryStore } = require('../store/memoryStore');

/**
 * GET /api/health
 * Basic health check and in-memory metrics for local inspection.
 */
function getHealth(req, res) {
  return res.status(200).json({
    success: true,
    status: 'ok',
    mode: config.mode,
    uptimeSeconds: Math.round(process.uptime() * 100) / 100,
    stats: memoryStore.getSummary()
  });
}

module.exports = {
  getHealth
};
