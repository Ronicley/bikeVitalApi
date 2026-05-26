import type { Db } from 'mongodb';
import { createAccountRepository } from '../infrastructure/account-repository.js';
import type { AccountProfile } from '../domain/account-types.js';

export interface ProfileService {
  getProfile: (accountId: string) => Promise<AccountProfile>;
  updateDisplayName: (accountId: string, name: string) => Promise<AccountProfile>;
}

interface ProfileServiceDependencies {
  db: Db;
}

export function createProfileService(dependencies: ProfileServiceDependencies): ProfileService {
  const accountRepository = createAccountRepository(dependencies.db);

  return {
    async getProfile(accountId) {
      const profile = await accountRepository.getProfile(accountId);
      if (!profile) {
        throw new Error('Profile not found');
      }

      return profile;
    },

    async updateDisplayName(accountId, name) {
      return accountRepository.upsertProfile(accountId, { name });
    },
  };
}