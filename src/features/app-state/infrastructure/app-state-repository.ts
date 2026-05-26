import type { Db } from 'mongodb';
import { getCollections } from '../../../db/collections.js';
import type {
  AccountAppStateShell,
  BikeSetupShell,
  RideLogShell,
} from '../domain/app-state-types.js';

const EMPTY_BIKE_SETUP: BikeSetupShell = {
  activeBikeId: null,
  bikes: [],
};

const EMPTY_RIDE_LOG: RideLogShell = {
  rides: [],
};

export interface AppStateRepository {
  upsertEmptyBikeSetup: (accountId: string) => Promise<BikeSetupShell>;
  upsertEmptyRideLog: (accountId: string) => Promise<RideLogShell>;
  getRecoverySummary: (accountId: string) => Promise<unknown | null>;
  getOrCreateAppStateShell: (accountId: string) => Promise<AccountAppStateShell>;
}

export function createAppStateRepository(db: Db): AppStateRepository {
  const collections = getCollections(db);

  return {
    async upsertEmptyBikeSetup(accountId) {
      const now = new Date();

      await collections.bikeSetups.updateOne(
        { accountId },
        {
          $setOnInsert: {
            accountId,
            ...EMPTY_BIKE_SETUP,
            createdAt: now,
            updatedAt: now,
          },
        },
        { upsert: true },
      );

      const bikeSetup = await collections.bikeSetups.findOne({ accountId });
      if (!bikeSetup) {
        throw new Error('Failed to load bike setup shell');
      }

      return {
        activeBikeId: bikeSetup.activeBikeId,
        bikes: bikeSetup.bikes,
      };
    },

    async upsertEmptyRideLog(accountId) {
      const now = new Date();

      await collections.rideLogs.updateOne(
        { accountId },
        {
          $setOnInsert: {
            accountId,
            ...EMPTY_RIDE_LOG,
            createdAt: now,
            updatedAt: now,
          },
        },
        { upsert: true },
      );

      const rideLog = await collections.rideLogs.findOne({ accountId });
      if (!rideLog) {
        throw new Error('Failed to load ride log shell');
      }

      return {
        rides: rideLog.rides,
      };
    },

    async getRecoverySummary(accountId) {
      const recovery = await collections.recoverySummaries.findOne({ accountId });
      return recovery?.summary ?? null;
    },

    async getOrCreateAppStateShell(accountId) {
      const [bikeSetup, rideLog, recovery] = await Promise.all([
        this.upsertEmptyBikeSetup(accountId),
        this.upsertEmptyRideLog(accountId),
        this.getRecoverySummary(accountId),
      ]);

      return {
        bikeSetup,
        rideLog,
        recovery,
      };
    },
  };
}
