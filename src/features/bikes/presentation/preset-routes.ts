import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { requireAuthContext } from '../../../shared/http/auth-context.js';
import { validationFailed, validationFieldsFromIssues } from '../../../shared/http/errors.js';
import { logValidationWarning } from '../../../shared/http/controller-logging.js';
import type { BikeType } from '../domain/bike-types.js';

interface ComponentPreset {
  name: string;
}

const presetQuerySchema = z.object({
  type: z.enum(['mtb', 'road', 'gravel']),
});

const SERVER_PRESETS: Record<BikeType, ComponentPreset[]> = {
  mtb: [
    { name: 'Chain' },
    { name: 'Cassette' },
    { name: 'Brake Pads' },
    { name: 'Suspension Fork' },
    { name: 'Tires' },
  ],
  road: [
    { name: 'Chain' },
    { name: 'Cassette' },
    { name: 'Brake Pads' },
    { name: 'Tires' },
    { name: 'Bar Tape' },
  ],
  gravel: [
    { name: 'Chain' },
    { name: 'Cassette' },
    { name: 'Brake Pads' },
    { name: 'Tires' },
    { name: 'Tubeless Sealant' },
  ],
};

export function registerPresetRoutes(app: FastifyInstance): void {
  app.get('/v1/bike-component-presets', { preHandler: app.requireAuth }, async (request, reply) => {
    requireAuthContext(request);
    const parsed = presetQuerySchema.safeParse(request.query);
    if (!parsed.success) {
      logValidationWarning(request, 'bikeComponentPresets.list', parsed.error.issues);
      throw validationFailed('Invalid request query.', validationFieldsFromIssues(parsed.error.issues));
    }

    request.log.debug(
      { route: 'bikeComponentPresets.list', bikeType: parsed.data.type },
      'Fetching bike component presets',
    );
    return reply.status(200).send(SERVER_PRESETS[parsed.data.type]);
  });
}