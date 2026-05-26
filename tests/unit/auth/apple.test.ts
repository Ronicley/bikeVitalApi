import { describe, expect, it } from 'vitest';
import { createAppleProvider } from '../../../src/features/auth/infrastructure/providers/apple.js';
import { validateEnv } from '../../../src/config/env.js';

const env = {
  NODE_ENV: 'test' as const,
  PORT: 3000,
  MONGODB_URI: 'mongodb://localhost:27017',
  MONGODB_DATABASE: 'bikevital_test',
  JWT_SECRET: 'this-is-a-test-secret-that-has-more-than-thirty-two-chars',
  JWT_ISSUER: 'bikevital-api',
  JWT_AUDIENCE: 'bikevital-mobile',
  GOOGLE_CLIENT_ID: 'test-google-client-id',
  APPLE_CLIENT_ID: 'test-apple-client-id',
  APPLE_TEAM_ID: 'test-apple-team-id',
  APPLE_KEY_ID: 'test-apple-key-id',
  APPLE_PRIVATE_KEY: '-----BEGIN PRIVATE KEY-----\nABC\n-----END PRIVATE KEY-----',
};

describe('apple provider', () => {
  it('accepts a valid Apple identity token payload and normalizes provider identity', async () => {
    const provider = createAppleProvider(env, {
      verifyIdentityToken: async () => ({
        sub: 'apple-sub-123',
        email: 'apple.user@example.com',
      }),
    });

    await expect(provider.verify({ providerToken: 'valid-apple-token' })).resolves.toEqual({
      provider: 'apple',
      providerSubject: 'apple-sub-123',
      email: 'apple.user@example.com',
    });
  });

  it('rejects wrong-audience or forged Apple tokens', async () => {
    const provider = createAppleProvider(env, {
      verifyIdentityToken: async () => {
        throw new Error('Wrong audience');
      },
    });

    await expect(provider.verify({ providerToken: 'wrong-audience-token' })).rejects.toMatchObject({
      statusCode: 401,
      code: 'unauthorized',
    });
  });

  it('supports authorization code flow by exchanging code for id_token', async () => {
    const provider = createAppleProvider(env, {
      exchangeAuthorizationCode: async (authorizationCode) => {
        expect(authorizationCode).toBe('apple-code-123');
        return 'id-token-from-code';
      },
      verifyIdentityToken: async (providerToken) => {
        expect(providerToken).toBe('id-token-from-code');
        return {
          sub: 'apple-sub-from-code',
          email: 'from.code@example.com',
        };
      },
    });

    await expect(provider.verify({ authorizationCode: 'apple-code-123' })).resolves.toEqual({
      provider: 'apple',
      providerSubject: 'apple-sub-from-code',
      email: 'from.code@example.com',
    });
  });

  it('fails non-local env validation when OAuth credentials are blank', () => {
    expect(() =>
      validateEnv({
        ...process.env,
        NODE_ENV: 'production',
        PORT: '3000',
        MONGODB_URI: 'mongodb://localhost:27017',
        MONGODB_DATABASE: 'bikevital_prod',
        JWT_SECRET: 'this-is-a-production-secret-that-is-long-enough',
        JWT_ISSUER: 'bikevital-api',
        JWT_AUDIENCE: 'bikevital-mobile',
        GOOGLE_CLIENT_ID: '',
        APPLE_CLIENT_ID: '',
        APPLE_TEAM_ID: '',
        APPLE_KEY_ID: '',
        APPLE_PRIVATE_KEY: '',
      }),
    ).toThrow(/Missing required OAuth credentials/);
  });
});