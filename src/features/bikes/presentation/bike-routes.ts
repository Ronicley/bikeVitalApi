import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { requireAuthContext } from '../../../shared/http/auth-context.js';
import { validationFailed, validationFieldsFromIssues } from '../../../shared/http/errors.js';
import { logValidationWarning } from '../../../shared/http/controller-logging.js';
import type { BikeService } from '../application/bike-service.js';

const componentInputSchema = z
  .object({
    id: z.string().optional(),
    name: z.string().trim().min(1),
    intervalHours: z.number().positive(),
    initialUsageHours: z.number().nonnegative(),
  })
  .strict();

const createBikeSchema = z
  .object({
    name: z.string().trim().min(1),
    type: z.enum(['mtb', 'road', 'gravel']),
    notes: z.string().optional(),
    components: z.array(componentInputSchema).optional(),
  })
  .strict();

const updateBikeSchema = createBikeSchema.partial().refine((input) => Object.keys(input).length > 0, {
  message: 'At least one bike field must be provided.',
});

interface BikeRouteParams {
  bikeId: string;
}

interface RegisterBikeRoutesDependencies {
  bikeService: BikeService;
}

export function registerBikeRoutes(app: FastifyInstance, dependencies: RegisterBikeRoutesDependencies): void {
  app.get('/v1/bikes', { preHandler: app.requireAuth }, async (request, reply) => {
    const authContext = requireAuthContext(request);
    request.log.debug({ route: 'bikes.list', accountId: authContext.accountId }, 'Fetching bike setup');
    const bikeSetup = await dependencies.bikeService.getBikeSetup(authContext.accountId);
    return reply.status(200).send(bikeSetup);
  });

  app.post('/v1/bikes', { preHandler: app.requireAuth }, async (request: FastifyRequest<{ Body: unknown }>, reply) => {
    const authContext = requireAuthContext(request);
    const parsed = createBikeSchema.safeParse(request.body);
    if (!parsed.success) {
      logValidationWarning(request, 'bikes.create', parsed.error.issues);
      throw validationFailed('Invalid request payload.', validationFieldsFromIssues(parsed.error.issues));
    }

    const input = parsed.data;
    const bikeSetup = await dependencies.bikeService.createBike(authContext.accountId, input);
    request.log.info({ route: 'bikes.create', accountId: authContext.accountId }, 'Bike created');
    return reply.status(201).send(bikeSetup);
  });

  app.patch(
    '/v1/bikes/:bikeId',
    { preHandler: app.requireAuth },
    async (request: FastifyRequest<{ Body: unknown; Params: BikeRouteParams }>, reply) => {
      const authContext = requireAuthContext(request);
      const parsed = updateBikeSchema.safeParse(request.body);
      if (!parsed.success) {
        logValidationWarning(request, 'bikes.update', parsed.error.issues);
        throw validationFailed('Invalid request payload.', validationFieldsFromIssues(parsed.error.issues));
      }

      const input = parsed.data;
      const bikeSetup = await dependencies.bikeService.updateBike(authContext.accountId, request.params.bikeId, input);
      request.log.info(
        { route: 'bikes.update', accountId: authContext.accountId, bikeId: request.params.bikeId },
        'Bike updated',
      );
      return reply.status(200).send(bikeSetup);
    },
  );

  app.post(
    '/v1/bikes/:bikeId/archive',
    { preHandler: app.requireAuth },
    async (request: FastifyRequest<{ Params: BikeRouteParams }>, reply) => {
      const authContext = requireAuthContext(request);
      const bikeSetup = await dependencies.bikeService.archiveBike(authContext.accountId, request.params.bikeId);
      request.log.info(
        { route: 'bikes.archive', accountId: authContext.accountId, bikeId: request.params.bikeId },
        'Bike archived',
      );
      return reply.status(200).send(bikeSetup);
    },
  );

  app.post(
    '/v1/bikes/:bikeId/restore',
    { preHandler: app.requireAuth },
    async (request: FastifyRequest<{ Params: BikeRouteParams }>, reply) => {
      const authContext = requireAuthContext(request);
      const bikeSetup = await dependencies.bikeService.restoreBike(authContext.accountId, request.params.bikeId);
      request.log.info(
        { route: 'bikes.restore', accountId: authContext.accountId, bikeId: request.params.bikeId },
        'Bike restored',
      );
      return reply.status(200).send(bikeSetup);
    },
  );

  app.post(
    '/v1/bikes/:bikeId/select',
    { preHandler: app.requireAuth },
    async (request: FastifyRequest<{ Params: BikeRouteParams }>, reply) => {
      const authContext = requireAuthContext(request);
      const bikeSetup = await dependencies.bikeService.selectActiveBike(authContext.accountId, request.params.bikeId);
      request.log.info(
        { route: 'bikes.selectActive', accountId: authContext.accountId, bikeId: request.params.bikeId },
        'Active bike selected',
      );
      return reply.status(200).send(bikeSetup);
    },
  );

  app.delete('/v1/bikes/:bikeId', { preHandler: app.requireAuth }, async (request: FastifyRequest<{ Params: BikeRouteParams }>, reply) => {
    const authContext = requireAuthContext(request);
    const bikeSetup = await dependencies.bikeService.deleteArchivedBike(authContext.accountId, request.params.bikeId);
    request.log.info(
      { route: 'bikes.deleteArchived', accountId: authContext.accountId, bikeId: request.params.bikeId },
      'Archived bike deleted',
    );
    return reply.status(200).send(bikeSetup);
  });
}