import type { FastifyInstance, FastifyError } from 'fastify';
import { AppError, type ApiErrorBody } from '../shared/http/errors.js';

/**
 * Fastify error handler plugin.
 *
 * Maps thrown errors to the standard error DTO:
 *   { error: { code, message, fields? } }
 *
 * - `AppError` instances map to their declared status code and code/message.
 * - Fastify validation errors (FST_ERR_VALIDATION) map to 400 validation_failed
 *   with field-level details where available.
 * - All other errors render as 500 internal_error without stack/secret leakage.
 */
export function registerErrorHandler(app: FastifyInstance): void {
  app.setErrorHandler((error: FastifyError | AppError | Error, request, reply) => {
    if (error instanceof AppError) {
      const logPayload = {
        code: error.code,
        statusCode: error.statusCode,
      };

      if (error.statusCode >= 500) {
        request.log.error(logPayload, 'Controller request failed');
      } else {
        request.log.warn(logPayload, 'Controller request rejected');
      }

      const body: ApiErrorBody = {
        error: {
          code: error.code,
          message: error.message,
          ...(error.fields ? { fields: error.fields } : {}),
        },
      };
      return reply.status(error.statusCode).send(body);
    }

    // Fastify built-in validation error
    if ('statusCode' in error && (error as FastifyError).statusCode === 400) {
      const fastifyError = error as FastifyError;
      request.log.warn({ code: 'validation_failed', statusCode: 400 }, 'Controller request validation failed');
      const body: ApiErrorBody = {
        error: {
          code: 'validation_failed',
          message: fastifyError.message || 'Invalid request payload.',
        },
      };
      return reply.status(400).send(body);
    }

    // Unknown errors — do not leak stack traces or internal details
    request.log.error(error, 'Unhandled controller error');
    const body: ApiErrorBody = {
      error: {
        code: 'internal_error',
        message: 'An unexpected error occurred.',
      },
    };
    return reply.status(500).send(body);
  });
}
