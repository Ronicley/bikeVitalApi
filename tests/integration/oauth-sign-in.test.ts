import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../../src/app.js';
import { createMongoConnection } from '../../src/db/client.js';
import { ensureIndexes } from '../../src/db/indexes.js';
import { createAuthService } from '../../src/features/auth/application/auth-service.js';
import { unauthorized } from '../../src/shared/http/errors.js';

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

describe('POST /v1/auth/oauth/*', () => {
  beforeAll(async () => {
    await mongo.connect();
    await ensureIndexes(mongo.db);
  });

  afterAll(async () => {
    await mongo.db.dropDatabase();
    await mongo.close();
  });

  it('issues API tokens for valid Google identity and maps account by provider + providerSubject', async () => {
    const authService = createAuthService({
      db: mongo.db,
      env,
      googleProvider: {
        verify: async (providerToken) => {
          if (providerToken === 'google-token-1') {
            return {
              provider: 'google',
              providerSubject: 'google-sub-001',
              email: 'first-google@example.com',
              name: 'First Google',
            };
          }

          return {
            provider: 'google',
            providerSubject: 'google-sub-001',
            email: 'second-google@example.com',
            name: 'Second Google',
          };
        },
      },
      appleProvider: {
        verify: async () => {
          throw unauthorized('Invalid Apple provider token.');
        },
      },
    });

    const app = buildApp({
      checkMongoReadiness: mongo.checkReadiness,
      db: mongo.db,
      env,
      authService,
    });

    const firstResponse = await app.inject({
      method: 'POST',
      url: '/v1/auth/oauth/google',
      payload: {
        providerToken: 'google-token-1',
      },
    });

    expect(firstResponse.statusCode).toBe(200);
    expect(firstResponse.headers['cache-control']).toBe('no-store');

    const firstBody = firstResponse.json<{
      session: {
        user: {
          id: string;
          provider: string;
        };
      };
      accessToken: string;
      refreshToken: string;
      providerToken?: string;
      oauthToken?: string;
      googleAccessToken?: string;
      identityToken?: string;
    }>();

    expect(firstBody.session.user.provider).toBe('google');
    expect(firstBody.accessToken.length).toBeGreaterThan(10);
    expect(firstBody.refreshToken.length).toBeGreaterThan(10);
    expect(firstBody.providerToken).toBeUndefined();
    expect(firstBody.oauthToken).toBeUndefined();
    expect(firstBody.googleAccessToken).toBeUndefined();
    expect(firstBody.identityToken).toBeUndefined();

    const secondResponse = await app.inject({
      method: 'POST',
      url: '/v1/auth/oauth/google',
      payload: {
        providerToken: 'google-token-2',
      },
    });

    expect(secondResponse.statusCode).toBe(200);
    const secondBody = secondResponse.json<{
      session: {
        user: {
          id: string;
        };
      };
    }>();

    expect(secondBody.session.user.id).toBe(firstBody.session.user.id);
  });

  it('rejects invalid Google identity token with unauthorized response and no API tokens', async () => {
    const authService = createAuthService({
      db: mongo.db,
      env,
      googleProvider: {
        verify: async () => {
          throw unauthorized('Invalid Google provider token.');
        },
      },
      appleProvider: {
        verify: async () => ({
          provider: 'apple',
          providerSubject: 'unused',
        }),
      },
    });

    const app = buildApp({
      checkMongoReadiness: mongo.checkReadiness,
      db: mongo.db,
      env,
      authService,
    });

    const response = await app.inject({
      method: 'POST',
      url: '/v1/auth/oauth/google',
      payload: {
        providerToken: 'invalid-token',
      },
    });

    expect(response.statusCode).toBe(401);
    expect(response.json()).toEqual({
      error: {
        code: 'unauthorized',
        message: 'Invalid Google provider token.',
      },
    });
  });

  it('issues API tokens for valid Apple identity without leaking provider token material', async () => {
    const authService = createAuthService({
      db: mongo.db,
      env,
      googleProvider: {
        verify: async () => {
          throw unauthorized('Invalid Google provider token.');
        },
      },
      appleProvider: {
        verify: async () => ({
          provider: 'apple',
          providerSubject: 'apple-sub-001',
          email: 'apple@example.com',
        }),
      },
    });

    const app = buildApp({
      checkMongoReadiness: mongo.checkReadiness,
      db: mongo.db,
      env,
      authService,
    });

    const response = await app.inject({
      method: 'POST',
      url: '/v1/auth/oauth/apple',
      payload: {
        providerToken: 'apple-token-1',
      },
    });

    expect(response.statusCode).toBe(200);
    expect(response.headers['cache-control']).toBe('no-store');

    const body = response.json<{
      session: {
        user: {
          id: string;
          provider: string;
        };
      };
      accessToken: string;
      refreshToken: string;
      providerToken?: string;
      oauthToken?: string;
      appleRefreshToken?: string;
      identityToken?: string;
    }>();

    expect(body.session.user.provider).toBe('apple');
    expect(body.session.user.id).toBeTruthy();
    expect(body.accessToken.length).toBeGreaterThan(10);
    expect(body.refreshToken.length).toBeGreaterThan(10);
    expect(body.providerToken).toBeUndefined();
    expect(body.oauthToken).toBeUndefined();
    expect(body.appleRefreshToken).toBeUndefined();
    expect(body.identityToken).toBeUndefined();
  });
});