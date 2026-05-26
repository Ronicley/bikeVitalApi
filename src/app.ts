import Fastify, { type FastifyInstance } from 'fastify';
import { registerErrorHandler } from './plugins/error-handler.js';
import { registerHealthRoutes } from './features/health/health-routes.js';
import type { HealthDependencies } from './features/health/health-service.js';

/**
 * Dependencies injected into the app builder.
 * Extended by later plans to include DB client, services, etc.
 */
export interface AppDependencies extends HealthDependencies {
  // Plan 04 will add MongoClient and other service instances here.
}

/**
 * Build and return a configured Fastify application instance.
 *
 * Keeps configuration separate from the listening lifecycle so that tests can
 * call `buildApp()` without binding a port.
 *
 * Route registration is intentionally minimal: `/health` will be wired in
 * Plan 03 once the MongoDB connection lifecycle is in place.
 */
export function buildApp(dependencies?: AppDependencies): FastifyInstance {
  const app = Fastify({
    logger: {
      level: process.env['NODE_ENV'] === 'test' ? 'silent' : 'info',
    },
  });

  registerErrorHandler(app);

  if (dependencies) {
    registerHealthRoutes(app, dependencies);
  }

  return app;
}
