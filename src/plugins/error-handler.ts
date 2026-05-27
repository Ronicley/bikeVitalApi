import type { FastifyInstance, FastifyError } from 'fastify';
import { AppError, type ApiErrorBody } from '../shared/http/errors.js';

function fastifyClientStatusCode(error: FastifyError | AppError | Error): number | undefined {
  const statusCode = (error as FastifyError).statusCode;
  return typeof statusCode === 'number' && statusCode >= 400 && statusCode < 500 ? statusCode : undefined;
}

function fastifyClientErrorCode(statusCode: number): string {
  if (statusCode === 400) {
    return 'validation_failed';
  }

  if (statusCode === 415) {
    return 'unsupported_media_type';
  }

  return 'bad_request';
}

/**
 * Fastify error handler plugin.
 *
 * Maps thrown errors to the standard error DTO:
 *   { error: { code, message, fields? } }
 *
 * - `AppError` instances map to their declared status code and code/message.
 * - Fastify client-side parser/validation errors preserve their 4xx status.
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

    const fastifyStatusCode = fastifyClientStatusCode(error);
    if (fastifyStatusCode) {
      const code = fastifyClientErrorCode(fastifyStatusCode);
      request.log.warn({ code, statusCode: fastifyStatusCode }, 'Controller request rejected by Fastify');
      const body: ApiErrorBody = {
        error: {
          code,
          message: error.message || 'Invalid request payload.',
        },
      };
      return reply.status(fastifyStatusCode).send(body);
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
