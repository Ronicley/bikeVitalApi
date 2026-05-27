import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../../src/app.js';
import { createMongoConnection } from '../../src/db/client.js';
import { ensureIndexes } from '../../src/db/indexes.js';
import { createTokenService } from '../../src/features/auth/application/token-service.js';

const MONGODB_URI = process.env['MONGODB_URI'] ?? 'mongodb://localhost:27018';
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

describe('GET /v1/auth/session', () => {
  beforeAll(async () => {
    await mongo.connect();
    await ensureIndexes(mongo.db);
  });

  afterAll(async () => {
    await mongo.db.dropDatabase();
    await mongo.close();
  });

  it('rejects missing bearer token with standard unauthorized DTO', async () => {
    const app = buildApp({
      checkMongoReadiness: mongo.checkReadiness,
      db: mongo.db,
      env,
    });

    const response = await app.inject({
      method: 'GET',
      url: '/v1/auth/session',
    });

    expect(response.statusCode).toBe(401);
    expect(response.json()).toEqual({
      error: {
        code: 'unauthorized',
        message: 'Unauthorized.',
      },
    });
  });

  it('returns current session metadata without refresh/provider token internals', async () => {
    const app = buildApp({
      checkMongoReadiness: mongo.checkReadiness,
      db: mongo.db,
      env,
    });

    const signIn = await app.inject({
      method: 'POST',
      url: '/v1/auth/dev/sign-in',
    });
    const signedInBody = signIn.json<{
      accessToken: string;
      refreshToken: string;
    }>();

    const response = await app.inject({
      method: 'GET',
      url: '/v1/auth/session',
      headers: {
        authorization: `Bearer ${signedInBody.accessToken}`,
      },
    });

    expect(response.statusCode).toBe(200);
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
      refreshToken?: string;
      providerToken?: string;
      refreshTokenHash?: string;
    }>();

    expect(body.session.user.id).toBeTruthy();
    expect(body.session.user.provider).toBe('dev');
    expect(body.refreshToken).toBeUndefined();
    expect(body.providerToken).toBeUndefined();
    expect(body.refreshTokenHash).toBeUndefined();
  });

  it('rejects token issued with wrong audience', async () => {
    const app = buildApp({
      checkMongoReadiness: mongo.checkReadiness,
      db: mongo.db,
      env,
    });
    const wrongAudienceTokenService = createTokenService({
      ...env,
      JWT_AUDIENCE: 'wrong-audience',
    });

    const wrongToken = await wrongAudienceTokenService.issueAccessToken({
      accountId: 'dev-account-local',
      sessionId: 'session-wrong-audience',
      provider: 'dev',
      role: 'user',
    });

    const response = await app.inject({
      method: 'GET',
      url: '/v1/auth/session',
      headers: {
        authorization: `Bearer ${wrongToken.token}`,
      },
    });

    expect(response.statusCode).toBe(401);
  });
});
