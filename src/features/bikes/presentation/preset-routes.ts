import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { requireAuthContext } from '../../../shared/http/auth-context.js';
import { validationFailed, validationFieldsFromIssues } from '../../../shared/http/errors.js';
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
      throw validationFailed('Invalid request query.', validationFieldsFromIssues(parsed.error.issues));
    }

    return reply.status(200).send(SERVER_PRESETS[parsed.data.type]);
  });
}