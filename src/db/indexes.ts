import type { Db } from 'mongodb';
import { getCollections } from './collections.js';

export async function ensureIndexes(db: Db): Promise<void> {
  const collections = getCollections(db);

  await Promise.all([
    collections.accounts.createIndex(
      { accountId: 1 },
      { name: 'uniq_accounts_accountId', unique: true },
    ),
    collections.accounts.createIndex(
      { role: 1 },
      { name: 'idx_accounts_role' },
    ),
    collections.authIdentities.createIndex(
      { provider: 1, providerSubject: 1 },
      { name: 'uniq_provider_providerSubject', unique: true },
    ),
    collections.authIdentities.createIndex(
      { provider: 1, email: 1 },
      { name: 'uniq_authIdentities_provider_email', unique: true, partialFilterExpression: { email: { $type: 'string' } } },
    ),
    collections.authIdentities.createIndex(
      { accountId: 1 },
      { name: 'idx_authIdentities_accountId' },
    ),
    collections.refreshSessions.createIndex(
      { sessionId: 1 },
      { name: 'uniq_refreshSessions_sessionId', unique: true },
    ),
    collections.refreshSessions.createIndex(
      { accountId: 1 },
      { name: 'idx_refreshSessions_accountId' },
    ),
    collections.refreshSessions.createIndex(
      { accountId: 1, revokedAt: 1, expiresAt: 1 },
      { name: 'idx_refreshSessions_account_revoked_expires' },
    ),
    collections.refreshSessions.createIndex(
      { refreshTokenHash: 1 },
      { name: 'uniq_refreshSessions_refreshTokenHash', unique: true },
    ),
    collections.profiles.createIndex(
      { accountId: 1 },
      { name: 'uniq_profiles_accountId', unique: true },
    ),
    collections.settings.createIndex(
      { accountId: 1 },
      { name: 'uniq_settings_accountId', unique: true },
    ),
    collections.bikeSetups.createIndex(
      { accountId: 1 },
      { name: 'uniq_bikeSetups_accountId', unique: true },
    ),
    collections.rideLogs.createIndex(
      { accountId: 1 },
      { name: 'uniq_rideLogs_accountId', unique: true },
    ),
    collections.recoverySummaries.createIndex(
      { accountId: 1 },
      { name: 'idx_recoverySummaries_accountId' },
    ),
    collections.subscriptionPlans.createIndex(
      { planId: 1 },
      { name: 'uniq_subscriptionPlans_planId', unique: true },
    ),
    collections.subscriptionPlans.createIndex(
      { code: 1 },
      { name: 'uniq_subscriptionPlans_code', unique: true },
    ),
    collections.subscriptions.createIndex(
      { subscriptionId: 1 },
      { name: 'uniq_subscriptions_subscriptionId', unique: true },
    ),
    collections.subscriptions.createIndex(
      { accountId: 1, updatedAt: -1 },
      { name: 'idx_subscriptions_accountId_updatedAt' },
    ),
    collections.invoices.createIndex(
      { invoiceId: 1 },
      { name: 'uniq_invoices_invoiceId', unique: true },
    ),
    collections.invoices.createIndex(
      { accountId: 1, status: 1, dueAt: -1 },
      { name: 'idx_invoices_accountId_status_dueAt' },
    ),
    collections.complaints.createIndex(
      { complaintId: 1 },
      { name: 'uniq_complaints_complaintId', unique: true },
    ),
    collections.complaints.createIndex(
      { accountId: 1, createdAt: -1 },
      { name: 'idx_complaints_accountId_createdAt' },
    ),
    collections.complaints.createIndex(
      { status: 1, updatedAt: -1 },
      { name: 'idx_complaints_status_updatedAt' },
    ),
    collections.complaintAuditTrail.createIndex(
      { complaintId: 1, createdAt: -1 },
      { name: 'idx_complaintAuditTrail_complaintId_createdAt' },
    ),
    collections.passwordResetTokens.createIndex(
      { resetTokenId: 1 },
      { name: 'uniq_passwordResetTokens_resetTokenId', unique: true },
    ),
    collections.passwordResetTokens.createIndex(
      { tokenHash: 1 },
      { name: 'uniq_passwordResetTokens_tokenHash', unique: true },
    ),
    collections.passwordResetTokens.createIndex(
      { expiresAt: 1 },
      { name: 'ttl_passwordResetTokens_expiresAt', expireAfterSeconds: 0 },
    ),
    collections.passwordResetRateLimits.createIndex(
      { key: 1 },
      { name: 'uniq_passwordResetRateLimits_key', unique: true },
    ),
    collections.passwordResetRateLimits.createIndex(
      { expiresAt: 1 },
      { name: 'ttl_passwordResetRateLimits_expiresAt', expireAfterSeconds: 0 },
    ),
    collections.activityEvents.createIndex(
      { eventId: 1 },
      { name: 'uniq_activityEvents_eventId', unique: true },
    ),
    collections.activityEvents.createIndex(
      { accountId: 1, receivedAt: -1 },
      { name: 'idx_activityEvents_accountId_receivedAt' },
    ),
    collections.activityEvents.createIndex(
      { receivedAt: -1, accountId: 1 },
      { name: 'idx_activityEvents_receivedAt_accountId' },
    ),
    collections.activityEvents.createIndex(
      { eventType: 1, receivedAt: -1 },
      { name: 'idx_activityEvents_eventType_receivedAt' },
    ),
  ]);
}