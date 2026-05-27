import type { FastifyRequest } from 'fastify';
import { unauthorized } from './errors.js';
import type { AccountRole, AuthProvider } from '../../features/auth/domain/auth-types.js';

export interface AuthenticatedContext {
  accountId: string;
  sessionId: string;
  provider: AuthProvider;
  role: AccountRole;
}

export function requireAuthContext(request: FastifyRequest): AuthenticatedContext {
  if (!request.authContext) {
    throw unauthorized();
  }

  return request.authContext;
}
