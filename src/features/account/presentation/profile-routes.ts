import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { ProfileService } from '../application/profile-service.js';
import { requireAuthContext } from '../../../shared/http/auth-context.js';
import { validationFailed, validationFieldsFromIssues } from '../../../shared/http/errors.js';

const patchProfileSchema = z
  .object({
    name: z.string().trim().min(1),
  })
  .strict();

interface RegisterProfileRoutesDependencies {
  profileService: ProfileService;
}

export function registerProfileRoutes(
  app: FastifyInstance,
  dependencies: RegisterProfileRoutesDependencies,
): void {
  app.get('/v1/me/profile', { preHandler: app.requireAuth }, async (request, reply) => {
    const authContext = requireAuthContext(request);
    const profile = await dependencies.profileService.getProfile(authContext.accountId);
    return reply.status(200).send(profile);
  });

  app.patch('/v1/me/profile', { preHandler: app.requireAuth }, async (request: FastifyRequest<{ Body: unknown }>, reply) => {
    const authContext = requireAuthContext(request);
    const parsed = patchProfileSchema.safeParse(request.body);

    if (!parsed.success) {
      throw validationFailed('Invalid request payload.', validationFieldsFromIssues(parsed.error.issues));
    }

    const profile = await dependencies.profileService.updateDisplayName(authContext.accountId, parsed.data.name);
    return reply.status(200).send(profile);
  });
}