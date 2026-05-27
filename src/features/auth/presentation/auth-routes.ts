import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { Env } from '../../../config/env.js';
import type { AuthService } from '../application/auth-service.js';
import type { PasswordResetService } from '../application/password-reset-service.js';
import { forbidden } from '../../../shared/http/errors.js';
import { requireAuthContext } from '../../../shared/http/auth-context.js';
import { logValidationWarning } from '../../../shared/http/controller-logging.js';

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

const forgotPasswordRequestSchema = z
  .object({
    email: z.string().trim().email(),
  })
  .strict();

const resetPasswordRequestSchema = z
  .object({
    email: z.string().trim().email(),
    token: z.string().trim().min(1),
    newPassword: z.string().trim().min(8),
  })
  .strict();

interface RegisterAuthRoutesDependencies {
  authService: AuthService;
  passwordResetService: PasswordResetService;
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

  app.post('/v1/auth/dev/sign-in', async (request, reply) => {
    if (!(dependencies.env.NODE_ENV === 'development' || dependencies.env.NODE_ENV === 'test')) {
      request.log.warn({ route: 'auth.devSignIn' }, 'Development sign-in blocked outside local environment');
      throw forbidden('Development sign-in is disabled in this environment.');
    }

    const result = await authService.signInWithDevUser();
    request.log.info(
      { route: 'auth.devSignIn', accountId: result.session.user.id, provider: result.session.user.provider },
      'Development sign-in completed',
    );
    setNoStore(reply);
    return reply.status(200).send(result);
  });

  app.post('/v1/auth/oauth/google', async (request: FastifyRequest<{ Body: unknown }>, reply) => {
    const parsed = googleOAuthRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      logValidationWarning(request, 'auth.googleSignIn', parsed.error.issues);
      return reply.status(400).send({
        error: {
          code: 'validation_failed',
          message: 'Invalid request payload.',
        },
      });
    }

    const result = await authService.signInWithGoogle(parsed.data.providerToken);
    request.log.info(
      { route: 'auth.googleSignIn', accountId: result.session.user.id, provider: result.session.user.provider },
      'Google sign-in completed',
    );
    setNoStore(reply);
    return reply.status(200).send(result);
  });

  app.post('/v1/auth/oauth/apple', async (request: FastifyRequest<{ Body: unknown }>, reply) => {
    const parsed = appleOAuthRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      logValidationWarning(request, 'auth.appleSignIn', parsed.error.issues);
      return reply.status(400).send({
        error: {
          code: 'validation_failed',
          message: 'Invalid request payload.',
        },
      });
    }

    const result = await authService.signInWithApple(parsed.data);
    request.log.info(
      { route: 'auth.appleSignIn', accountId: result.session.user.id, provider: result.session.user.provider },
      'Apple sign-in completed',
    );
    setNoStore(reply);
    return reply.status(200).send(result);
  });

  app.post('/v1/auth/email/sign-up', async (request: FastifyRequest<{ Body: unknown }>, reply) => {
    const parsed = emailSignUpRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      logValidationWarning(request, 'auth.emailSignUp', parsed.error.issues);
      return reply.status(400).send({
        error: {
          code: 'validation_failed',
          message: 'Invalid request payload.',
        },
      });
    }

    const result = await authService.signUpWithEmail(parsed.data);
    request.log.info(
      { route: 'auth.emailSignUp', accountId: result.session.user.id, provider: result.session.user.provider },
      'Email sign-up completed',
    );
    setNoStore(reply);
    return reply.status(200).send(result);
  });

  app.post('/v1/auth/email/sign-in', async (request: FastifyRequest<{ Body: unknown }>, reply) => {
    const parsed = emailAuthRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      logValidationWarning(request, 'auth.emailSignIn', parsed.error.issues);
      return reply.status(400).send({
        error: {
          code: 'validation_failed',
          message: 'Invalid request payload.',
        },
      });
    }

    const result = await authService.signInWithEmail(parsed.data);
    request.log.info(
      { route: 'auth.emailSignIn', accountId: result.session.user.id, provider: result.session.user.provider },
      'Email sign-in completed',
    );
    setNoStore(reply);
    return reply.status(200).send(result);
  });

  app.post('/v1/auth/admin/sign-in', async (request: FastifyRequest<{ Body: unknown }>, reply) => {
    const parsed = emailAuthRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      logValidationWarning(request, 'auth.adminEmailSignIn', parsed.error.issues);
      return reply.status(400).send({
        error: {
          code: 'validation_failed',
          message: 'Invalid request payload.',
        },
      });
    }

    const result = await authService.signInAdminWithEmail(parsed.data);
    request.log.info(
      { route: 'auth.adminEmailSignIn', accountId: result.session.user.id, provider: result.session.user.provider },
      'Admin email sign-in completed',
    );
    setNoStore(reply);
    return reply.status(200).send(result);
  });

  app.post('/v1/auth/email/change-password', { preHandler: app.requireAuth }, async (request: FastifyRequest<{ Body: unknown }>, reply) => {
    const parsed = changePasswordRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      logValidationWarning(request, 'auth.changePassword', parsed.error.issues);
      return reply.status(400).send({
        error: {
          code: 'validation_failed',
          message: 'Invalid request payload.',
        },
      });
    }

    const authContext = requireAuthContext(request);
    await authService.changePassword(authContext.accountId, parsed.data);
    request.log.info(
      { route: 'auth.changePassword', accountId: authContext.accountId, sessionId: authContext.sessionId },
      'Password changed',
    );
    return reply.status(204).send();
  });

  app.post('/v1/auth/email/forgot-password', async (request: FastifyRequest<{ Body: unknown }>, reply) => {
    const parsed = forgotPasswordRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      logValidationWarning(request, 'auth.forgotPassword', parsed.error.issues);
      return reply.status(400).send({
        error: {
          code: 'validation_failed',
          message: 'Invalid request payload.',
        },
      });
    }

    const result = await dependencies.passwordResetService.requestPasswordReset(parsed.data.email);
    return reply.status(202).send({
      accepted: true,
      ...(typeof result.resetToken === 'string' ? { resetToken: result.resetToken } : {}),
    });
  });

  app.post('/v1/auth/email/reset-password', async (request: FastifyRequest<{ Body: unknown }>, reply) => {
    const parsed = resetPasswordRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      logValidationWarning(request, 'auth.resetPassword', parsed.error.issues);
      return reply.status(400).send({
        error: {
          code: 'validation_failed',
          message: 'Invalid request payload.',
        },
      });
    }

    await dependencies.passwordResetService.resetPassword(parsed.data);
    return reply.status(204).send();
  });

  app.post('/v1/auth/refresh', async (request: FastifyRequest<{ Body: unknown }>, reply) => {
    const parsed = refreshRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      logValidationWarning(request, 'auth.refreshSession', parsed.error.issues);
      return reply.status(400).send({
        error: {
          code: 'validation_failed',
          message: 'Invalid request payload.',
        },
      });
    }

    const result = await authService.refreshSession(parsed.data.refreshToken);
    request.log.info(
      { route: 'auth.refreshSession', accountId: result.session.user.id, provider: result.session.user.provider },
      'Session refreshed',
    );
    setNoStore(reply);
    return reply.status(200).send(result);
  });

  app.get('/v1/auth/session', { preHandler: app.requireAuth }, async (request, reply) => {
    const authContext = requireAuthContext(request);
    request.log.debug(
      { route: 'auth.getSession', accountId: authContext.accountId, sessionId: authContext.sessionId },
      'Fetching current session',
    );
    const session = await authService.getCurrentSession(authContext.accountId, authContext.sessionId);
    return reply.status(200).send({ session });
  });

  app.post('/v1/auth/sign-out', { preHandler: app.requireAuth }, async (request, reply) => {
    const authContext = requireAuthContext(request);
    await authService.signOutCurrentSession(authContext.accountId, authContext.sessionId);
    request.log.info(
      { route: 'auth.signOut', accountId: authContext.accountId, sessionId: authContext.sessionId },
      'Current session signed out',
    );
    return reply.status(204).send();
  });
}
