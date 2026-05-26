import type { Db } from 'mongodb';
import { getCollections } from '../../../db/collections.js';
import {
  getRefreshTokenExpiresAt,
  hashRefreshToken,
  issueOpaqueRefreshToken,
} from '../../../shared/crypto/refresh-tokens.js';
import type { AuthProvider } from '../domain/auth-types.js';

export interface RefreshSessionRecord {
  sessionId: string;
  accountId: string;
  provider: AuthProvider;
  createdAt: Date;
  expiresAt: Date;
  revokedAt: Date | null;
  replacedBySessionId: string | null;
}

export interface CreateRefreshSessionInput {
  sessionId: string;
  accountId: string;
  provider: AuthProvider;
  refreshToken?: string;
  now?: Date;
}

export interface RotatedRefreshSession {
  previous: RefreshSessionRecord;
  next: RefreshSessionRecord;
  refreshToken: string;
}

export interface RefreshSessionRepository {
  create: (input: CreateRefreshSessionInput) => Promise<{ record: RefreshSessionRecord; refreshToken: string }>;
  findValidByRefreshToken: (refreshToken: string, now?: Date) => Promise<RefreshSessionRecord | null>;
  findBySessionId: (sessionId: string) => Promise<RefreshSessionRecord | null>;
  rotate: (refreshToken: string, nextSessionId: string, now?: Date) => Promise<RotatedRefreshSession | null>;
  revokeCurrentSession: (sessionId: string, accountId: string, now?: Date) => Promise<boolean>;
}

function toRecord(document: {
  sessionId: string;
  accountId: string;
  provider: string;
  createdAt: Date;
  expiresAt: Date;
  revokedAt: Date | null;
  replacedBySessionId: string | null;
}): RefreshSessionRecord {
  return {
    sessionId: document.sessionId,
    accountId: document.accountId,
    provider:
      document.provider === 'google' || document.provider === 'apple' || document.provider === 'email'
        ? document.provider
        : 'dev',
    createdAt: document.createdAt,
    expiresAt: document.expiresAt,
    revokedAt: document.revokedAt,
    replacedBySessionId: document.replacedBySessionId,
  };
}

export function createRefreshSessionRepository(db: Db): RefreshSessionRepository {
  const collections = getCollections(db);

  return {
    async create(input) {
      const now = input.now ?? new Date();
      const refreshToken = input.refreshToken ?? issueOpaqueRefreshToken();
      const refreshTokenHash = hashRefreshToken(refreshToken);

      const document = {
        sessionId: input.sessionId,
        accountId: input.accountId,
        provider: input.provider,
        refreshTokenHash,
        createdAt: now,
        expiresAt: getRefreshTokenExpiresAt(now),
        revokedAt: null,
        replacedBySessionId: null,
      };

      await collections.refreshSessions.insertOne(document);

      return {
        record: toRecord(document),
        refreshToken,
      };
    },

    async findValidByRefreshToken(refreshToken, now = new Date()) {
      const refreshTokenHash = hashRefreshToken(refreshToken);
      const record = await collections.refreshSessions.findOne({
        refreshTokenHash,
        revokedAt: null,
        expiresAt: { $gt: now },
      });

      if (!record) {
        return null;
      }

      return toRecord(record);
    },

    async findBySessionId(sessionId) {
      const record = await collections.refreshSessions.findOne({ sessionId });
      return record ? toRecord(record) : null;
    },

    async rotate(refreshToken, nextSessionId, now = new Date()) {
      const current = await this.findValidByRefreshToken(refreshToken, now);
      if (!current) {
        return null;
      }

      const currentHash = hashRefreshToken(refreshToken);
      const revokeResult = await collections.refreshSessions.updateOne(
        {
          sessionId: current.sessionId,
          refreshTokenHash: currentHash,
          revokedAt: null,
        },
        {
          $set: {
            revokedAt: now,
            replacedBySessionId: nextSessionId,
          },
        },
      );

      if (revokeResult.modifiedCount !== 1) {
        return null;
      }

      const next = await this.create({
        sessionId: nextSessionId,
        accountId: current.accountId,
        provider: current.provider,
        now,
      });

      return {
        previous: {
          ...current,
          revokedAt: now,
          replacedBySessionId: nextSessionId,
        },
        next: next.record,
        refreshToken: next.refreshToken,
      };
    },

    async revokeCurrentSession(sessionId, accountId, now = new Date()) {
      const result = await collections.refreshSessions.updateOne(
        {
          sessionId,
          accountId,
          revokedAt: null,
        },
        {
          $set: {
            revokedAt: now,
          },
        },
      );

      return result.modifiedCount === 1;
    },
  };
}
