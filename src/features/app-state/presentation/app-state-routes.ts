import type { FastifyInstance } from 'fastify';
import type { AppStateService } from '../application/app-state-service.js';
import { requireAuthContext } from '../../../shared/http/auth-context.js';

interface RegisterAppStateRoutesDependencies {
  appStateService: AppStateService;
}

export function registerAppStateRoutes(
  app: FastifyInstance,
  dependencies: RegisterAppStateRoutesDependencies,
): void {
  app.get('/v1/me/app-state', { preHandler: app.requireAuth }, async (request, reply) => {
    const authContext = requireAuthContext(request);
    request.log.debug({ route: 'appState.get', accountId: authContext.accountId }, 'Fetching app state');
    const appState = await dependencies.appStateService.getAppState(authContext.accountId);
    return reply.status(200).send(appState);
  });
}