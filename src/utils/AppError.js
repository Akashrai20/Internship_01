'use strict';

/**
 * Structured application error used across validators, services, and middleware
 * so HTTP responses stay consistent and machine-readable.
 */
class AppError extends Error {
  /**
   * @param {object} options
   * @param {string} options.message - Human-readable error message.
   * @param {number} [options.statusCode=500] - HTTP status code.
   * @param {string} [options.code='internal_error'] - Machine-readable error code.
   * @param {unknown} [options.details] - Optional validation or diagnostic details.
   */
  constructor({ message, statusCode = 500, code = 'internal_error', details = undefined }) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
    Error.captureStackTrace?.(this, this.constructor);
  }
}

module.exports = AppError;
