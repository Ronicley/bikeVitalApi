/**
 * Standard API error helpers.
 *
 * All application errors normalize to the documented DTO:
 *   { error: { code, message, fields? } }
 *
 * HTTP status codes are carried on the error instance so the error handler
 * can derive the response status without additional logic.
 */

export interface ErrorFields {
  [field: string]: string;
}

export interface ApiErrorBody {
  error: {
    code: string;
    message: string;
    fields?: ErrorFields;
  };
}

export class AppError extends Error {
  readonly statusCode: number;
  readonly code: string;
  readonly fields?: ErrorFields;

  constructor(statusCode: number, code: string, message: string, fields?: ErrorFields) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.code = code;
    this.fields = fields;
  }
}

export function badRequest(message: string, fields?: ErrorFields): AppError {
  return new AppError(400, 'bad_request', message, fields);
}

export function validationFailed(message: string, fields?: ErrorFields): AppError {
  return new AppError(400, 'validation_failed', message, fields);
}

export function validationFieldsFromIssues(
  issues: readonly { path: readonly PropertyKey[]; message: string }[],
): ErrorFields {
  return issues.reduce<ErrorFields>((fields, issue) => {
    if ('keys' in issue && Array.isArray(issue.keys)) {
      for (const key of issue.keys) {
        fields[String(key)] = 'Unrecognized field.';
      }
      return fields;
    }

    const [field] = issue.path;
    fields[field ? String(field) : '_'] = issue.message;
    return fields;
  }, {});
}

export function unauthorized(message = 'Unauthorized.'): AppError {
  return new AppError(401, 'unauthorized', message);
}

export function forbidden(message = 'Forbidden.'): AppError {
  return new AppError(403, 'forbidden', message);
}

export function notFound(message = 'Not found.'): AppError {
  return new AppError(404, 'not_found', message);
}

export function conflict(message: string): AppError {
  return new AppError(409, 'conflict', message);
}

export function internalError(message = 'An unexpected error occurred.'): AppError {
  return new AppError(500, 'internal_error', message);
}
