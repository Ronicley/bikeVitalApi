import type { Db } from 'mongodb';
import { createAccountRepository } from '../features/account/infrastructure/account-repository.js';
import { createSettingsRepository } from '../features/settings/infrastructure/settings-repository.js';
import { createAppStateRepository } from '../features/app-state/infrastructure/app-state-repository.js';
import { getCollections } from './collections.js';

export const DEV_ACCOUNT_ID = 'dev-account-local';
export const DEV_PROVIDER = 'dev';
export const DEV_PROVIDER_SUBJECT = 'bikevital-dev-user';
export const DEV_PROFILE_EMAIL = 'dev@bikevital.local';
export const DEV_PROFILE_NAME = 'BikeVital Dev';

export interface SeedDevUserResult {
  accountId: string;
  provider: string;
  providerSubject: string;
}

export async function seedFixedDevUser(db: Db): Promise<SeedDevUserResult> {
  const now = new Date();
  const collections = getCollections(db);
  const accountRepository = createAccountRepository(db);
  const settingsRepository = createSettingsRepository(db);
  const appStateRepository = createAppStateRepository(db);

  await collections.accounts.updateOne(
    { accountId: DEV_ACCOUNT_ID },
    {
      $setOnInsert: {
        accountId: DEV_ACCOUNT_ID,
        createdAt: now,
      },
      $set: {
        role: 'user',
        updatedAt: now,
      },
    },
    { upsert: true },
  );

  await collections.authIdentities.updateOne(
    {
      provider: DEV_PROVIDER,
      providerSubject: DEV_PROVIDER_SUBJECT,
    },
    {
      $setOnInsert: {
        accountId: DEV_ACCOUNT_ID,
        provider: DEV_PROVIDER,
        providerSubject: DEV_PROVIDER_SUBJECT,
        createdAt: now,
      },
      $set: {
        email: DEV_PROFILE_EMAIL,
        name: DEV_PROFILE_NAME,
        updatedAt: now,
      },
    },
    { upsert: true },
  );

  await accountRepository.upsertProfile(DEV_ACCOUNT_ID, {
    email: DEV_PROFILE_EMAIL,
    name: DEV_PROFILE_NAME,
  });
  await settingsRepository.getOrCreateSettings(DEV_ACCOUNT_ID);
  await appStateRepository.getOrCreateAppStateShell(DEV_ACCOUNT_ID);

  return {
    accountId: DEV_ACCOUNT_ID,
    provider: DEV_PROVIDER,
    providerSubject: DEV_PROVIDER_SUBJECT,
  };
}
