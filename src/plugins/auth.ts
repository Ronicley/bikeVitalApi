import type {
  FastifyInstance,
  FastifyReply,
  FastifyRequest,
  preHandlerHookHandler,
} from 'fastify';
import type { TokenService } from '../features/auth/application/token-service.js';
import { forbidden, unauthorized } from '../shared/http/errors.js';
import type { AuthenticatedContext } from '../shared/http/auth-context.js';

declare module 'fastify' {
  interface FastifyRequest {
    authContext?: AuthenticatedContext;
  }

  interface FastifyInstance {
    requireAuth: preHandlerHookHandler;
    requireAdmin: preHandlerHookHandler;
  }
}

interface RegisterAuthPluginDependencies {
  tokenService: TokenService;
}

function extractBearerToken(request: FastifyRequest): string {
  const authorizationHeader = request.headers.authorization;
  if (!authorizationHeader) {
    throw unauthorized();
  }

  const [scheme, token] = authorizationHeader.split(' ');
  if (scheme !== 'Bearer' || !token) {
    throw unauthorized();
  }

  return token;
}

export function registerAuthPlugin(
  app: FastifyInstance,
  dependencies: RegisterAuthPluginDependencies,
): void {
  app.decorate('requireAuth', async function requireAuth(
    request: FastifyRequest,
    _reply: FastifyReply,
  ): Promise<void> {
    const token = extractBearerToken(request);
    const claims = await dependencies.tokenService.verifyAccessToken(token);

    request.authContext = {
      accountId: claims.accountId,
      sessionId: claims.sessionId,
      provider: claims.provider,
      role: claims.role,
    };
  });

  app.decorate('requireAdmin', async function requireAdmin(
    request: FastifyRequest,
    _reply: FastifyReply,
  ): Promise<void> {
    const token = extractBearerToken(request);
    const claims = await dependencies.tokenService.verifyAccessToken(token);

    request.authContext = {
      accountId: claims.accountId,
      sessionId: claims.sessionId,
      provider: claims.provider,
      role: claims.role,
    };

    if (request.authContext?.role !== 'admin') {
      throw forbidden('Admin role required.');
    }
  });
}
