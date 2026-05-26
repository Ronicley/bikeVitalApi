import { OAuth2Client } from 'google-auth-library';
import type { Env } from '../../../../config/env.js';
import type { ProviderIdentity } from '../../domain/auth-types.js';
import { unauthorized } from '../../../../shared/http/errors.js';

interface GoogleClaims {
  sub?: string;
  email?: string;
  name?: string;
  iss?: string;
  exp?: number;
}

export interface GoogleProvider {
  verify: (providerToken: string) => Promise<ProviderIdentity>;
}

interface GoogleProviderDependencies {
  verifyIdToken?: (providerToken: string, audience: string) => Promise<GoogleClaims | null>;
}

function isAllowedIssuer(issuer: string | undefined): boolean {
  return issuer === 'accounts.google.com' || issuer === 'https://accounts.google.com';
}

function toIdentity(claims: GoogleClaims): ProviderIdentity {
  if (!claims.sub || !isAllowedIssuer(claims.iss)) {
    throw unauthorized('Invalid Google provider token.');
  }

  if (typeof claims.exp === 'number' && claims.exp * 1000 <= Date.now()) {
    throw unauthorized('Invalid Google provider token.');
  }

  return {
    provider: 'google',
    providerSubject: claims.sub,
    email: claims.email,
    name: claims.name,
  };
}

export function createGoogleProvider(
  env: Env,
  dependencies?: GoogleProviderDependencies,
): GoogleProvider {
  const audience = env.GOOGLE_CLIENT_ID;
  if (!audience) {
    throw new Error('GOOGLE_CLIENT_ID is required for Google OAuth provider validation.');
  }

  const client = new OAuth2Client(audience);

  const verifyIdToken = dependencies?.verifyIdToken ?? (async (providerToken, verifyAudience) => {
    const ticket = await client.verifyIdToken({
      idToken: providerToken,
      audience: verifyAudience,
    });
    return ticket.getPayload() as GoogleClaims;
  });

  return {
    async verify(providerToken: string): Promise<ProviderIdentity> {
      try {
        const claims = await verifyIdToken(providerToken, audience);
        if (!claims) {
          throw unauthorized('Invalid Google provider token.');
        }
        return toIdentity(claims);
      } catch {
        throw unauthorized('Invalid Google provider token.');
      }
    },
  };
}