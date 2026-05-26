import Fastify, { type FastifyInstance } from 'fastify';

/**
 * Dependencies injected into the app builder.
 * Extended by later plans to include DB client, services, etc.
 */
export interface AppDependencies {
  // Placeholder — Plan 03 injects MongoClient and service instances here.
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

  // Plan 03 registers: GET /health, GET /v1/me/app-state, auth routes, etc.
  // Register routes here as plugins in later plans.

  void dependencies; // suppress unused-param lint until dependencies are used

  return app;
}
