import type { Db } from 'mongodb';
import type { AccountSettings, UpdateAccountSettingsInput } from '../domain/settings-types.js';
import { createSettingsRepository } from '../infrastructure/settings-repository.js';

export interface SettingsService {
  getSettings: (accountId: string) => Promise<AccountSettings>;
  updateSettings: (accountId: string, input: UpdateAccountSettingsInput) => Promise<AccountSettings>;
}

interface SettingsServiceDependencies {
  db: Db;
}

export function createSettingsService(dependencies: SettingsServiceDependencies): SettingsService {
  const settingsRepository = createSettingsRepository(dependencies.db);

  return {
    getSettings(accountId) {
      return settingsRepository.getOrCreateSettings(accountId);
    },

    async updateSettings(accountId, input) {
      const current = await settingsRepository.getOrCreateSettings(accountId);

      return settingsRepository.upsertSettings(accountId, {
        locale: input.locale ?? current.locale,
        distanceUnit: input.distanceUnit ?? current.distanceUnit,
        themePreference: input.themePreference ?? current.themePreference,
      });
    },
  };
}