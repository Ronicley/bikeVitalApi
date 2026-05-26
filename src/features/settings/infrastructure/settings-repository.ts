import type { Db } from 'mongodb';
import { getCollections } from '../../../db/collections.js';
import type {
  AccountSettings,
  UpsertAccountSettingsInput,
} from '../domain/settings-types.js';

export const SETTINGS_DEFAULTS: Omit<AccountSettings, 'accountId'> = {
  locale: 'pt',
  distanceUnit: 'km',
  themePreference: 'auto',
};

export interface SettingsRepository {
  getOrCreateSettings: (accountId: string) => Promise<AccountSettings>;
  upsertSettings: (accountId: string, input: UpsertAccountSettingsInput) => Promise<AccountSettings>;
}

function toAccountSettings(document: {
  accountId: string;
  locale: string;
  distanceUnit: string;
  themePreference: string;
}): AccountSettings {
  const locale = document.locale === 'en' || document.locale === 'es' ? document.locale : 'pt';
  const distanceUnit = document.distanceUnit === 'mi' ? 'mi' : 'km';
  const themePreference =
    document.themePreference === 'light' || document.themePreference === 'dark'
      ? document.themePreference
      : 'auto';

  return {
    accountId: document.accountId,
    locale,
    distanceUnit,
    themePreference,
  };
}

export function createSettingsRepository(db: Db): SettingsRepository {
  const collections = getCollections(db);

  return {
    async getOrCreateSettings(accountId) {
      const now = new Date();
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

      const settings = await collections.settings.findOne({ accountId });
      if (!settings) {
        throw new Error('Failed to load account settings');
      }

      return toAccountSettings(settings);
    },

    async upsertSettings(accountId, input) {
      const now = new Date();
      await collections.settings.updateOne(
        { accountId },
        {
          $setOnInsert: {
            accountId,
            createdAt: now,
          },
          $set: {
            locale: input.locale,
            distanceUnit: input.distanceUnit,
            themePreference: input.themePreference,
            updatedAt: now,
          },
        },
        { upsert: true },
      );

      const settings = await collections.settings.findOne({ accountId });
      if (!settings) {
        throw new Error('Failed to upsert account settings');
      }

      return toAccountSettings(settings);
    },
  };
}
