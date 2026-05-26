import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../../src/app.js';
import { createMongoConnection } from '../../src/db/client.js';
import { ensureIndexes } from '../../src/db/indexes.js';

const MONGODB_URI = process.env['MONGODB_URI'] ?? 'mongodb://localhost:27017';
const MONGODB_DATABASE = process.env['MONGODB_DATABASE'] ?? `bikevital_integration_${Date.now()}`;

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

describe('POST /v1/auth/sign-out', () => {
  beforeAll(async () => {
    await mongo.connect();
    await ensureIndexes(mongo.db);
  });

  afterAll(async () => {
    await mongo.db.dropDatabase();
    await mongo.close();
  });

  it('revokes only current session and leaves another active session valid', async () => {
    const app = buildApp({
      checkMongoReadiness: mongo.checkReadiness,
      db: mongo.db,
      env,
    });

    const signInA = await app.inject({ method: 'POST', url: '/v1/auth/dev/sign-in' });
    const signInB = await app.inject({ method: 'POST', url: '/v1/auth/dev/sign-in' });

    const sessionA = signInA.json<{ accessToken: string; refreshToken: string }>();
    const sessionB = signInB.json<{ accessToken: string; refreshToken: string }>();

    const signOut = await app.inject({
      method: 'POST',
      url: '/v1/auth/sign-out',
      headers: {
        authorization: `Bearer ${sessionA.accessToken}`,
      },
    });
    expect(signOut.statusCode).toBe(204);

    const refreshRevoked = await app.inject({
      method: 'POST',
      url: '/v1/auth/refresh',
      payload: {
        refreshToken: sessionA.refreshToken,
      },
    });
    expect(refreshRevoked.statusCode).toBe(401);

    const refreshActive = await app.inject({
      method: 'POST',
      url: '/v1/auth/refresh',
      payload: {
        refreshToken: sessionB.refreshToken,
      },
    });
    expect(refreshActive.statusCode).toBe(200);
  });
});
