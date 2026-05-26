import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { Env } from '../../../config/env.js';
import type { AuthService } from '../application/auth-service.js';
import { forbidden } from '../../../shared/http/errors.js';
import { requireAuthContext } from '../../../shared/http/auth-context.js';

const refreshRequestSchema = z.object({
  refreshToken: z.string().min(1),
});

const googleOAuthRequestSchema = z.object({
  providerToken: z.string().min(1),
});

const appleOAuthRequestSchema = z
  .object({
    providerToken: z.string().min(1).optional(),
    authorizationCode: z.string().min(1).optional(),
  })
  .refine((payload) => Boolean(payload.providerToken || payload.authorizationCode), {
    message: 'Either providerToken or authorizationCode is required.',
  });

const emailAuthRequestSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(8),
});

const emailSignUpRequestSchema = emailAuthRequestSchema.extend({
  name: z.string().trim().min(1).max(100).optional(),
});

const changePasswordRequestSchema = z
  .object({
    currentPassword: z.string().trim().min(1),
    newPassword: z.string().trim().min(8),
  })
  .strict();

interface RegisterAuthRoutesDependencies {
  authService: AuthService;
  env: Env;
}

function setNoStore(reply: { header: (name: string, value: string) => unknown }): void {
  reply.header('Cache-Control', 'no-store');
}

export function registerAuthRoutes(
  app: FastifyInstance,
  dependencies: RegisterAuthRoutesDependencies,
): void {
  const authService = dependencies.authService;

  app.post('/v1/auth/dev/sign-in', async (_request, reply) => {
    if (!(dependencies.env.NODE_ENV === 'development' || dependencies.env.NODE_ENV === 'test')) {
      throw forbidden('Development sign-in is disabled in this environment.');
    }

    const result = await authService.signInWithDevUser();
    setNoStore(reply);
    return reply.status(200).send(result);
  });

  app.post('/v1/auth/oauth/google', async (request: FastifyRequest<{ Body: unknown }>, reply) => {
    const parsed = googleOAuthRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({
        error: {
          code: 'validation_failed',
          message: 'Invalid request payload.',
        },
      });
    }

    const result = await authService.signInWithGoogle(parsed.data.providerToken);
    setNoStore(reply);
    return reply.status(200).send(result);
  });

  app.post('/v1/auth/oauth/apple', async (request: FastifyRequest<{ Body: unknown }>, reply) => {
    const parsed = appleOAuthRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({
        error: {
          code: 'validation_failed',
          message: 'Invalid request payload.',
        },
      });
    }

    const result = await authService.signInWithApple(parsed.data);
    setNoStore(reply);
    return reply.status(200).send(result);
  });

  app.post('/v1/auth/email/sign-up', async (request: FastifyRequest<{ Body: unknown }>, reply) => {
    const parsed = emailSignUpRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({
        error: {
          code: 'validation_failed',
          message: 'Invalid request payload.',
        },
      });
    }

    const result = await authService.signUpWithEmail(parsed.data);
    setNoStore(reply);
    return reply.status(200).send(result);
  });

  app.post('/v1/auth/email/sign-in', async (request: FastifyRequest<{ Body: unknown }>, reply) => {
    const parsed = emailAuthRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({
        error: {
          code: 'validation_failed',
          message: 'Invalid request payload.',
        },
      });
    }

    const result = await authService.signInWithEmail(parsed.data);
    setNoStore(reply);
    return reply.status(200).send(result);
  });

  app.post('/v1/auth/email/change-password', { preHandler: app.requireAuth }, async (request: FastifyRequest<{ Body: unknown }>, reply) => {
    const parsed = changePasswordRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({
        error: {
          code: 'validation_failed',
          message: 'Invalid request payload.',
        },
      });
    }

    const authContext = requireAuthContext(request);
    await authService.changePassword(authContext.accountId, parsed.data);
    return reply.status(204).send();
  });

  app.post('/v1/auth/refresh', async (request: FastifyRequest<{ Body: unknown }>, reply) => {
    const parsed = refreshRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({
        error: {
          code: 'validation_failed',
          message: 'Invalid request payload.',
        },
      });
    }

    const result = await authService.refreshSession(parsed.data.refreshToken);
    setNoStore(reply);
    return reply.status(200).send(result);
  });

  app.get('/v1/auth/session', { preHandler: app.requireAuth }, async (request, reply) => {
    const authContext = requireAuthContext(request);
    const session = await authService.getCurrentSession(authContext.accountId, authContext.sessionId);
    return reply.status(200).send({ session });
  });

  app.post('/v1/auth/sign-out', { preHandler: app.requireAuth }, async (request, reply) => {
    const authContext = requireAuthContext(request);
    await authService.signOutCurrentSession(authContext.accountId, authContext.sessionId);
    return reply.status(204).send();
  });
}
