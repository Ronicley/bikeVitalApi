import { randomUUID } from 'node:crypto';
import type { Db } from 'mongodb';
import bcrypt from 'bcryptjs';
import { seedFixedDevUser } from '../../../db/seed-dev-user.js';
import { createAccountRepository } from '../../account/infrastructure/account-repository.js';
import { createAppStateRepository } from '../../app-state/infrastructure/app-state-repository.js';
import { SETTINGS_DEFAULTS } from '../../settings/infrastructure/settings-repository.js';
import { createRefreshSessionRepository } from '../infrastructure/refresh-session-repository.js';
import type {
  AppleSignInInput,
  AuthSuccessResponse,
  ChangePasswordInput,
  EmailAuthInput,
  ProviderIdentity,
} from '../domain/auth-types.js';
import { getDevProviderIdentity } from '../infrastructure/providers/dev.js';
import { createGoogleProvider, type GoogleProvider } from '../infrastructure/providers/google.js';
import { createAppleProvider, type AppleProvider } from '../infrastructure/providers/apple.js';
import { createTokenService, type TokenService } from './token-service.js';
import type { Env } from '../../../config/env.js';
import { getCollections } from '../../../db/collections.js';
import { badRequest, conflict, forbidden, unauthorized } from '../../../shared/http/errors.js';

export interface AuthService {
  signInWithDevUser: () => Promise<AuthSuccessResponse>;
  signInWithGoogle: (providerToken: string) => Promise<AuthSuccessResponse>;
  signInWithApple: (input: AppleSignInInput) => Promise<AuthSuccessResponse>;
  signUpWithEmail: (input: EmailAuthInput) => Promise<AuthSuccessResponse>;
  signInWithEmail: (input: EmailAuthInput) => Promise<AuthSuccessResponse>;
  changePassword: (accountId: string, input: ChangePasswordInput) => Promise<void>;
  refreshSession: (refreshToken: string) => Promise<AuthSuccessResponse>;
  getCurrentSession: (accountId: string, sessionId: string) => Promise<AuthSuccessResponse['session']>;
  signOutCurrentSession: (accountId: string, sessionId: string) => Promise<void>;
}

interface AuthServiceDependencies {
  db: Db;
  env: Env;
  tokenService?: TokenService;
  googleProvider?: GoogleProvider;
  appleProvider?: AppleProvider;
}

function providerFromValue(value: string): ProviderIdentity['provider'] {
  if (value === 'google' || value === 'apple' || value === 'email') {
    return value;
  }

  return 'dev';
}

export function createAuthService(dependencies: AuthServiceDependencies): AuthService {
  const { db, env } = dependencies;
  const tokenService = dependencies.tokenService ?? createTokenService(env);
  const googleProvider = dependencies.googleProvider ?? createGoogleProvider(env);
  const appleProvider = dependencies.appleProvider ?? createAppleProvider(env);
  const accountRepository = createAccountRepository(db);
  const appStateRepository = createAppStateRepository(db);
  const refreshSessions = createRefreshSessionRepository(db);
  const collections = getCollections(db);
  const passwordHashRounds = 10;

  async function hashPassword(password: string): Promise<string> {
    return bcrypt.hash(password, passwordHashRounds);
  }

  async function verifyPassword(password: string, passwordHash: string): Promise<boolean> {
    return bcrypt.compare(password, passwordHash);
  }

  async function bootstrapAccountDefaults(accountId: string, identity: ProviderIdentity): Promise<void> {
    const now = new Date();
    await accountRepository.upsertProfile(accountId, {
      email: identity.email,
      name: identity.name,
    });

    await collections.settings.updateOne(
      { accountId },
      {
        $setOnInsert: {
          accountId,
          ...SETTINGS_DEFAULTS,
          createdAt: now,
          updatedAt: now,
        },
      },
      { upsert: true },
    );

    await appStateRepository.upsertEmptyBikeSetup(accountId);
    await appStateRepository.upsertEmptyRideLog(accountId);
  }

  async function ensureIdentity(identity: ProviderIdentity): Promise<{ accountId: string; provider: ProviderIdentity['provider'] }> {
    const now = new Date();
    const existing = await collections.authIdentities.findOne({
      provider: identity.provider,
      providerSubject: identity.providerSubject,
    });

    if (existing) {
      const accountId = existing.accountId;
      await bootstrapAccountDefaults(accountId, identity);
      return {
        accountId,
        provider: providerFromValue(existing.provider),
      };
    }

    const accountId = randomUUID();
    await collections.accounts.insertOne({
      accountId,
      createdAt: now,
      updatedAt: now,
    });

    await collections.authIdentities.insertOne({
      accountId,
      provider: identity.provider,
      providerSubject: identity.providerSubject,
      email: identity.email,
      name: identity.name,
      createdAt: now,
      updatedAt: now,
    });

    await bootstrapAccountDefaults(accountId, identity);

    return {
      accountId,
      provider: identity.provider,
    };
  }

  async function issueAuthResponse(input: {
    accountId: string;
    provider: ProviderIdentity['provider'];
    email?: string;
    name?: string;
    signedInAt?: Date;
    refreshToken?: string;
    sessionId?: string;
  }): Promise<AuthSuccessResponse> {
    const signedInAt = input.signedInAt ?? new Date();
    const sessionId = input.sessionId ?? randomUUID();
    const issuedAccess = await tokenService.issueAccessToken({
      accountId: input.accountId,
      sessionId,
      provider: input.provider,
      now: signedInAt,
    });

    let refreshToken = input.refreshToken;
    if (!refreshToken) {
      const createdSession = await refreshSessions.create({
        sessionId,
        accountId: input.accountId,
        provider: input.provider,
        now: signedInAt,
      });
      refreshToken = createdSession.refreshToken;
    }

    return {
      session: {
        user: {
          id: input.accountId,
          provider: input.provider,
          email: input.email,
          name: input.name,
        },
        signedInAt: signedInAt.toISOString(),
      },
      accessToken: issuedAccess.token,
      refreshToken,
    };
  }

  return {
    async signInWithDevUser() {
      await seedFixedDevUser(db);
      const devIdentity = getDevProviderIdentity();
      const profile = await accountRepository.getProfile('dev-account-local');
      const identity = await ensureIdentity(devIdentity);

      return issueAuthResponse({
        accountId: identity.accountId,
        provider: identity.provider,
        email: profile?.email,
        name: profile?.name,
      });
    },

    async signInWithGoogle(providerToken) {
      const identity = await googleProvider.verify(providerToken);
      const account = await ensureIdentity(identity);
      const profile = await accountRepository.getProfile(account.accountId);

      return issueAuthResponse({
        accountId: account.accountId,
        provider: account.provider,
        email: profile?.email,
        name: profile?.name,
      });
    },

    async signInWithApple(input) {
      const identity = await appleProvider.verify(input);
      const account = await ensureIdentity(identity);
      const profile = await accountRepository.getProfile(account.accountId);

      return issueAuthResponse({
        accountId: account.accountId,
        provider: account.provider,
        email: profile?.email,
        name: profile?.name,
      });
    },

    async signUpWithEmail(input) {
      const normalizedEmail = input.email.trim().toLowerCase();
      const existing = await collections.authIdentities.findOne({
        provider: 'email',
        email: normalizedEmail,
      });

      if (existing) {
        throw conflict('Email already registered.');
      }

      const accountId = randomUUID();
      const now = new Date();
      const passwordHash = await hashPassword(input.password);

      await collections.accounts.insertOne({
        accountId,
        createdAt: now,
        updatedAt: now,
      });

      await collections.authIdentities.insertOne({
        accountId,
        provider: 'email',
        providerSubject: normalizedEmail,
        email: normalizedEmail,
        name: input.name,
        passwordHash,
        createdAt: now,
        updatedAt: now,
      });

      await bootstrapAccountDefaults(accountId, {
        provider: 'email',
        providerSubject: normalizedEmail,
        email: normalizedEmail,
        name: input.name,
      });

      const profile = await accountRepository.getProfile(accountId);

      return issueAuthResponse({
        accountId,
        provider: 'email',
        email: profile?.email,
        name: profile?.name,
      });
    },

    async signInWithEmail(input) {
      const normalizedEmail = input.email.trim().toLowerCase();
      const identity = await collections.authIdentities.findOne({
        provider: 'email',
        email: normalizedEmail,
      });

      if (!identity || !identity.passwordHash) {
        throw unauthorized('Invalid email or password.');
      }

      const matches = await verifyPassword(input.password, identity.passwordHash);
      if (!matches) {
        throw unauthorized('Invalid email or password.');
      }

      const profile = await accountRepository.getProfile(identity.accountId);

      return issueAuthResponse({
        accountId: identity.accountId,
        provider: 'email',
        email: profile?.email,
        name: profile?.name,
      });
    },

    async changePassword(accountId, input) {
      const currentPassword = input.currentPassword.trim();
      const newPassword = input.newPassword.trim();

      if (newPassword.length < 8) {
        throw badRequest('New password must be at least 8 characters.');
      }

      if (currentPassword === newPassword) {
        throw badRequest('New password must be different from current password.');
      }

      const identity = await collections.authIdentities.findOne({
        accountId,
        provider: 'email',
      });

      if (!identity || !identity.passwordHash) {
        throw forbidden('Password change is only available for email accounts.');
      }

      const currentMatches = await verifyPassword(currentPassword, identity.passwordHash);
      if (!currentMatches) {
        throw unauthorized('Invalid current password.');
      }

      const passwordHash = await hashPassword(newPassword);
      await collections.authIdentities.updateOne(
        {
          accountId,
          provider: 'email',
        },
        {
          $set: {
            passwordHash,
            updatedAt: new Date(),
          },
        },
      );
    },

    async refreshSession(refreshToken) {
      const now = new Date();
      const nextSessionId = randomUUID();
      const rotated = await refreshSessions.rotate(refreshToken, nextSessionId, now);

      if (!rotated) {
        throw unauthorized('Invalid or expired refresh token.');
      }

      const profile = await accountRepository.getProfile(rotated.next.accountId);

      return issueAuthResponse({
        accountId: rotated.next.accountId,
        provider: rotated.next.provider,
        email: profile?.email,
        name: profile?.name,
        signedInAt: now,
        refreshToken: rotated.refreshToken,
        sessionId: rotated.next.sessionId,
      });
    },

    async getCurrentSession(accountId, sessionId) {
      const record = await refreshSessions.findBySessionId(sessionId);
      if (
        !record ||
        record.accountId !== accountId ||
        record.revokedAt !== null ||
        record.expiresAt.getTime() <= Date.now()
      ) {
        throw unauthorized('Session not found or expired.');
      }

      const profile = await accountRepository.getProfile(accountId);
      return {
        user: {
          id: accountId,
          provider: record.provider,
          email: profile?.email,
          name: profile?.name,
        },
        signedInAt: record.createdAt.toISOString(),
      };
    },

    async signOutCurrentSession(accountId, sessionId) {
      await refreshSessions.revokeCurrentSession(sessionId, accountId);
    },
  };
}
