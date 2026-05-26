import type { Db } from 'mongodb';
import { createAccountRepository } from '../../account/infrastructure/account-repository.js';
import { createSettingsRepository } from '../../settings/infrastructure/settings-repository.js';
import { createAppStateRepository } from '../infrastructure/app-state-repository.js';
import type { AccountProfile } from '../../account/domain/account-types.js';
import type { AccountSettings } from '../../settings/domain/settings-types.js';
import type { BikeSetupShell, RideLogShell } from '../domain/app-state-types.js';

export interface AppStateResponse {
  profile: AccountProfile;
  settings: Omit<AccountSettings, 'accountId'>;
  bikeSetup: BikeSetupShell;
  rideLog: RideLogShell;
  recovery: unknown | null;
}

export interface AppStateService {
  getAppState: (accountId: string) => Promise<AppStateResponse>;
}

interface AppStateServiceDependencies {
  db: Db;
}

export function createAppStateService(dependencies: AppStateServiceDependencies): AppStateService {
  const accountRepository = createAccountRepository(dependencies.db);
  const settingsRepository = createSettingsRepository(dependencies.db);
  const appStateRepository = createAppStateRepository(dependencies.db);

  return {
    async getAppState(accountId) {
      const [profile, settings, appState] = await Promise.all([
        accountRepository.getProfile(accountId),
        settingsRepository.getOrCreateSettings(accountId),
        appStateRepository.getOrCreateAppStateShell(accountId),
      ]);

      if (!profile) {
        throw new Error('Profile not found');
      }

      return {
        profile,
        settings: {
          locale: settings.locale,
          distanceUnit: settings.distanceUnit,
          themePreference: settings.themePreference,
        },
        bikeSetup: {
          activeBikeId: appState.bikeSetup.bikes.length > 0 ? appState.bikeSetup.activeBikeId : null,
          bikes: appState.bikeSetup.bikes,
        },
        rideLog: appState.rideLog,
        recovery: appState.recovery ?? null,
      };
    },
  };
}