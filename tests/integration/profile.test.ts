import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../../src/app.js';
import { createMongoConnection } from '../../src/db/client.js';
import { ensureIndexes } from '../../src/db/indexes.js';
import { createAccountRepository } from '../../src/features/account/infrastructure/account-repository.js';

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

describe('GET/PATCH /v1/me/profile', () => {
  beforeAll(async () => {
    await mongo.connect();
    await ensureIndexes(mongo.db);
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
      url: '/v1/me/profile',
    });

    expect(response.statusCode).toBe(401);
    expect(response.json()).toEqual({
      error: {
        code: 'unauthorized',
        message: 'Unauthorized.',
      },
    });
  });

  it('returns only the authenticated account profile', async () => {
    const app = buildApp({
      checkMongoReadiness: mongo.checkReadiness,
      db: mongo.db,
      env,
    });

    const signInResponse = await app.inject({
      method: 'POST',
      url: '/v1/auth/dev/sign-in',
    });
    const authBody = signInResponse.json<{ accessToken: string }>();

    const otherAccountId = `other-account-${randomUUID()}`;
    const accountRepository = createAccountRepository(mongo.db);
    await accountRepository.upsertProfile(otherAccountId, {
      email: 'other@bikevital.local',
      name: 'Other Rider',
    });

    const response = await app.inject({
      method: 'GET',
      url: '/v1/me/profile',
      headers: {
        authorization: `Bearer ${authBody.accessToken}`,
      },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      accountId: 'dev-account-local',
      email: 'dev@bikevital.local',
      name: 'BikeVital Dev',
    });
  });

  it('rejects mass-assignment fields and allows name-only updates', async () => {
    const app = buildApp({
      checkMongoReadiness: mongo.checkReadiness,
      db: mongo.db,
      env,
    });

    const signInResponse = await app.inject({
      method: 'POST',
      url: '/v1/auth/dev/sign-in',
    });
    const authBody = signInResponse.json<{ accessToken: string }>();

    const invalidPatch = await app.inject({
      method: 'PATCH',
      url: '/v1/me/profile',
      headers: {
        authorization: `Bearer ${authBody.accessToken}`,
      },
      payload: {
        name: 'Updated Name',
        accountId: 'attacker-account',
        email: 'attacker@example.com',
        provider: 'google',
        providerSubject: 'google-subject',
        authIdentities: [{ provider: 'google', providerSubject: 'x' }],
      },
    });

    expect(invalidPatch.statusCode).toBe(400);
    expect(invalidPatch.json()).toEqual({
      error: {
        code: 'validation_failed',
        fields: {
          accountId: 'Unrecognized field.',
          authIdentities: 'Unrecognized field.',
          email: 'Unrecognized field.',
          provider: 'Unrecognized field.',
          providerSubject: 'Unrecognized field.',
        },
        message: 'Invalid request payload.',
      },
    });

    const blankNamePatch = await app.inject({
      method: 'PATCH',
      url: '/v1/me/profile',
      headers: {
        authorization: `Bearer ${authBody.accessToken}`,
      },
      payload: {
        name: '   ',
      },
    });

    expect(blankNamePatch.statusCode).toBe(400);
    expect(blankNamePatch.json()).toEqual({
      error: {
        code: 'validation_failed',
        fields: {
          name: expect.any(String),
        },
        message: 'Invalid request payload.',
      },
    });

    const validPatch = await app.inject({
      method: 'PATCH',
      url: '/v1/me/profile',
      headers: {
        authorization: `Bearer ${authBody.accessToken}`,
      },
      payload: {
        name: 'Updated Name',
      },
    });

    expect(validPatch.statusCode).toBe(200);
    expect(validPatch.json()).toEqual({
      accountId: 'dev-account-local',
      email: 'dev@bikevital.local',
      name: 'Updated Name',
    });
  });
});
