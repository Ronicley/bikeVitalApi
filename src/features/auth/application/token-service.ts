import { SignJWT, jwtVerify } from 'jose';
import type { Env } from '../../../config/env.js';
import { unauthorized } from '../../../shared/http/errors.js';
import type { AccessTokenClaims, AccountRole, AuthProvider } from '../domain/auth-types.js';

const ACCESS_TOKEN_TTL_SECONDS = 15 * 60;

interface IssueAccessTokenInput {
  accountId: string;
  sessionId: string;
  provider: AuthProvider;
  role: AccountRole;
  now?: Date;
}

export interface IssuedAccessToken {
  token: string;
  expiresAt: Date;
}

export interface TokenService {
  issueAccessToken: (input: IssueAccessTokenInput) => Promise<IssuedAccessToken>;
  verifyAccessToken: (token: string) => Promise<AccessTokenClaims>;
}

function isAuthProvider(value: unknown): value is AuthProvider {
  return value === 'google' || value === 'apple' || value === 'dev' || value === 'email';
}

function isAccountRole(value: unknown): value is AccountRole {
  return value === 'user' || value === 'admin';
}

function requiredString(value: unknown, field: string): string {
  if (typeof value !== 'string' || value.length === 0) {
    throw unauthorized(`Invalid access token: ${field} is missing.`);
  }

  return value;
}

export function createTokenService(env: Env): TokenService {
  const secret = new TextEncoder().encode(env.JWT_SECRET);

  return {
    async issueAccessToken(input) {
      const now = input.now ?? new Date();
      const issuedAtSeconds = Math.floor(now.getTime() / 1000);
      const expiresAt = new Date(now.getTime() + ACCESS_TOKEN_TTL_SECONDS * 1000);

      const token = await new SignJWT({ provider: input.provider, sid: input.sessionId, role: input.role })
        .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
        .setIssuer(env.JWT_ISSUER)
        .setAudience(env.JWT_AUDIENCE)
        .setSubject(input.accountId)
        .setJti(input.sessionId)
        .setIssuedAt(issuedAtSeconds)
        .setExpirationTime(issuedAtSeconds + ACCESS_TOKEN_TTL_SECONDS)
        .sign(secret);

      return {
        token,
        expiresAt,
      };
    },

    async verifyAccessToken(token) {
      let payload: Awaited<ReturnType<typeof jwtVerify>>['payload'];

      try {
        const verified = await jwtVerify(token, secret, {
          issuer: env.JWT_ISSUER,
          audience: env.JWT_AUDIENCE,
          algorithms: ['HS256'],
        });
        payload = verified.payload;
      } catch {
        throw unauthorized('Invalid or expired access token.');
      }

      const accountId = requiredString(payload.sub, 'sub');
      const sessionId = requiredString(payload.jti, 'jti');
      const issuedAtSeconds = Number(payload.iat);
      const expiresAtSeconds = Number(payload.exp);

      if (!Number.isFinite(issuedAtSeconds) || !Number.isFinite(expiresAtSeconds)) {
        throw unauthorized('Invalid access token timestamps.');
      }

      const provider = payload['provider'];
      const sid = payload['sid'];

      if (!isAuthProvider(provider)) {
        throw unauthorized('Invalid access token provider.');
      }

      const role = payload['role'];
      if (!isAccountRole(role)) {
        throw unauthorized('Invalid access token role.');
      }

      if (typeof sid !== 'string' || sid !== sessionId) {
        throw unauthorized('Invalid access token session claim.');
      }

      return {
        accountId,
        sessionId,
        provider,
        role,
        issuedAt: new Date(issuedAtSeconds * 1000).toISOString(),
        expiresAt: new Date(expiresAtSeconds * 1000).toISOString(),
      };
    },
  };
}

export { ACCESS_TOKEN_TTL_SECONDS };
