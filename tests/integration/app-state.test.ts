import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../../src/app.js';
import { createMongoConnection } from '../../src/db/client.js';
import { getCollections } from '../../src/db/collections.js';
import { ensureIndexes } from '../../src/db/indexes.js';
import { createAuthService } from '../../src/features/auth/application/auth-service.js';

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

describe('GET /v1/me/app-state', () => {
  beforeAll(async () => {
    await mongo.connect();
    await ensureIndexes(mongo.db);
  });

  afterAll(async () => {
    await mongo.db.dropDatabase();
    await mongo.close();
  });

  it('rejects missing bearer token with unauthorized DTO', async () => {
    const app = buildApp({
      checkMongoReadiness: mongo.checkReadiness,
      db: mongo.db,
      env,
    });

    const response = await app.inject({
      method: 'GET',
      url: '/v1/me/app-state',
    });

    expect(response.statusCode).toBe(401);
    expect(response.json()).toEqual({
      error: {
        code: 'unauthorized',
        message: 'Unauthorized.',
      },
    });
  });

  it('returns profile, settings, bike setup, ride log and recovery defaults for a new account', async () => {
    const app = buildApp({
      checkMongoReadiness: mongo.checkReadiness,
      db: mongo.db,
      env,
    });

    const signInResponse = await app.inject({
      method: 'POST',
      url: '/v1/auth/dev/sign-in',
    });

    expect(signInResponse.statusCode).toBe(200);

    const { accessToken } = signInResponse.json<{ accessToken: string }>();
    const collections = getCollections(mongo.db);

    expect(await collections.profiles.countDocuments({ accountId: 'dev-account-local' })).toBe(1);
    expect(await collections.settings.countDocuments({ accountId: 'dev-account-local' })).toBe(1);
    expect(await collections.bikeSetups.countDocuments({ accountId: 'dev-account-local' })).toBe(1);
    expect(await collections.rideLogs.countDocuments({ accountId: 'dev-account-local' })).toBe(1);
    expect(await collections.recoverySummaries.countDocuments({ accountId: 'dev-account-local' })).toBe(0);

    const response = await app.inject({
      method: 'GET',
      url: '/v1/me/app-state',
      headers: {
        authorization: `Bearer ${accessToken}`,
      },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      profile: {
        accountId: 'dev-account-local',
        email: 'dev@bikevital.local',
        name: 'BikeVital Dev',
      },
      settings: {
        locale: 'pt',
        distanceUnit: 'km',
        themePreference: 'auto',
      },
      bikeSetup: {
        activeBikeId: null,
        bikes: [],
      },
      rideLog: {
        rides: [],
      },
      recovery: null,
    });
  });

  it('keeps singleton records idempotent across repeated Google sign-in and isolates account data', async () => {
    const authService = createAuthService({
      db: mongo.db,
      env,
      googleProvider: {
        verify: async () => ({
          provider: 'google',
          providerSubject: 'google-sub-06-08',
          email: 'google06@example.com',
          name: 'Google Rider',
        }),
      },
      appleProvider: {
        verify: async () => ({
          provider: 'apple',
          providerSubject: 'apple-sub-unused-06-08',
        }),
      },
    });

    const app = buildApp({
      checkMongoReadiness: mongo.checkReadiness,
      db: mongo.db,
      env,
      authService,
    });

    const firstGoogleSignIn = await app.inject({
      method: 'POST',
      url: '/v1/auth/oauth/google',
      payload: {
        providerToken: 'google-token-a',
      },
    });

    const secondGoogleSignIn = await app.inject({
      method: 'POST',
      url: '/v1/auth/oauth/google',
      payload: {
        providerToken: 'google-token-b',
      },
    });

    expect(firstGoogleSignIn.statusCode).toBe(200);
    expect(secondGoogleSignIn.statusCode).toBe(200);

    const firstBody = firstGoogleSignIn.json<{ session: { user: { id: string } } }>();
    const secondBody = secondGoogleSignIn.json<{ session: { user: { id: string } } }>();
    const googleAccountId = firstBody.session.user.id;

    expect(secondBody.session.user.id).toBe(googleAccountId);

    const collections = getCollections(mongo.db);
    expect(await collections.profiles.countDocuments({ accountId: googleAccountId })).toBe(1);
    expect(await collections.settings.countDocuments({ accountId: googleAccountId })).toBe(1);
    expect(await collections.bikeSetups.countDocuments({ accountId: googleAccountId })).toBe(1);
    expect(await collections.rideLogs.countDocuments({ accountId: googleAccountId })).toBe(1);

    const devSignIn = await app.inject({
      method: 'POST',
      url: '/v1/auth/dev/sign-in',
    });
    const devToken = devSignIn.json<{ accessToken: string }>().accessToken;

    const appStateFromDev = await app.inject({
      method: 'GET',
      url: '/v1/me/app-state',
      headers: {
        authorization: `Bearer ${devToken}`,
      },
    });

    expect(appStateFromDev.statusCode).toBe(200);
    expect(appStateFromDev.json<{ profile: { accountId: string } }>()).toMatchObject({
      profile: {
        accountId: 'dev-account-local',
      },
    });
  });
});
