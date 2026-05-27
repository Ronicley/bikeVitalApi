import type { FastifyInstance } from 'fastify';
import { createHealthService, type HealthDependencies } from './health-service.js';

/**
 * Register `GET /health` on the Fastify instance.
 *
 * The route is unauthenticated — it is intended for Docker healthchecks and
 * local tooling. Mongo readiness is provided via the injected dependency so
 * the handler remains testable without a live MongoDB connection.
 */
export function registerHealthRoutes(app: FastifyInstance, deps: HealthDependencies): void {
  const healthService = createHealthService(deps);

  app.get('/health', async (request, reply) => {
    request.log.debug({ route: 'health.check' }, 'Checking API health');
    const result = await healthService.check();
    const statusCode = result.status === 'ok' ? 200 : 503;
    return reply.status(statusCode).send(result);
  });
}
