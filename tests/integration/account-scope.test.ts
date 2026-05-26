import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createMongoConnection } from '../../src/db/client.js';
import { getCollections } from '../../src/db/collections.js';
import { ensureIndexes } from '../../src/db/indexes.js';

const MONGODB_URI = process.env['MONGODB_URI'] ?? 'mongodb://localhost:27017';
const MONGODB_DATABASE = process.env['MONGODB_DATABASE'] ?? `bikevital_integration_${Date.now()}`;

const mongo = createMongoConnection({
  MONGODB_URI,
  MONGODB_DATABASE,
});

describe('account-scope persistence scaffolding', () => {
  beforeAll(async () => {
    await mongo.connect();
    await ensureIndexes(mongo.db);
  });

  afterAll(async () => {
    await mongo.db.dropDatabase();
    await mongo.close();
  });

  it('creates required collections and required indexes for account-scoped persistence', async () => {
    const collections = getCollections(mongo.db);
    const names = Object.keys(collections).sort();

    expect(names).toEqual([
      'accounts',
      'authIdentities',
      'bikeSetups',
      'profiles',
      'recoverySummaries',
      'refreshSessions',
      'rideLogs',
      'settings',
    ]);

    const authIndexes = await collections.authIdentities.indexes();
    expect(authIndexes.some((i) => i.name === 'uniq_provider_providerSubject' && i.unique)).toBe(true);

    const refreshIndexes = await collections.refreshSessions.indexes();
    expect(refreshIndexes.some((i) => i.name === 'uniq_refreshSessions_sessionId' && i.unique)).toBe(true);

    const profilesIndexes = await collections.profiles.indexes();
    expect(profilesIndexes.some((i) => i.name === 'uniq_profiles_accountId' && i.unique)).toBe(true);

    const settingsIndexes = await collections.settings.indexes();
    expect(settingsIndexes.some((i) => i.name === 'uniq_settings_accountId' && i.unique)).toBe(true);

    const bikeSetupsIndexes = await collections.bikeSetups.indexes();
    expect(bikeSetupsIndexes.some((i) => i.name === 'uniq_bikeSetups_accountId' && i.unique)).toBe(true);

    const rideLogsIndexes = await collections.rideLogs.indexes();
    expect(rideLogsIndexes.some((i) => i.name === 'uniq_rideLogs_accountId' && i.unique)).toBe(true);
  });

  it('keeps account A and account B isolation across settings and ride documents', async () => {
    const collections = getCollections(mongo.db);
    const accountA = `acc-A-${randomUUID()}`;
    const accountB = `acc-B-${randomUUID()}`;

    await collections.settings.insertMany([
      {
        accountId: accountA,
        locale: 'pt',
        distanceUnit: 'km',
        themePreference: 'auto',
        createdAt: new Date(),
        updatedAt: new Date(),
      },
      {
        accountId: accountB,
        locale: 'en',
        distanceUnit: 'mi',
        themePreference: 'light',
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    ]);

    await collections.rideLogs.insertMany([
      {
        accountId: accountA,
        rides: [{ id: 'ride-a-1' }],
        createdAt: new Date(),
        updatedAt: new Date(),
      },
      {
        accountId: accountB,
        rides: [{ id: 'ride-b-1' }],
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    ]);

    const settingsA = await collections.settings.findOne({ accountId: accountA });
    const settingsB = await collections.settings.findOne({ accountId: accountB });
    expect(settingsA?.distanceUnit).toBe('km');
    expect(settingsB?.distanceUnit).toBe('mi');

    const ridesForA = await collections.rideLogs.findOne({ accountId: accountA });
    const ridesForB = await collections.rideLogs.findOne({ accountId: accountB });
    expect(ridesForA?.rides).toEqual([{ id: 'ride-a-1' }]);
    expect(ridesForB?.rides).toEqual([{ id: 'ride-b-1' }]);
  });

  it('provides default settings and empty domain shells for a new account', async () => {
    const collections = getCollections(mongo.db);
    const accountId = `acc-default-${randomUUID()}`;
    const now = new Date();

    await collections.settings.updateOne(
      { accountId },
      {
        $setOnInsert: {
          accountId,
          locale: 'pt',
          distanceUnit: 'km',
          themePreference: 'auto',
          createdAt: now,
          updatedAt: now,
        },
      },
      { upsert: true },
    );

    await collections.bikeSetups.updateOne(
      { accountId },
      {
        $setOnInsert: {
          accountId,
          activeBikeId: null,
          bikes: [],
          createdAt: now,
          updatedAt: now,
        },
      },
      { upsert: true },
    );

    await collections.rideLogs.updateOne(
      { accountId },
      {
        $setOnInsert: {
          accountId,
          rides: [],
          createdAt: now,
          updatedAt: now,
        },
      },
      { upsert: true },
    );

    const settings = await collections.settings.findOne({ accountId });
    const bikeSetup = await collections.bikeSetups.findOne({ accountId });
    const rideLog = await collections.rideLogs.findOne({ accountId });

    expect(settings).toMatchObject({ locale: 'pt', distanceUnit: 'km', themePreference: 'auto' });
    expect(bikeSetup).toMatchObject({ activeBikeId: null, bikes: [] });
    expect(rideLog).toMatchObject({ rides: [] });
  });

  it('keeps dev seed upserts idempotent per account', async () => {
    const collections = getCollections(mongo.db);
    const accountId = `acc-seed-${randomUUID()}`;

    for (let i = 0; i < 2; i += 1) {
      await collections.settings.updateOne(
        { accountId },
        {
          $setOnInsert: {
            accountId,
            locale: 'pt',
            distanceUnit: 'km',
            themePreference: 'auto',
            createdAt: new Date(),
            updatedAt: new Date(),
          },
        },
        { upsert: true },
      );
    }

    const count = await collections.settings.countDocuments({ accountId });
    expect(count).toBe(1);
  });
});