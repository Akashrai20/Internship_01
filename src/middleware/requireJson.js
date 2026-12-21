'use strict';

const AppError = require('../utils/AppError');

/**
 * Ensures write endpoints receive JSON payloads (compatible with n8n HTTP Request nodes).
 */
function requireJson(req, res, next) {
  if (!req.is('application/json')) {
    return next(
      new AppError({
        message: 'Content-Type must be application/json.',
        statusCode: 415,
        code: 'unsupported_media_type'
      })
    );
  }
  return next();
}

module.exports = requireJson;
