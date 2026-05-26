import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createMongoConnection } from '../../src/db/client.js';
import { getCollections } from '../../src/db/collections.js';
import { ensureIndexes } from '../../src/db/indexes.js';
import { seedFixedDevUser } from '../../src/db/seed-dev-user.js';
import {
  createAccountRepository,
  type UpsertAccountProfileInput,
} from '../../src/features/account/infrastructure/account-repository.js';
import {
  createSettingsRepository,
  SETTINGS_DEFAULTS,
} from '../../src/features/settings/infrastructure/settings-repository.js';
import { createAppStateRepository } from '../../src/features/app-state/infrastructure/app-state-repository.js';
import {
  DEV_ACCOUNT_ID,
  DEV_PROFILE_EMAIL,
  DEV_PROFILE_NAME,
  DEV_PROVIDER,
  DEV_PROVIDER_SUBJECT,
} from '../fixtures/accounts.js';

const MONGODB_URI = process.env['MONGODB_URI'] ?? 'mongodb://localhost:27017';
const MONGODB_DATABASE = process.env['MONGODB_DATABASE'] ?? `bikevital_integration_${Date.now()}`;

const mongo = createMongoConnection({
  MONGODB_URI,
  MONGODB_DATABASE,
});

describe('account-scoped repositories', () => {
  beforeAll(async () => {
    await mongo.connect();
    await ensureIndexes(mongo.db);
  });

  afterAll(async () => {
    await mongo.db.dropDatabase();
    await mongo.close();
  });

  it('keeps account A and account B profile, settings and app-state shells isolated by accountId', async () => {
    const accountRepository = createAccountRepository(mongo.db);
    const settingsRepository = createSettingsRepository(mongo.db);
    const appStateRepository = createAppStateRepository(mongo.db);
    const accountA = `acc-A-${randomUUID()}`;
    const accountB = `acc-B-${randomUUID()}`;

    const profileA: UpsertAccountProfileInput = {
      email: 'a@example.com',
      name: 'Rider A',
    };
    const profileB: UpsertAccountProfileInput = {
      email: 'b@example.com',
      name: 'Rider B',
    };

    await accountRepository.upsertProfile(accountA, profileA);
    await accountRepository.upsertProfile(accountB, profileB);
    await settingsRepository.upsertSettings(accountB, {
      locale: 'en',
      distanceUnit: 'mi',
      themePreference: 'light',
    });

    const fetchedProfileA = await accountRepository.getProfile(accountA);
    const fetchedProfileB = await accountRepository.getProfile(accountB);
    expect(fetchedProfileA).toMatchObject({ accountId: accountA, ...profileA });
    expect(fetchedProfileB).toMatchObject({ accountId: accountB, ...profileB });

    const settingsA = await settingsRepository.getOrCreateSettings(accountA);
    const settingsB = await settingsRepository.getOrCreateSettings(accountB);
    expect(settingsA).toMatchObject(SETTINGS_DEFAULTS);
    expect(settingsB).toMatchObject({
      locale: 'en',
      distanceUnit: 'mi',
      themePreference: 'light',
    });

    const appStateA = await appStateRepository.getOrCreateAppStateShell(accountA);
    const appStateB = await appStateRepository.getOrCreateAppStateShell(accountB);
    expect(appStateA.bikeSetup).toEqual({ activeBikeId: null, bikes: [] });
    expect(appStateA.rideLog).toEqual({ rides: [] });
    expect(appStateA.recovery).toBeNull();
    expect(appStateB.bikeSetup).toEqual({ activeBikeId: null, bikes: [] });
    expect(appStateB.rideLog).toEqual({ rides: [] });
    expect(appStateB.recovery).toBeNull();
  });

  it('provides D-13 and D-16 defaults for new accounts', async () => {
    const settingsRepository = createSettingsRepository(mongo.db);
    const appStateRepository = createAppStateRepository(mongo.db);
    const accountId = `acc-default-${randomUUID()}`;

    const settings = await settingsRepository.getOrCreateSettings(accountId);
    const appState = await appStateRepository.getOrCreateAppStateShell(accountId);

    expect(settings).toMatchObject({ locale: 'pt', distanceUnit: 'km', themePreference: 'auto' });
    expect(appState.bikeSetup).toEqual({ activeBikeId: null, bikes: [] });
    expect(appState.rideLog).toEqual({ rides: [] });
    expect(appState.recovery).toBeNull();
  });

  it('does not use body.accountId or payload.accountId ownership fields in repositories', async () => {
    const repositoryFiles = [
      resolve('src/features/account/infrastructure/account-repository.ts'),
      resolve('src/features/settings/infrastructure/settings-repository.ts'),
      resolve('src/features/app-state/infrastructure/app-state-repository.ts'),
    ];

    for (const file of repositoryFiles) {
      const source = readFileSync(file, 'utf8');
      expect(source).not.toMatch(/body\.accountId/);
      expect(source).not.toMatch(/payload\.accountId/);
    }
  });

  it('keeps fixed dev seed idempotent and does not create demo garage data', async () => {
    const collections = getCollections(mongo.db);

    await seedFixedDevUser(mongo.db);
    await seedFixedDevUser(mongo.db);

    const accountCount = await collections.accounts.countDocuments({ accountId: DEV_ACCOUNT_ID });
    const identityCount = await collections.authIdentities.countDocuments({
      provider: DEV_PROVIDER,
      providerSubject: DEV_PROVIDER_SUBJECT,
    });
    const profileCount = await collections.profiles.countDocuments({ accountId: DEV_ACCOUNT_ID });
    const settingsCount = await collections.settings.countDocuments({ accountId: DEV_ACCOUNT_ID });
    const bikeSetupsCount = await collections.bikeSetups.countDocuments({ accountId: DEV_ACCOUNT_ID });
    const rideLogsCount = await collections.rideLogs.countDocuments({ accountId: DEV_ACCOUNT_ID });
    const recoveryCount = await collections.recoverySummaries.countDocuments({ accountId: DEV_ACCOUNT_ID });

    expect(accountCount).toBe(1);
    expect(identityCount).toBe(1);
    expect(profileCount).toBe(1);
    expect(settingsCount).toBe(1);
    expect(bikeSetupsCount).toBe(1);
    expect(rideLogsCount).toBe(1);
    expect(recoveryCount).toBe(0);

    const profile = await collections.profiles.findOne({ accountId: DEV_ACCOUNT_ID });
    const settings = await collections.settings.findOne({ accountId: DEV_ACCOUNT_ID });
    const bikeSetup = await collections.bikeSetups.findOne({ accountId: DEV_ACCOUNT_ID });
    const rideLog = await collections.rideLogs.findOne({ accountId: DEV_ACCOUNT_ID });

    expect(profile).toMatchObject({
      accountId: DEV_ACCOUNT_ID,
      email: DEV_PROFILE_EMAIL,
      name: DEV_PROFILE_NAME,
    });
    expect(settings).toMatchObject(SETTINGS_DEFAULTS);
    expect(bikeSetup).toMatchObject({ activeBikeId: null, bikes: [] });
    expect(rideLog).toMatchObject({ rides: [] });

    const demoCollections = ['bikes', 'rides', 'maintenanceEvents', 'serviceHistory'];
    for (const name of demoCollections) {
      const exists = await mongo.db.listCollections({ name }).hasNext();
      if (exists) {
        const count = await mongo.db.collection(name).countDocuments();
        expect(count).toBe(0);
      }
    }
  });
});