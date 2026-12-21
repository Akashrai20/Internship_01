'use strict';

/**
 * Centralized Express error-handling middleware.
 * Returns a Vomyra-style `{ success: false, error: { ... } }` envelope.
 */
function errorHandler(err, req, res, next) {
  if (res.headersSent) {
    return next(err);
  }

  // Handle malformed JSON bodies rejected by express.json().
  if (err && err.type === 'entity.parse.failed') {
    return res.status(400).json({
      success: false,
      error: {
        code: 'invalid_json',
        message: 'Request body contains malformed JSON.'
      }
    });
  }

  // Handle oversized request bodies rejected by express.json().
  if (err && err.type === 'entity.too.large') {
    return res.status(413).json({
      success: false,
      error: {
        code: 'payload_too_large',
        message: 'Request body exceeds the maximum allowed size.'
      }
    });
  }

  const statusCode = err.statusCode || 500;
  const code = err.code || 'internal_error';
  const message = statusCode >= 500 && !err.code
    ? 'An unexpected internal server error occurred.'
    : err.message || 'Request failed.';

  return res.status(statusCode).json({
    success: false,
    error: {
      code,
      message,
      ...(err.details !== undefined ? { details: err.details } : {})
    }
  });
}

module.exports = errorHandler;
