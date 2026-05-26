import type { Db } from 'mongodb';
import { getCollections } from '../../../db/collections.js';
import type { AccountProfile, UpsertAccountProfileInput } from '../domain/account-types.js';

export type { UpsertAccountProfileInput } from '../domain/account-types.js';

export interface AccountRepository {
  upsertProfile: (accountId: string, input: UpsertAccountProfileInput) => Promise<AccountProfile>;
  getProfile: (accountId: string) => Promise<AccountProfile | null>;
}

function toAccountProfile(document: {
  accountId: string;
  email?: string;
  name?: string;
}): AccountProfile {
  return {
    accountId: document.accountId,
    email: document.email,
    name: document.name,
  };
}

export function createAccountRepository(db: Db): AccountRepository {
  const collections = getCollections(db);

  return {
    async upsertProfile(accountId, input) {
      const now = new Date();
      const setPayload: { updatedAt: Date; email?: string; name?: string } = {
        updatedAt: now,
      };

      if (typeof input.email !== 'undefined') {
        setPayload.email = input.email;
      }

      if (typeof input.name !== 'undefined') {
        setPayload.name = input.name;
      }

      await collections.profiles.updateOne(
        { accountId },
        {
          $setOnInsert: {
            accountId,
            createdAt: now,
          },
          $set: setPayload,
        },
        { upsert: true },
      );

      const profile = await collections.profiles.findOne({ accountId });
      if (!profile) {
        throw new Error('Failed to upsert profile');
      }

      return toAccountProfile(profile);
    },

    async getProfile(accountId) {
      const profile = await collections.profiles.findOne({ accountId });
      if (!profile) {
        return null;
      }

      return toAccountProfile(profile);
    },
  };
}
