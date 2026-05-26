import { describe, it, expect } from 'vitest';
import { buildApp } from '../../src/app.js';

describe('GET /health', () => {
  it('returns 200 with mongo ready when Mongo readiness resolves true', async () => {
    const app = buildApp({
      checkMongoReadiness: async () => true,
    });

    const response = await app.inject({
      method: 'GET',
      url: '/health',
    });

    expect(response.statusCode).toBe(200);
    const body = response.json<{ status: string; mongo: string }>();
    expect(body.status).toBe('ok');
    expect(body.mongo).toBe('ready');
  });

  it('returns 503 with mongo not-ready when Mongo readiness resolves false', async () => {
    const app = buildApp({
      checkMongoReadiness: async () => false,
    });

    const response = await app.inject({
      method: 'GET',
      url: '/health',
    });

    expect(response.statusCode).toBe(503);
    const body = response.json<{ status: string; mongo: string }>();
    expect(body.status).toBe('unhealthy');
    expect(body.mongo).toBe('not-ready');
  });

  it('returns 503 when Mongo readiness check throws', async () => {
    const app = buildApp({
      checkMongoReadiness: async () => {
        throw new Error('connection refused');
      },
    });

    const response = await app.inject({
      method: 'GET',
      url: '/health',
    });

    expect(response.statusCode).toBe(503);
    const body = response.json<{ status: string; mongo: string }>();
    expect(body.status).toBe('unhealthy');
    expect(body.mongo).toBe('not-ready');
  });
});
