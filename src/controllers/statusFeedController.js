'use strict';

const config = require('../config');
const AppError = require('../utils/AppError');
const { memoryStore } = require('../store/memoryStore');

/**
 * GET /api/status-feed
 * Returns the local status feed with optional filtering by jobId, status, order, and limit.
 */
function getStatusFeed(req, res, next) {
  const jobId = typeof req.query.jobId === 'string' && req.query.jobId.trim()
    ? req.query.jobId.trim()
    : undefined;
  const status = typeof req.query.status === 'string' && req.query.status.trim()
    ? req.query.status.trim()
    : undefined;
  let order = 'desc';
  if (req.query.order !== undefined) {
    if (req.query.order !== 'asc' && req.query.order !== 'desc') {
      return next(
        new AppError({
          message: 'Query parameter "order" must be either "asc" or "desc".',
          statusCode: 400,
          code: 'validation_error'
        })
      );
    }
    order = req.query.order;
  }

  let limit = config.defaultStatusFeedLimit;
  if (req.query.limit !== undefined) {
    const parsedLimit = Number(req.query.limit);
    if (!Number.isInteger(parsedLimit) || parsedLimit < 1 || parsedLimit > config.maxStatusFeedLimit) {
      return next(
        new AppError({
          message: `Query parameter "limit" must be an integer between 1 and ${config.maxStatusFeedLimit}.`,
          statusCode: 400,
          code: 'validation_error'
        })
      );
    }
    limit = parsedLimit;
  }

  const events = memoryStore.getStatusFeed({ jobId, status, order, limit });

  return res.status(200).json({
    success: true,
    count: events.length,
    totalEvents: memoryStore.statusFeed.length,
    filters: {
      jobId: jobId || null,
      status: status || null,
      order,
      limit
    },
    data: events
  });
}

module.exports = {
  getStatusFeed
};
