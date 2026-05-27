import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../../src/app.js';
import { createMongoConnection } from '../../src/db/client.js';
import { ensureIndexes } from '../../src/db/indexes.js';

const MONGODB_URI = process.env['MONGODB_URI'] ?? 'mongodb://localhost:27018';
const MONGODB_DATABASE = process.env['MONGODB_DATABASE'] ?? `bikevital_integration_presets_${Date.now()}`;

const mongo = createMongoConnection({
  MONGODB_URI,
  MONGODB_DATABASE,
});

const env = {
  NODE_ENV: 'test' as const,
  PORT: 3000,
  MONGODB_URI,
  MONGODB_DATABASE,
  JWT_SECRET: 'this-is-a-test-secret-that-has-more-than-thirty-two-chars',
  JWT_ISSUER: 'bikevital-api',
  JWT_AUDIENCE: 'bikevital-mobile',
  GOOGLE_CLIENT_ID: 'test-google-client-id',
  APPLE_CLIENT_ID: 'test-apple-client-id',
  APPLE_TEAM_ID: 'test-apple-team-id',
  APPLE_KEY_ID: 'test-apple-key-id',
  APPLE_PRIVATE_KEY: 'test-apple-private-key',
};

async function signInDev(app: ReturnType<typeof buildApp>): Promise<string> {
  const signInResponse = await app.inject({
    method: 'POST',
    url: '/v1/auth/dev/sign-in',
  });

  expect(signInResponse.statusCode).toBe(200);
  return signInResponse.json<{ accessToken: string }>().accessToken;
}

describe('GET /v1/bike-component-presets', () => {
  beforeAll(async () => {
    await mongo.connect();
    await ensureIndexes(mongo.db);
  });

  afterAll(async () => {
    await mongo.db.dropDatabase();
    await mongo.close();
  });

  it.each(['mtb', 'road', 'gravel'] as const)('returns %s presets for authenticated users', async (type) => {
    const app = buildApp({ checkMongoReadiness: mongo.checkReadiness, db: mongo.db, env });
    const accessToken = await signInDev(app);

    const response = await app.inject({
      method: 'GET',
      url: `/v1/bike-component-presets?type=${type}`,
      headers: { authorization: `Bearer ${accessToken}` },
    });

    expect(response.statusCode).toBe(200);
    const body = response.json<{ name: string }[]>();
    expect(body.length).toBeGreaterThan(0);
    expect(body[0]).toEqual({ name: expect.any(String) });
  });

  it('rejects invalid and missing preset type query parameters', async () => {
    const app = buildApp({ checkMongoReadiness: mongo.checkReadiness, db: mongo.db, env });
    const accessToken = await signInDev(app);

    const invalidType = await app.inject({
      method: 'GET',
      url: '/v1/bike-component-presets?type=invalid',
      headers: { authorization: `Bearer ${accessToken}` },
    });
    expect(invalidType.statusCode).toBe(400);
    expect(invalidType.json<{ error: { code: string } }>().error.code).toBe('validation_failed');

    const missingType = await app.inject({
      method: 'GET',
      url: '/v1/bike-component-presets',
      headers: { authorization: `Bearer ${accessToken}` },
    });
    expect(missingType.statusCode).toBe(400);
    expect(missingType.json<{ error: { code: string } }>().error.code).toBe('validation_failed');
  });

  it('rejects missing bearer token', async () => {
    const app = buildApp({ checkMongoReadiness: mongo.checkReadiness, db: mongo.db, env });

    const response = await app.inject({
      method: 'GET',
      url: '/v1/bike-component-presets?type=mtb',
    });

    expect(response.statusCode).toBe(401);
    expect(response.json()).toEqual({ error: { code: 'unauthorized', message: 'Unauthorized.' } });
  });
});