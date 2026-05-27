import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../../src/app.js';
import { createMongoConnection } from '../../src/db/client.js';
import { getCollections } from '../../src/db/collections.js';
import { ensureIndexes } from '../../src/db/indexes.js';
import { createSettingsRepository } from '../../src/features/settings/infrastructure/settings-repository.js';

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

async function signInDev(app: ReturnType<typeof buildApp>): Promise<string> {
  const signInResponse = await app.inject({
    method: 'POST',
    url: '/v1/auth/dev/sign-in',
  });

  expect(signInResponse.statusCode).toBe(200);
  return signInResponse.json<{ accessToken: string }>().accessToken;
}

describe('GET/PATCH /v1/me/settings', () => {
  beforeAll(async () => {
    await mongo.connect();
    await ensureIndexes(mongo.db);
  });

  beforeEach(async () => {
    await getCollections(mongo.db).settings.deleteMany({});
  });

  afterAll(async () => {
    await mongo.db.dropDatabase();
    await mongo.close();
  });

  it('rejects missing bearer token', async () => {
    const app = buildApp({
      checkMongoReadiness: mongo.checkReadiness,
      db: mongo.db,
      env,
    });

    const response = await app.inject({
      method: 'GET',
      url: '/v1/me/settings',
    });

    expect(response.statusCode).toBe(401);
    expect(response.json()).toEqual({
      error: {
        code: 'unauthorized',
        message: 'Unauthorized.',
      },
    });
  });

  it('returns default settings for the authenticated account', async () => {
    const app = buildApp({
      checkMongoReadiness: mongo.checkReadiness,
      db: mongo.db,
      env,
    });
    const accessToken = await signInDev(app);

    const response = await app.inject({
      method: 'GET',
      url: '/v1/me/settings',
      headers: {
        authorization: `Bearer ${accessToken}`,
      },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      accountId: 'dev-account-local',
      locale: 'pt',
      distanceUnit: 'km',
      themePreference: 'auto',
    });
  });

  it('merges partial patches and returns canonical settings payloads', async () => {
    const app = buildApp({
      checkMongoReadiness: mongo.checkReadiness,
      db: mongo.db,
      env,
    });
    const accessToken = await signInDev(app);

    const localePatch = await app.inject({
      method: 'PATCH',
      url: '/v1/me/settings',
      headers: {
        authorization: `Bearer ${accessToken}`,
      },
      payload: {
        locale: 'es',
      },
    });

    expect(localePatch.statusCode).toBe(200);
    expect(localePatch.json()).toEqual({
      accountId: 'dev-account-local',
      locale: 'es',
      distanceUnit: 'km',
      themePreference: 'auto',
    });

    const unitAndThemePatch = await app.inject({
      method: 'PATCH',
      url: '/v1/me/settings',
      headers: {
        authorization: `Bearer ${accessToken}`,
      },
      payload: {
        distanceUnit: 'mi',
        themePreference: 'dark',
      },
    });

    expect(unitAndThemePatch.statusCode).toBe(200);
    expect(unitAndThemePatch.json()).toEqual({
      accountId: 'dev-account-local',
      locale: 'es',
      distanceUnit: 'mi',
      themePreference: 'dark',
    });
  });

  it('returns field-level validation errors for invalid settings payloads', async () => {
    const app = buildApp({
      checkMongoReadiness: mongo.checkReadiness,
      db: mongo.db,
      env,
    });
    const accessToken = await signInDev(app);

    const response = await app.inject({
      method: 'PATCH',
      url: '/v1/me/settings',
      headers: {
        authorization: `Bearer ${accessToken}`,
      },
      payload: {
        accountId: 'attacker-account',
        locale: 'fr',
        distanceUnit: 'yards',
        themePreference: 'neon',
      },
    });

    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({
      error: {
        code: 'validation_failed',
        fields: {
          accountId: 'Unrecognized field.',
          locale: expect.any(String),
          distanceUnit: expect.any(String),
          themePreference: expect.any(String),
        },
        message: 'Invalid request payload.',
      },
    });
  });

  it('keeps settings account-scoped to the authenticated user', async () => {
    const settingsRepository = createSettingsRepository(mongo.db);
    await settingsRepository.upsertSettings('other-account', {
      locale: 'en',
      distanceUnit: 'mi',
      themePreference: 'light',
    });

    const app = buildApp({
      checkMongoReadiness: mongo.checkReadiness,
      db: mongo.db,
      env,
    });
    const accessToken = await signInDev(app);

    const response = await app.inject({
      method: 'GET',
      url: '/v1/me/settings',
      headers: {
        authorization: `Bearer ${accessToken}`,
      },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      accountId: 'dev-account-local',
      locale: 'pt',
      distanceUnit: 'km',
      themePreference: 'auto',
    });
  });
});