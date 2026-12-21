'use strict';

const AppError = require('../utils/AppError');

/**
 * Returns a consistent 404 JSON error for unknown routes.
 */
function notFoundHandler(req, res, next) {
  next(
    new AppError({
      message: `Route not found: ${req.method} ${req.originalUrl}`,
      statusCode: 404,
      code: 'not_found'
    })
  );
}

module.exports = notFoundHandler;
