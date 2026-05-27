import type { Db } from 'mongodb';
import { getCollections } from '../../../db/collections.js';
import type { Bike, BikeSetupState } from '../domain/bike-types.js';

export interface BikeSetupRepository {
  getBikeSetup: (accountId: string) => Promise<BikeSetupState>;
  upsertBikeSetup: (accountId: string, state: BikeSetupState) => Promise<BikeSetupState>;
}

function toBikeSetupState(document: {
  activeBikeId: string | null;
  bikes: unknown[];
}): BikeSetupState {
  return {
    activeBikeId: document.activeBikeId,
    bikes: document.bikes as Bike[],
  };
}

export function createBikeSetupRepository(db: Db): BikeSetupRepository {
  const collections = getCollections(db);

  return {
    async getBikeSetup(accountId) {
      const now = new Date();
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

      const bikeSetup = await collections.bikeSetups.findOne({ accountId });
      if (!bikeSetup) {
        throw new Error('bike-setup-repository: document not found after upsert');
      }

      return toBikeSetupState(bikeSetup);
    },

    async upsertBikeSetup(accountId, state) {
      const now = new Date();
      await collections.bikeSetups.updateOne(
        { accountId },
        {
          $setOnInsert: {
            accountId,
            createdAt: now,
          },
          $set: {
            activeBikeId: state.activeBikeId,
            bikes: state.bikes,
            updatedAt: now,
          },
        },
        { upsert: true },
      );

      const bikeSetup = await collections.bikeSetups.findOne({ accountId });
      if (!bikeSetup) {
        throw new Error('bike-setup-repository: document not found after upsert');
      }

      return toBikeSetupState(bikeSetup);
    },
  };
}