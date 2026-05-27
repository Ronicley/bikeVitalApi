import Fastify, { type FastifyInstance } from 'fastify';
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
import { createProfileService } from './features/account/application/profile-service.js';
import { registerProfileRoutes } from './features/account/presentation/profile-routes.js';
import { createAppStateService } from './features/app-state/application/app-state-service.js';
import { registerAppStateRoutes } from './features/app-state/presentation/app-state-routes.js';
import { createSettingsService } from './features/settings/application/settings-service.js';
import { registerSettingsRoutes } from './features/settings/presentation/settings-routes.js';
import { createBikeService } from './features/bikes/application/bike-service.js';
import { registerBikeRoutes } from './features/bikes/presentation/bike-routes.js';
import { registerPresetRoutes } from './features/bikes/presentation/preset-routes.js';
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
      const profileService = createProfileService({ db: dependencies.db });
      const appStateService = createAppStateService({ db: dependencies.db });
      const settingsService = createSettingsService({ db: dependencies.db });
      const bikeService = createBikeService({ db: dependencies.db });

      registerAuthPlugin(app, { tokenService });
      registerAuthRoutes(app, {
        authService,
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
      registerPresetRoutes(app);
    }
  }

  return app;
}
