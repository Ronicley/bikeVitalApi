import { describe, expect, it } from 'vitest';
import { createTokenService } from '../../../src/features/auth/application/token-service.js';
import { getRefreshTokenExpiresAt } from '../../../src/shared/crypto/refresh-tokens.js';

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

describe('token service', () => {
  it('issues access tokens with 15-minute lifetime and validates issuer/audience/algorithm', async () => {
    const service = createTokenService(env);
    const now = new Date();

    const issued = await service.issueAccessToken({
      accountId: 'account-123',
      sessionId: 'session-123',
      provider: 'dev',
      role: 'user',
      now,
    });

    expect(issued.expiresAt.getTime() - now.getTime()).toBe(15 * 60 * 1000);

    const claims = await service.verifyAccessToken(issued.token);
    expect(claims.accountId).toBe('account-123');
    expect(claims.sessionId).toBe('session-123');
    expect(claims.provider).toBe('dev');
    expect(claims.role).toBe('user');
  });

  it('rejects tokens signed with wrong audience', async () => {
    const expectedAudienceService = createTokenService(env);
    const wrongAudienceService = createTokenService({
      ...env,
      JWT_AUDIENCE: 'wrong-audience',
    });

    const issued = await wrongAudienceService.issueAccessToken({
      accountId: 'account-1',
      sessionId: 'session-1',
      provider: 'dev',
      role: 'user',
    });

    await expect(expectedAudienceService.verifyAccessToken(issued.token)).rejects.toThrow();
  });

  it('computes refresh-token expiration as 30 days', () => {
    const now = new Date('2026-05-26T12:00:00.000Z');
    const expiresAt = getRefreshTokenExpiresAt(now);
    expect(expiresAt.getTime() - now.getTime()).toBe(30 * 24 * 60 * 60 * 1000);
  });
});
