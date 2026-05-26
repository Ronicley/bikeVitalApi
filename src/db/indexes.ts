import type { Db } from 'mongodb';
import { getCollections } from './collections.js';

export async function ensureIndexes(db: Db): Promise<void> {
  const collections = getCollections(db);

  await Promise.all([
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
  ]);
}