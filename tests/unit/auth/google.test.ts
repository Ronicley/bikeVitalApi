import { describe, expect, it } from 'vitest';
import { createGoogleProvider } from '../../../src/features/auth/infrastructure/providers/google.js';

const env = {
  NODE_ENV: 'test' as const,
  PORT: 3000,
  MONGODB_URI: 'mongodb://localhost:27018',
  MONGODB_DATABASE: 'bikevital_test',
  JWT_SECRET: 'this-is-a-test-secret-that-has-more-than-thirty-two-chars',
  JWT_ISSUER: 'bikevital-api',
  JWT_AUDIENCE: 'bikevital-mobile',
  GOOGLE_CLIENT_ID: 'test-google-client-id',
  APPLE_CLIENT_ID: 'test-apple-client-id',
  APPLE_TEAM_ID: 'test-apple-team-id',
  APPLE_KEY_ID: 'test-apple-key-id',
  APPLE_PRIVATE_KEY: 'test-apple-private-key',
};

describe('google provider', () => {
  it('accepts a valid Google identity token payload and normalizes provider identity', async () => {
    const provider = createGoogleProvider(env, {
      verifyIdToken: async () => ({
        sub: 'google-sub-123',
        email: 'google.user@example.com',
        name: 'Google User',
        iss: 'https://accounts.google.com',
        exp: Math.floor(Date.now() / 1000) + 300,
      }),
    });

    await expect(provider.verify('valid-google-token')).resolves.toEqual({
      provider: 'google',
      providerSubject: 'google-sub-123',
      email: 'google.user@example.com',
      name: 'Google User',
    });
  });

  it('rejects wrong-audience or forged tokens when verifier fails', async () => {
    const provider = createGoogleProvider(env, {
      verifyIdToken: async () => {
        throw new Error('Wrong audience');
      },
    });

    await expect(provider.verify('wrong-audience-token')).rejects.toMatchObject({
      statusCode: 401,
      code: 'unauthorized',
    });
  });

  it('rejects tokens with unexpected issuer', async () => {
    const provider = createGoogleProvider(env, {
      verifyIdToken: async () => ({
        sub: 'google-sub-123',
        iss: 'https://example.com',
        exp: Math.floor(Date.now() / 1000) + 300,
      }),
    });

    await expect(provider.verify('wrong-issuer-token')).rejects.toMatchObject({
      statusCode: 401,
      code: 'unauthorized',
    });
  });

  it('rejects expired tokens', async () => {
    const provider = createGoogleProvider(env, {
      verifyIdToken: async () => ({
        sub: 'google-sub-123',
        iss: 'https://accounts.google.com',
        exp: Math.floor(Date.now() / 1000) - 60,
      }),
    });

    await expect(provider.verify('expired-token')).rejects.toMatchObject({
      statusCode: 401,
      code: 'unauthorized',
    });
  });
});