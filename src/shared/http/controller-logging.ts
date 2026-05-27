import type { FastifyRequest } from 'fastify';
import type { z } from 'zod';

function issuePaths(issues: z.ZodIssue[]): string[] {
  return issues.map((issue) => issue.path.join('.') || 'body');
}

export function logValidationWarning(
  request: FastifyRequest,
  route: string,
  issues: z.ZodIssue[],
): void {
  request.log.warn(
    {
      route,
      fields: issuePaths(issues),
    },
    'Controller validation failed',
  );
}