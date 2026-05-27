import Fastify, { type FastifyInstance } from 'fastify';
import cors from '@fastify/cors';
import { registerErrorHandler } from './plugins/error-handler.js';
import { registerHealthRoutes } from './features/health/health-routes.js';
import type { HealthDependencies } from './features/health/health-service.js';
import type { Db } from 'mongodb';
import type { Env } from './config/env.js';
import { createTokenService } from './features/auth/application/token-service.js';
import { createAuthService } from './features/auth/application/auth-service.js';
import type { AuthService } from './features/auth/application/auth-service.js';
import { registerAuthPlugin } from './plugins/auth.js';
import { registerAuthRoutes } from './features/auth/presentation/auth-routes.js';
import { createPasswordResetService } from './features/auth/application/password-reset-service.js';
import { createProfileService } from './features/account/application/profile-service.js';
import { registerProfileRoutes } from './features/account/presentation/profile-routes.js';
import { createAppStateService } from './features/app-state/application/app-state-service.js';
import { registerAppStateRoutes } from './features/app-state/presentation/app-state-routes.js';
import { createSettingsService } from './features/settings/application/settings-service.js';
import { registerSettingsRoutes } from './features/settings/presentation/settings-routes.js';
import { createBikeService } from './features/bikes/application/bike-service.js';
import { registerBikeRoutes } from './features/bikes/presentation/bike-routes.js';
import { registerPresetRoutes } from './features/bikes/presentation/preset-routes.js';
import { createBillingService } from './features/billing/application/billing-service.js';
import { registerAdminBillingRoutes } from './features/billing/presentation/admin-billing-routes.js';
import { registerMySubscriptionRoutes } from './features/billing/presentation/me-subscription-routes.js';
import { createComplaintService } from './features/complaints/application/complaint-service.js';
import { registerComplaintRoutes } from './features/complaints/presentation/complaint-routes.js';
import { createTelemetryService } from './features/telemetry/application/telemetry-service.js';
import { registerTelemetryRoutes } from './features/telemetry/presentation/telemetry-routes.js';
import { resolveLogLevel } from './config/env.js';

function buildLoggerOptions(dependencies?: AppDependencies) {
  const level = dependencies?.env?.LOG_LEVEL ?? resolveLogLevel();
  const nodeEnv = dependencies?.env?.NODE_ENV ?? process.env['NODE_ENV'] ?? 'production';

  if (nodeEnv === 'development') {
    return {
      level,
      transport: {
        target: 'pino-pretty',
        options: {
          colorize: true,
          levelFirst: true,
          translateTime: 'HH:MM:ss.l',
          ignore: 'pid,hostname',
        },
      },
    };
  }

  return {
    level,
    formatters: {
      level(label: string) {
        if (label === 'info') return { level: 'log' };
        if (label === 'warn') return { level: 'warning' };

        return { level: label };
      },
    },
  };
}

/**
 * Dependencies injected into the app builder.
 * Extended by later plans to include DB client, services, etc.
 */
export interface AppDependencies extends HealthDependencies {
  db?: Db;
  env?: Env;
  authService?: AuthService;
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
    logger: buildLoggerOptions(dependencies),
  });

  const corsOrigins = (
    dependencies?.env?.ADMIN_FRONTEND_ORIGINS?.split(',') ??
    ['http://localhost:9001', 'http://127.0.0.1:9001']
  )
    .map((origin) => origin.trim())
    .filter((origin) => origin.length > 0);

  void app.register(cors, {
    origin: corsOrigins,
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  });

  registerErrorHandler(app);

  if (dependencies) {
    registerHealthRoutes(app, dependencies);

    if (dependencies.db && dependencies.env) {
      const tokenService = createTokenService(dependencies.env);
      const authService = dependencies.authService ??
        createAuthService({
          db: dependencies.db,
          env: dependencies.env,
          tokenService,
        });
      const passwordResetService = createPasswordResetService({
        db: dependencies.db,
        nodeEnv: dependencies.env.NODE_ENV,
      });
      const profileService = createProfileService({ db: dependencies.db });
      const appStateService = createAppStateService({ db: dependencies.db });
      const settingsService = createSettingsService({ db: dependencies.db });
      const bikeService = createBikeService({ db: dependencies.db });
      const billingService = createBillingService({ db: dependencies.db });
      const complaintService = createComplaintService({ db: dependencies.db });
      const telemetryService = createTelemetryService({ db: dependencies.db });

      registerAuthPlugin(app, { tokenService });
      registerAuthRoutes(app, {
        authService,
        passwordResetService,
        env: dependencies.env,
      });
      registerProfileRoutes(app, {
        profileService,
      });
      registerAppStateRoutes(app, {
        appStateService,
      });
      registerSettingsRoutes(app, {
        settingsService,
      });
      registerBikeRoutes(app, {
        bikeService,
      });
      registerAdminBillingRoutes(app, {
        billingService,
      });
      registerMySubscriptionRoutes(app, {
        billingService,
      });
      registerComplaintRoutes(app, {
        complaintService,
      });
      registerTelemetryRoutes(app, {
        telemetryService,
      });
      registerPresetRoutes(app);
    }
  }

  return app;
}
