import { createHash, randomBytes, randomUUID } from 'node:crypto';
import type { Db } from 'mongodb';
import bcrypt from 'bcryptjs';
import { getCollections } from '../../../db/collections.js';
import { badRequest } from '../../../shared/http/errors.js';

const RESET_TOKEN_TTL_MS = 30 * 60 * 1000;
const RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;
const RATE_LIMIT_MAX_ATTEMPTS = 5;

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export interface PasswordResetService {
  requestPasswordReset: (email: string) => Promise<{ accepted: true; resetToken?: string }>;
  resetPassword: (input: { email: string; token: string; newPassword: string }) => Promise<void>;
}

interface PasswordResetServiceDependencies {
  db: Db;
  nodeEnv: 'development' | 'test' | 'production';
}

export function createPasswordResetService(
  dependencies: PasswordResetServiceDependencies,
): PasswordResetService {
  const collections = getCollections(dependencies.db);

  return {
    async requestPasswordReset(email) {
      const normalizedEmail = normalizeEmail(email);
      const now = new Date();
      const rateKey = `forgot:${normalizedEmail}`;
      const windowExpiresAt = new Date(now.getTime() + RATE_LIMIT_WINDOW_MS);

      const limit = await collections.passwordResetRateLimits.findOneAndUpdate(
        {
          key: rateKey,
          $or: [{ expiresAt: { $gt: now } }, { expiresAt: { $exists: false } }],
        },
        {
          $setOnInsert: {
            key: rateKey,
            windowStartedAt: now,
            expiresAt: windowExpiresAt,
          },
          $inc: {
            attempts: 1,
          },
        },
        {
          returnDocument: 'after',
          upsert: true,
        },
      );

      const attempts = limit?.attempts ?? 1;
      if (attempts > RATE_LIMIT_MAX_ATTEMPTS) {
        return { accepted: true as const };
      }

      const identity = await collections.authIdentities.findOne({
        provider: 'email',
        email: normalizedEmail,
      });

      if (!identity) {
        return { accepted: true as const };
      }

      const resetToken = randomBytes(32).toString('base64url');
      const tokenHash = hashToken(resetToken);

      await collections.passwordResetTokens.insertOne({
        resetTokenId: randomUUID(),
        accountId: identity.accountId,
        email: normalizedEmail,
        tokenHash,
        expiresAt: new Date(now.getTime() + RESET_TOKEN_TTL_MS),
        consumedAt: null,
        createdAt: now,
      });

      if (dependencies.nodeEnv === 'development' || dependencies.nodeEnv === 'test') {
        return {
          accepted: true,
          resetToken,
        };
      }

      return { accepted: true };
    },

    async resetPassword(input) {
      const normalizedEmail = normalizeEmail(input.email);
      const newPassword = input.newPassword.trim();

      if (newPassword.length < 8) {
        throw badRequest('New password must be at least 8 characters.');
      }

      const tokenHash = hashToken(input.token.trim());
      const now = new Date();

      const tokenRecord = await collections.passwordResetTokens.findOne({
        tokenHash,
        email: normalizedEmail,
        consumedAt: null,
        expiresAt: { $gt: now },
      });

      if (!tokenRecord) {
        throw badRequest('Invalid or expired reset token.');
      }

      const passwordHash = await bcrypt.hash(newPassword, 10);
      await collections.authIdentities.updateOne(
        {
          accountId: tokenRecord.accountId,
          provider: 'email',
        },
        {
          $set: {
            passwordHash,
            updatedAt: now,
          },
        },
      );

      await collections.passwordResetTokens.updateOne(
        { tokenHash },
        {
          $set: {
            consumedAt: now,
          },
        },
      );
    },
  };
}
