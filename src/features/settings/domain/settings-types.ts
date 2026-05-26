export type Locale = 'pt' | 'en' | 'es';

export type DistanceUnit = 'km' | 'mi';

export type ThemePreference = 'auto' | 'light' | 'dark';

export interface AccountSettings {
  accountId: string;
  locale: Locale;
  distanceUnit: DistanceUnit;
  themePreference: ThemePreference;
}

export interface UpsertAccountSettingsInput {
  locale: Locale;
  distanceUnit: DistanceUnit;
  themePreference: ThemePreference;
}

export type UpdateAccountSettingsInput = Partial<UpsertAccountSettingsInput>;
