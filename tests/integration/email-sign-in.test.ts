import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../../src/app.js';
import { createMongoConnection } from '../../src/db/client.js';
import { ensureIndexes } from '../../src/db/indexes.js';

const MONGODB_URI = process.env['MONGODB_URI'] ?? 'mongodb://localhost:27018';
const MONGODB_DATABASE = process.env['MONGODB_DATABASE'] ?? `bikevital_integration_${randomUUID()}`;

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

describe('POST /v1/auth/email/*', () => {
  beforeAll(async () => {
    await mongo.connect();
    await ensureIndexes(mongo.db);
  });

  afterAll(async () => {
    await mongo.db.dropDatabase();
    await mongo.close();
  });

  it('signs up a new email identity and returns canonical session tokens', async () => {
    const app = buildApp({
      checkMongoReadiness: mongo.checkReadiness,
      db: mongo.db,
      env,
    });

    const response = await app.inject({
      method: 'POST',
      url: '/v1/auth/email/sign-up',
      payload: {
        email: 'new-user@example.com',
        password: 'password123',
      },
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

    expect(body.session.user.provider).toBe('email');
    expect(body.session.user.email).toBe('new-user@example.com');
    expect(body.accessToken.length).toBeGreaterThan(10);
    expect(body.refreshToken.length).toBeGreaterThan(10);
  });

  it('signs in with an existing email identity and preserves provider email in the session', async () => {
    const app = buildApp({
      checkMongoReadiness: mongo.checkReadiness,
      db: mongo.db,
      env,
    });

    await app.inject({
      method: 'POST',
      url: '/v1/auth/email/sign-up',
      payload: {
        email: 'existing-user@example.com',
        password: 'password123',
      },
    });

    const response = await app.inject({
      method: 'POST',
      url: '/v1/auth/email/sign-in',
      payload: {
        email: 'existing-user@example.com',
        password: 'password123',
      },
    });

    expect(response.statusCode).toBe(200);

    const body = response.json<{
      session: {
        user: {
          provider: string;
          email?: string;
        };
      };
    }>();

    expect(body.session.user.provider).toBe('email');
    expect(body.session.user.email).toBe('existing-user@example.com');
  });

  it('rejects invalid credentials with unauthorized response', async () => {
    const app = buildApp({
      checkMongoReadiness: mongo.checkReadiness,
      db: mongo.db,
      env,
    });

    await app.inject({
      method: 'POST',
      url: '/v1/auth/email/sign-up',
      payload: {
        email: 'wrong-password@example.com',
        password: 'password123',
      },
    });

    const response = await app.inject({
      method: 'POST',
      url: '/v1/auth/email/sign-in',
      payload: {
        email: 'wrong-password@example.com',
        password: 'badpass123',
      },
    });

    expect(response.statusCode).toBe(401);
    expect(response.json()).toEqual({
      error: {
        code: 'unauthorized',
        message: 'Invalid email or password.',
      },
    });
  });

  it('rejects duplicate email sign-up with conflict', async () => {
    const app = buildApp({
      checkMongoReadiness: mongo.checkReadiness,
      db: mongo.db,
      env,
    });

    await app.inject({
      method: 'POST',
      url: '/v1/auth/email/sign-up',
      payload: {
        email: 'duplicate@example.com',
        password: 'password123',
      },
    });

    const response = await app.inject({
      method: 'POST',
      url: '/v1/auth/email/sign-up',
      payload: {
        email: 'duplicate@example.com',
        password: 'password123',
      },
    });

    expect(response.statusCode).toBe(409);
    expect(response.json()).toEqual({
      error: {
        code: 'conflict',
        message: 'Email already registered.',
      },
    });
  });

  it('changes password for an authenticated email account and invalidates the previous password', async () => {
    const app = buildApp({
      checkMongoReadiness: mongo.checkReadiness,
      db: mongo.db,
      env,
    });

    const email = 'change-password@example.com';

    const signUpResponse = await app.inject({
      method: 'POST',
      url: '/v1/auth/email/sign-up',
      payload: {
        email,
        password: 'password123',
      },
    });
    const signUpBody = signUpResponse.json<{ accessToken: string }>();

    const changeResponse = await app.inject({
      method: 'POST',
      url: '/v1/auth/email/change-password',
      headers: {
        authorization: `Bearer ${signUpBody.accessToken}`,
      },
      payload: {
        currentPassword: 'password123',
        newPassword: 'newpassword123',
      },
    });

    expect(changeResponse.statusCode).toBe(204);

    const oldPasswordSignIn = await app.inject({
      method: 'POST',
      url: '/v1/auth/email/sign-in',
      payload: {
        email,
        password: 'password123',
      },
    });

    expect(oldPasswordSignIn.statusCode).toBe(401);
    expect(oldPasswordSignIn.json()).toEqual({
      error: {
        code: 'unauthorized',
        message: 'Invalid email or password.',
      },
    });

    const newPasswordSignIn = await app.inject({
      method: 'POST',
      url: '/v1/auth/email/sign-in',
      payload: {
        email,
        password: 'newpassword123',
      },
    });

    expect(newPasswordSignIn.statusCode).toBe(200);
  });

  it('rejects password change with invalid current password', async () => {
    const app = buildApp({
      checkMongoReadiness: mongo.checkReadiness,
      db: mongo.db,
      env,
    });

    const signUpResponse = await app.inject({
      method: 'POST',
      url: '/v1/auth/email/sign-up',
      payload: {
        email: 'invalid-current@example.com',
        password: 'password123',
      },
    });
    const signUpBody = signUpResponse.json<{ accessToken: string }>();

    const response = await app.inject({
      method: 'POST',
      url: '/v1/auth/email/change-password',
      headers: {
        authorization: `Bearer ${signUpBody.accessToken}`,
      },
      payload: {
        currentPassword: 'wrongpassword123',
        newPassword: 'newpassword123',
      },
    });

    expect(response.statusCode).toBe(401);
    expect(response.json()).toEqual({
      error: {
        code: 'unauthorized',
        message: 'Invalid current password.',
      },
    });
  });
});