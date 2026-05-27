export type BikeType = 'mtb' | 'road' | 'gravel';

export type MaintenanceStatus = 'due' | 'nearService' | 'ok';

export interface ServiceEvent {
  id: string;
  bikeId: string;
  bikeNameSnapshot: string;
  componentId: string;
  componentNameSnapshot: string;
  serviceDate: string;
  note?: string;
  createdAt: string;
  snapshot: {
    intervalHours: number;
    usedBeforeHours: number;
    usedAfterHours: number;
    remainingBeforeHours: number;
    remainingAfterHours: number;
    statusAtRegistration: MaintenanceStatus;
  };
}

export interface BikeComponent {
  id: string;
  name: string;
  intervalHours: number;
  initialUsageHours: number;
  accumulatedUsageHours: number;
  lastServiceAt: string | null;
  serviceEvents: ServiceEvent[];
  archivedAt: string | null;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface Bike {
  id: string;
  name: string;
  type: BikeType;
  notes?: string;
  createdAt: string;
  updatedAt: string;
  archivedAt: string | null;
  components: BikeComponent[];
}

export interface BikeSetupState {
  activeBikeId: string | null;
  bikes: Bike[];
}

export interface BikeComponentInput {
  id?: string;
  name: string;
  intervalHours: number;
  initialUsageHours: number;
}

export interface CreateBikeInput {
  name: string;
  type: BikeType;
  notes?: string;
  components?: BikeComponentInput[];
}

export type UpdateBikeInput = Partial<CreateBikeInput>;