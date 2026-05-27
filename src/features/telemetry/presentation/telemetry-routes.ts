import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { TelemetryService } from '../application/telemetry-service.js';
import { requireAuthContext } from '../../../shared/http/auth-context.js';
import { validationFailed, validationFieldsFromIssues } from '../../../shared/http/errors.js';
import { logValidationWarning } from '../../../shared/http/controller-logging.js';

const telemetryMetadataValueSchema = z.union([z.string(), z.number(), z.boolean(), z.null()]);

const recordActivityEventSchema = z.object({
  eventId: z.string().trim().min(1).max(120),
  eventType: z.enum(['app_open', 'session_restored', 'sign_in', 'screen_viewed', 'ride_created', 'bike_created']),
  screenName: z.string().trim().min(1).max(80).optional(),
  metadata: z.record(z.string(), telemetryMetadataValueSchema).optional(),
  occurredAt: z.string().datetime().optional(),
}).strict();

const activeUsersDashboardQuerySchema = z.object({
  periodDays: z.coerce.number().int().min(1).max(90).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
}).strict();

interface RegisterTelemetryRoutesDependencies {
  telemetryService: TelemetryService;
}

export function registerTelemetryRoutes(app: FastifyInstance, dependencies: RegisterTelemetryRoutesDependencies): void {
  app.post('/v1/me/telemetry/activity', { preHandler: app.requireAuth }, async (request: FastifyRequest<{ Body: unknown }>, reply) => {
    const parsed = recordActivityEventSchema.safeParse(request.body);
    if (!parsed.success) {
      logValidationWarning(request, 'telemetry.recordActivity', parsed.error.issues);
      throw validationFailed('Invalid request payload.', validationFieldsFromIssues(parsed.error.issues));
    }

    const authContext = requireAuthContext(request);
    const result = await dependencies.telemetryService.recordActivityEvent({
      eventId: parsed.data.eventId,
      accountId: authContext.accountId,
      sessionId: authContext.sessionId,
      eventType: parsed.data.eventType,
      screenName: parsed.data.screenName,
      metadata: parsed.data.metadata,
      occurredAt: parsed.data.occurredAt ? new Date(parsed.data.occurredAt) : undefined,
    });

    return reply.status(202).send(result);
  });

  app.get('/v1/admin/telemetry/active-users', { preHandler: app.requireAdmin }, async (request: FastifyRequest<{ Querystring: unknown }>, reply) => {
    const parsed = activeUsersDashboardQuerySchema.safeParse(request.query ?? {});
    if (!parsed.success) {
      logValidationWarning(request, 'telemetry.activeUsersDashboard', parsed.error.issues);
      throw validationFailed('Invalid request query.', validationFieldsFromIssues(parsed.error.issues));
    }

    const dashboard = await dependencies.telemetryService.getActiveUsersDashboard(parsed.data);
    return reply.status(200).send(dashboard);
  });
}