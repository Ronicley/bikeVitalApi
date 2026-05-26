import { createRemoteJWKSet, importPKCS8, jwtVerify, SignJWT } from 'jose';
import type { JWTPayload } from 'jose';
import type { Env } from '../../../../config/env.js';
import type { AppleSignInInput, ProviderIdentity } from '../../domain/auth-types.js';
import { unauthorized } from '../../../../shared/http/errors.js';

interface AppleIdentityClaims extends JWTPayload {
  sub?: string;
  email?: string;
}

interface AppleTokenExchangeResponse {
  id_token?: string;
}

export interface AppleProvider {
  verify: (input: AppleSignInInput) => Promise<ProviderIdentity>;
}

interface AppleProviderDependencies {
  verifyIdentityToken?: (providerToken: string, audience: string) => Promise<AppleIdentityClaims>;
  exchangeAuthorizationCode?: (authorizationCode: string) => Promise<string>;
}

function normalizeApplePrivateKey(value: string): string {
  return value.replace(/\\n/g, '\n');
}

function toIdentity(payload: AppleIdentityClaims): ProviderIdentity {
  if (!payload.sub) {
    throw unauthorized('Invalid Apple provider token.');
  }

  return {
    provider: 'apple',
    providerSubject: payload.sub,
    email: typeof payload.email === 'string' ? payload.email : undefined,
  };
}

export function createAppleProvider(env: Env, dependencies?: AppleProviderDependencies): AppleProvider {
  const audience = env.APPLE_CLIENT_ID;

  if (!audience) {
    throw new Error('APPLE_CLIENT_ID is required for Apple OAuth provider validation.');
  }

  const jwks = createRemoteJWKSet(new URL('https://appleid.apple.com/auth/keys'));

  const verifyIdentityToken = dependencies?.verifyIdentityToken ?? (async (providerToken, verifyAudience) => {
    const verified = await jwtVerify(providerToken, jwks, {
      issuer: 'https://appleid.apple.com',
      audience: verifyAudience,
    });

    return verified.payload as AppleIdentityClaims;
  });

  const exchangeAuthorizationCode = dependencies?.exchangeAuthorizationCode ?? (async (authorizationCode) => {
    const now = Math.floor(Date.now() / 1000);
    const privateKey = await importPKCS8(normalizeApplePrivateKey(env.APPLE_PRIVATE_KEY ?? ''), 'ES256');
    const clientSecret = await new SignJWT({})
      .setProtectedHeader({ alg: 'ES256', kid: env.APPLE_KEY_ID ?? '' })
      .setIssuer(env.APPLE_TEAM_ID ?? '')
      .setSubject(audience)
      .setAudience('https://appleid.apple.com')
      .setIssuedAt(now)
      .setExpirationTime(now + 300)
      .sign(privateKey);

    const body = new URLSearchParams({
      grant_type: 'authorization_code',
      code: authorizationCode,
      client_id: audience,
      client_secret: clientSecret,
    });

    const response = await fetch('https://appleid.apple.com/auth/token', {
      method: 'POST',
      headers: {
        'content-type': 'application/x-www-form-urlencoded',
      },
      body: body.toString(),
    });

    if (!response.ok) {
      throw unauthorized('Invalid Apple provider token.');
    }

    const payload = (await response.json()) as AppleTokenExchangeResponse;
    if (!payload.id_token) {
      throw unauthorized('Invalid Apple provider token.');
    }

    return payload.id_token;
  });

  return {
    async verify(input: AppleSignInInput): Promise<ProviderIdentity> {
      const providerToken = input.providerToken ??
        (input.authorizationCode ? await exchangeAuthorizationCode(input.authorizationCode) : undefined);

      if (!providerToken) {
        throw unauthorized('Invalid Apple provider token.');
      }

      try {
        const claims = await verifyIdentityToken(providerToken, audience);
        return toIdentity(claims);
      } catch {
        throw unauthorized('Invalid Apple provider token.');
      }
    },
  };
}