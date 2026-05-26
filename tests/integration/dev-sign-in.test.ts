import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../../src/app.js';
import { createMongoConnection } from '../../src/db/client.js';
import { ensureIndexes } from '../../src/db/indexes.js';
import { getCollections } from '../../src/db/collections.js';

const MONGODB_URI = process.env['MONGODB_URI'] ?? 'mongodb://localhost:27017';
const MONGODB_DATABASE = process.env['MONGODB_DATABASE'] ?? `bikevital_integration_${Date.now()}`;

const mongo = createMongoConnection({
  MONGODB_URI,
  MONGODB_DATABASE,
});

const baseEnv = {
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

describe('POST /v1/auth/dev/sign-in', () => {
  beforeAll(async () => {
    await mongo.connect();
    await ensureIndexes(mongo.db);
  });

  afterAll(async () => {
    await mongo.db.dropDatabase();
    await mongo.close();
  });

  it('returns API session plus access and refresh tokens for fixed dev user', async () => {
    const app = buildApp({
      checkMongoReadiness: mongo.checkReadiness,
      db: mongo.db,
      env: baseEnv,
    });

    const response = await app.inject({
      method: 'POST',
      url: '/v1/auth/dev/sign-in',
    });

    expect(response.statusCode).toBe(200);
    expect(response.headers['cache-control']).toBe('no-store');

    const body = response.json<{
      session: {
        user: {
          id: string;
          provider: string;
          email?: string;
          name?: string;
        };
        signedInAt: string;
      };
      accessToken: string;
      refreshToken: string;
    }>();

    expect(body.accessToken.length).toBeGreaterThan(10);
    expect(body.refreshToken.length).toBeGreaterThan(10);
    expect(body.session.user.provider).toBe('dev');
    expect(body.session.user.id).toBe('dev-account-local');

    const collections = getCollections(mongo.db);
    const persisted = await collections.refreshSessions.findOne({
      accountId: body.session.user.id,
      revokedAt: null,
    });

    expect(persisted).toBeTruthy();
    expect(persisted?.refreshTokenHash).not.toBe(body.refreshToken);
    expect(persisted?.refreshTokenHash).toHaveLength(64);
  });

  it('rejects dev sign-in when NODE_ENV is production', async () => {
    const app = buildApp({
      checkMongoReadiness: mongo.checkReadiness,
      db: mongo.db,
      env: {
        ...baseEnv,
        NODE_ENV: 'production',
      },
    });

    const response = await app.inject({
      method: 'POST',
      url: '/v1/auth/dev/sign-in',
    });

    expect([403, 404]).toContain(response.statusCode);
  });
});
