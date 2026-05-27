import bcrypt from 'bcryptjs';
import type { Db } from 'mongodb';
import { createAccountRepository } from '../features/account/infrastructure/account-repository.js';
import { createSettingsRepository } from '../features/settings/infrastructure/settings-repository.js';
import { createAppStateRepository } from '../features/app-state/infrastructure/app-state-repository.js';
import { getCollections } from './collections.js';

export const DEV_ADMIN_ACCOUNT_ID = 'dev-admin-account-local';
export const DEV_ADMIN_PROVIDER = 'email';

export interface SeedAdminUserInput {
  email: string;
  password: string;
  name?: string;
}

export interface SeedAdminUserResult {
  accountId: string;
  provider: 'email';
  email: string;
  role: 'admin';
}

export async function seedFixedAdminUser(
  db: Db,
  input: SeedAdminUserInput,
): Promise<SeedAdminUserResult> {
  const now = new Date();
  const collections = getCollections(db);
  const accountRepository = createAccountRepository(db);
  const settingsRepository = createSettingsRepository(db);
  const appStateRepository = createAppStateRepository(db);

  const email = input.email.trim().toLowerCase();
  const name = (input.name?.trim() || 'BikeVital Admin').slice(0, 100);
  const passwordHash = await bcrypt.hash(input.password, 10);

  await collections.accounts.updateOne(
    { accountId: DEV_ADMIN_ACCOUNT_ID },
    {
      $setOnInsert: {
        accountId: DEV_ADMIN_ACCOUNT_ID,
        createdAt: now,
      },
      $set: {
        role: 'admin',
        updatedAt: now,
      },
    },
    { upsert: true },
  );

  await collections.authIdentities.updateOne(
    {
      provider: DEV_ADMIN_PROVIDER,
      email,
    },
    {
      $setOnInsert: {
        provider: DEV_ADMIN_PROVIDER,
        createdAt: now,
      },
      $set: {
        accountId: DEV_ADMIN_ACCOUNT_ID,
        providerSubject: email,
        email,
        name,
        passwordHash,
        updatedAt: now,
      },
    },
    { upsert: true },
  );

  await accountRepository.upsertProfile(DEV_ADMIN_ACCOUNT_ID, {
    email,
    name,
  });
  await settingsRepository.getOrCreateSettings(DEV_ADMIN_ACCOUNT_ID);
  await appStateRepository.getOrCreateAppStateShell(DEV_ADMIN_ACCOUNT_ID);

  return {
    accountId: DEV_ADMIN_ACCOUNT_ID,
    provider: DEV_ADMIN_PROVIDER,
    email,
    role: 'admin',
  };
}
