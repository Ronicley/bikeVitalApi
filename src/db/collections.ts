import type { Collection, Db, Document, WithId } from 'mongodb';

export interface AccountDocument extends Document {
  accountId: string;
  role: 'user' | 'admin';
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

export interface SubscriptionPlanDocument extends Document {
  planId: string;
  code: string;
  name: string;
  amountCents: number;
  currency: string;
  interval: 'monthly' | 'yearly';
  isActive: boolean;
  providerCustomerId?: string;
  providerSubscriptionId?: string;
  metadata?: Record<string, unknown>;
  createdAt: Date;
  updatedAt: Date;
}

export interface SubscriptionDocument extends Document {
  subscriptionId: string;
  accountId: string;
  planId: string;
  status: 'active' | 'paused' | 'canceled' | 'past_due';
  currentPeriodStart: Date;
  currentPeriodEnd: Date;
  canceledAt: Date | null;
  pausedAt: Date | null;
  providerCustomerId?: string;
  providerSubscriptionId?: string;
  metadata?: Record<string, unknown>;
  createdAt: Date;
  updatedAt: Date;
}

export interface InvoiceDocument extends Document {
  invoiceId: string;
  subscriptionId: string;
  accountId: string;
  amountDueCents: number;
  amountPaidCents: number;
  currency: string;
  status: 'open' | 'paid' | 'void';
  dueAt: Date;
  paidAt: Date | null;
  providerInvoiceId?: string;
  metadata?: Record<string, unknown>;
  createdAt: Date;
  updatedAt: Date;
}

export interface ComplaintDocument extends Document {
  complaintId: string;
  accountId: string;
  subject: string;
  message: string;
  status: 'open' | 'in_review' | 'resolved' | 'rejected';
  adminResponse?: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface ComplaintAuditDocument extends Document {
  auditId: string;
  complaintId: string;
  actorAccountId: string;
  actorRole: 'user' | 'admin';
  action: string;
  fromStatus: string | null;
  toStatus: string | null;
  note?: string;
  createdAt: Date;
}

export interface PasswordResetTokenDocument extends Document {
  resetTokenId: string;
  accountId: string;
  email: string;
  tokenHash: string;
  expiresAt: Date;
  consumedAt: Date | null;
  createdAt: Date;
}

export interface PasswordResetRateLimitDocument extends Document {
  key: string;
  attempts: number;
  windowStartedAt: Date;
  expiresAt: Date;
}

export interface ActivityEventDocument extends Document {
  eventId: string;
  accountId: string;
  sessionId: string;
  eventType: 'app_open' | 'session_restored' | 'sign_in' | 'screen_viewed' | 'ride_created' | 'bike_created';
  screenName?: string;
  metadata?: Record<string, string | number | boolean | null>;
  occurredAt: Date;
  receivedAt: Date;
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
  subscriptionPlans: Collection<SubscriptionPlanDocument>;
  subscriptions: Collection<SubscriptionDocument>;
  invoices: Collection<InvoiceDocument>;
  complaints: Collection<ComplaintDocument>;
  complaintAuditTrail: Collection<ComplaintAuditDocument>;
  passwordResetTokens: Collection<PasswordResetTokenDocument>;
  passwordResetRateLimits: Collection<PasswordResetRateLimitDocument>;
  activityEvents: Collection<ActivityEventDocument>;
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
    subscriptionPlans: db.collection<SubscriptionPlanDocument>('subscriptionPlans'),
    subscriptions: db.collection<SubscriptionDocument>('subscriptions'),
    invoices: db.collection<InvoiceDocument>('invoices'),
    complaints: db.collection<ComplaintDocument>('complaints'),
    complaintAuditTrail: db.collection<ComplaintAuditDocument>('complaintAuditTrail'),
    passwordResetTokens: db.collection<PasswordResetTokenDocument>('passwordResetTokens'),
    passwordResetRateLimits: db.collection<PasswordResetRateLimitDocument>('passwordResetRateLimits'),
    activityEvents: db.collection<ActivityEventDocument>('activityEvents'),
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
  | WithId<RecoverySummaryDocument>
  | WithId<SubscriptionPlanDocument>
  | WithId<SubscriptionDocument>
  | WithId<InvoiceDocument>
  | WithId<ComplaintDocument>
  | WithId<ComplaintAuditDocument>
  | WithId<PasswordResetTokenDocument>
  | WithId<PasswordResetRateLimitDocument>
  | WithId<ActivityEventDocument>;