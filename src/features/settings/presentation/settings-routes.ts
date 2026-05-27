import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { requireAuthContext } from '../../../shared/http/auth-context.js';
import { validationFailed, validationFieldsFromIssues } from '../../../shared/http/errors.js';
import { logValidationWarning } from '../../../shared/http/controller-logging.js';
import type { SettingsService } from '../application/settings-service.js';

const patchSettingsSchema = z
  .object({
    locale: z.enum(['pt', 'en', 'es']).optional(),
    distanceUnit: z.enum(['km', 'mi']).optional(),
    themePreference: z.enum(['auto', 'light', 'dark']).optional(),
  })
  .strict()
  .refine((settings) => Object.keys(settings).length > 0, {
    message: 'At least one setting must be provided.',
  });

interface RegisterSettingsRoutesDependencies {
  settingsService: SettingsService;
}

export function registerSettingsRoutes(
  app: FastifyInstance,
  dependencies: RegisterSettingsRoutesDependencies,
): void {
  app.get('/v1/me/settings', { preHandler: app.requireAuth }, async (request, reply) => {
    const authContext = requireAuthContext(request);
    request.log.debug({ route: 'settings.get', accountId: authContext.accountId }, 'Fetching settings');
    const settings = await dependencies.settingsService.getSettings(authContext.accountId);
    return reply.status(200).send(settings);
  });

  app.patch('/v1/me/settings', { preHandler: app.requireAuth }, async (request: FastifyRequest<{ Body: unknown }>, reply) => {
    const authContext = requireAuthContext(request);
    const parsed = patchSettingsSchema.safeParse(request.body);

    if (!parsed.success) {
      logValidationWarning(request, 'settings.update', parsed.error.issues);
      throw validationFailed('Invalid request payload.', validationFieldsFromIssues(parsed.error.issues));
    }

    const settings = await dependencies.settingsService.updateSettings(authContext.accountId, parsed.data);
    request.log.info({ route: 'settings.update', accountId: authContext.accountId }, 'Settings updated');
    return reply.status(200).send(settings);
  });
}