import type { Collection, Db, Document, WithId } from 'mongodb';

export interface AccountDocument extends Document {
  accountId: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface AuthIdentityDocument extends Document {
  accountId: string;
  provider: string;
  providerSubject: string;
  email?: string;
  name?: string;
  passwordHash?: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface RefreshSessionDocument extends Document {
  sessionId: string;
  accountId: string;
  provider: string;
  refreshTokenHash: string;
  createdAt: Date;
  expiresAt: Date;
  revokedAt: Date | null;
  replacedBySessionId: string | null;
}

export interface ProfileDocument extends Document {
  accountId: string;
  email?: string;
  name?: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface SettingsDocument extends Document {
  accountId: string;
  locale: string;
  distanceUnit: string;
  themePreference: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface BikeSetupDocument extends Document {
  accountId: string;
  activeBikeId: string | null;
  bikes: unknown[];
  createdAt: Date;
  updatedAt: Date;
}

export interface RideLogDocument extends Document {
  accountId: string;
  rides: unknown[];
  createdAt: Date;
  updatedAt: Date;
}

export interface RecoverySummaryDocument extends Document {
  accountId: string;
  summary: unknown;
  acknowledgedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface Collections {
  accounts: Collection<AccountDocument>;
  authIdentities: Collection<AuthIdentityDocument>;
  refreshSessions: Collection<RefreshSessionDocument>;
  profiles: Collection<ProfileDocument>;
  settings: Collection<SettingsDocument>;
  bikeSetups: Collection<BikeSetupDocument>;
  rideLogs: Collection<RideLogDocument>;
  recoverySummaries: Collection<RecoverySummaryDocument>;
}

export function getCollections(db: Db): Collections {
  return {
    accounts: db.collection<AccountDocument>('accounts'),
    authIdentities: db.collection<AuthIdentityDocument>('authIdentities'),
    refreshSessions: db.collection<RefreshSessionDocument>('refreshSessions'),
    profiles: db.collection<ProfileDocument>('profiles'),
    settings: db.collection<SettingsDocument>('settings'),
    bikeSetups: db.collection<BikeSetupDocument>('bikeSetups'),
    rideLogs: db.collection<RideLogDocument>('rideLogs'),
    recoverySummaries: db.collection<RecoverySummaryDocument>('recoverySummaries'),
  };
}

export type AnyCollectionDocument =
  | WithId<AccountDocument>
  | WithId<AuthIdentityDocument>
  | WithId<RefreshSessionDocument>
  | WithId<ProfileDocument>
  | WithId<SettingsDocument>
  | WithId<BikeSetupDocument>
  | WithId<RideLogDocument>
  | WithId<RecoverySummaryDocument>;