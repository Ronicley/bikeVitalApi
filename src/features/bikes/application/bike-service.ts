import { randomUUID } from 'node:crypto';
import type { Db } from 'mongodb';
import { conflict, notFound, validationFailed } from '../../../shared/http/errors.js';
import type {
  Bike,
  BikeComponent,
  BikeComponentInput,
  BikeSetupState,
  CreateBikeInput,
  UpdateBikeInput,
} from '../domain/bike-types.js';
import { createBikeSetupRepository } from '../infrastructure/bike-setup-repository.js';

export interface BikeService {
  getBikeSetup: (accountId: string) => Promise<BikeSetupState>;
  createBike: (accountId: string, input: CreateBikeInput) => Promise<BikeSetupState>;
  updateBike: (accountId: string, bikeId: string, input: UpdateBikeInput) => Promise<BikeSetupState>;
  archiveBike: (accountId: string, bikeId: string) => Promise<BikeSetupState>;
  restoreBike: (accountId: string, bikeId: string) => Promise<BikeSetupState>;
  selectActiveBike: (accountId: string, bikeId: string) => Promise<BikeSetupState>;
  deleteArchivedBike: (accountId: string, bikeId: string) => Promise<BikeSetupState>;
}

interface BikeServiceDependencies {
  db: Db;
}

function generateBikeId(): string {
  return randomUUID();
}

function timestampValue(value: string): number {
  const timestamp = Date.parse(value);
  return Number.isNaN(timestamp) ? 0 : timestamp;
}

function normalizeActiveBikeId(bikes: Bike[], activeBikeId: string | null): string | null {
  const activeBike = bikes.find((bike) => bike.id === activeBikeId && bike.archivedAt === null);
  if (activeBike) {
    return activeBike.id;
  }

  const [mostRecentlyUpdated] = bikes
    .filter((bike) => bike.archivedAt === null)
    .sort((left, right) => timestampValue(right.updatedAt) - timestampValue(left.updatedAt));

  return mostRecentlyUpdated?.id ?? null;
}

function validateComponentInput(component: BikeComponentInput, index: number): void {
  const fields: Record<string, string> = {};
  if (component.name.trim().length === 0) {
    fields[`components.${index}.name`] = 'Component name is required.';
  }
  if (component.intervalHours <= 0) {
    fields[`components.${index}.intervalHours`] = 'Interval hours must be greater than zero.';
  }
  if (component.initialUsageHours < 0) {
    fields[`components.${index}.initialUsageHours`] = 'Initial usage hours must be greater than or equal to zero.';
  }
  if (Object.keys(fields).length > 0) {
    throw validationFailed('Invalid bike component payload.', fields);
  }
}

function createComponent(input: BikeComponentInput, now: string): BikeComponent {
  return {
    id: generateBikeId(),
    name: input.name,
    intervalHours: input.intervalHours,
    initialUsageHours: input.initialUsageHours,
    accumulatedUsageHours: 0,
    lastServiceAt: null,
    serviceEvents: [],
    archivedAt: null,
    createdAt: now,
    updatedAt: now,
  };
}

function mergeComponents(
  existingComponents: BikeComponent[],
  inputComponents: BikeComponentInput[],
  now: string,
): BikeComponent[] {
  const existingById = new Map(existingComponents.map((component) => [component.id, component]));
  const submittedExistingIds = new Set<string>();
  const mergedComponents = inputComponents.map((component, index) => {
    validateComponentInput(component, index);

    if (!component.id) {
      return createComponent(component, now);
    }

    const existing = existingById.get(component.id);
    if (!existing) {
      throw validationFailed('Invalid bike component payload.', {
        [`components.${index}.id`]: 'Component id does not exist on this bike.',
      });
    }

    submittedExistingIds.add(component.id);
    return {
      ...existing,
      name: component.name,
      intervalHours: component.intervalHours,
      initialUsageHours: component.initialUsageHours,
      updatedAt: now,
    };
  });

  for (const existing of existingComponents) {
    if (submittedExistingIds.has(existing.id)) {
      continue;
    }
    mergedComponents.push(existing.archivedAt === null ? { ...existing, archivedAt: now, updatedAt: now } : existing);
  }

  return mergedComponents;
}

function requireBike(state: BikeSetupState, bikeId: string): Bike {
  const bike = state.bikes.find((candidate) => candidate.id === bikeId);
  if (!bike) {
    throw notFound('Bike not found.');
  }
  return bike;
}

function withNormalizedActiveBikeId(state: BikeSetupState): BikeSetupState {
  return {
    activeBikeId: normalizeActiveBikeId(state.bikes, state.activeBikeId),
    bikes: state.bikes,
  };
}

export function createBikeService(dependencies: BikeServiceDependencies): BikeService {
  const bikeSetupRepository = createBikeSetupRepository(dependencies.db);

  async function upsertCanonicalSetup(accountId: string, state: BikeSetupState): Promise<BikeSetupState> {
    return bikeSetupRepository.upsertBikeSetup(accountId, withNormalizedActiveBikeId(state));
  }

  return {
    async getBikeSetup(accountId) {
      const current = await bikeSetupRepository.getBikeSetup(accountId);
      const normalized = withNormalizedActiveBikeId(current);
      if (normalized.activeBikeId !== current.activeBikeId) {
        return bikeSetupRepository.upsertBikeSetup(accountId, normalized);
      }
      return normalized;
    },

    async createBike(accountId, input) {
      const current = await bikeSetupRepository.getBikeSetup(accountId);
      const now = new Date().toISOString();
      const components = input.components ?? [];
      const bike: Bike = {
        id: generateBikeId(),
        name: input.name,
        type: input.type,
        notes: input.notes,
        createdAt: now,
        updatedAt: now,
        archivedAt: null,
        components: components.map((component, index) => {
          validateComponentInput(component, index);
          return createComponent(component, now);
        }),
      };

      return bikeSetupRepository.upsertBikeSetup(accountId, {
        activeBikeId: bike.id,
        bikes: [...current.bikes, bike],
      });
    },

    async updateBike(accountId, bikeId, input) {
      const current = await bikeSetupRepository.getBikeSetup(accountId);
      requireBike(current, bikeId);
      const now = new Date().toISOString();
      const bikes = current.bikes.map((bike) =>
        bike.id === bikeId
          ? {
              ...bike,
              name: input.name ?? bike.name,
              type: input.type ?? bike.type,
              notes: input.notes ?? bike.notes,
              components:
                input.components === undefined
                  ? bike.components
                  : mergeComponents(bike.components, input.components, now),
              updatedAt: now,
            }
          : bike,
      );

      return upsertCanonicalSetup(accountId, { activeBikeId: current.activeBikeId, bikes });
    },

    async archiveBike(accountId, bikeId) {
      const current = await bikeSetupRepository.getBikeSetup(accountId);
      requireBike(current, bikeId);
      const now = new Date().toISOString();
      const bikes = current.bikes.map((bike) =>
        bike.id === bikeId ? { ...bike, archivedAt: now, updatedAt: now } : bike,
      );

      return upsertCanonicalSetup(accountId, { activeBikeId: current.activeBikeId, bikes });
    },

    async restoreBike(accountId, bikeId) {
      const current = await bikeSetupRepository.getBikeSetup(accountId);
      requireBike(current, bikeId);
      const now = new Date().toISOString();
      const bikes = current.bikes.map((bike) =>
        bike.id === bikeId ? { ...bike, archivedAt: null, updatedAt: now } : bike,
      );

      return upsertCanonicalSetup(accountId, { activeBikeId: current.activeBikeId, bikes });
    },

    async selectActiveBike(accountId, bikeId) {
      const current = await bikeSetupRepository.getBikeSetup(accountId);
      const bike = requireBike(current, bikeId);
      if (bike.archivedAt !== null) {
        throw validationFailed('Archived bikes cannot be selected as active.');
      }

      return bikeSetupRepository.upsertBikeSetup(accountId, {
        activeBikeId: bikeId,
        bikes: current.bikes,
      });
    },

    async deleteArchivedBike(accountId, bikeId) {
      const current = await bikeSetupRepository.getBikeSetup(accountId);
      const bike = requireBike(current, bikeId);
      if (bike.archivedAt === null) {
        throw conflict('Only archived bikes can be deleted.');
      }

      const bikes = current.bikes.filter((candidate) => candidate.id !== bikeId);
      return upsertCanonicalSetup(accountId, { activeBikeId: current.activeBikeId, bikes });
    },
  };
}