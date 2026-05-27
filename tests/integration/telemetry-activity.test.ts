import { randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../../src/app.js';
import { createMongoConnection } from '../../src/db/client.js';
import { getCollections } from '../../src/db/collections.js';
import { ensureIndexes } from '../../src/db/indexes.js';

const MONGODB_URI = process.env['MONGODB_URI'] ?? 'mongodb://localhost:27018';
const MONGODB_DATABASE = process.env['MONGODB_DATABASE'] ?? `bikevital_integration_telemetry_${Date.now()}`;

const mongo = createMongoConnection({
  MONGODB_URI,
  MONGODB_DATABASE,
});

const env = {
  NODE_ENV: 'test' as const,
  PORT: 3000,
  MONGODB_URI,
  MONGODB_DATABASE,
  JWT_SECRET: 'this-is-a-test-secret-that-has-more-than-thirty-two-chars',
  JWT_ISSUER: 'bikevital-api',
  JWT_AUDIENCE: 'bikevital-mobile',
  GOOGLE_CLIENT_ID: 'test-google-client-id',
  APPLE_CLIENT_ID: 'test-apple-client-id',
  APPLE_TEAM_ID: 'test-apple-team-id',
  APPLE_KEY_ID: 'test-apple-key-id',
  APPLE_PRIVATE_KEY: 'test-apple-private-key',
  ADMIN_FRONTEND_ORIGINS: 'http://localhost:9001',
};

async function seedEmailAccount(input: {
  accountId: string;
  email: string;
  password: string;
  role: 'user' | 'admin';
}): Promise<void> {
  const collections = getCollections(mongo.db);
  const now = new Date();
  const normalizedEmail = input.email.trim().toLowerCase();
  const passwordHash = await bcrypt.hash(input.password, 10);

  await collections.accounts.insertOne({
    accountId: input.accountId,
    role: input.role,
    createdAt: now,
    updatedAt: now,
  });

  await collections.authIdentities.insertOne({
    accountId: input.accountId,
    provider: 'email',
    providerSubject: normalizedEmail,
    email: normalizedEmail,
    name: input.role === 'admin' ? 'Admin User' : 'Regular User',
    passwordHash,
    createdAt: now,
    updatedAt: now,
  });

  await collections.profiles.insertOne({
    accountId: input.accountId,
    email: normalizedEmail,
    name: input.role === 'admin' ? 'Admin User' : 'Regular User',
    createdAt: now,
    updatedAt: now,
  });

}

describe('telemetry activity routes', () => {
  beforeAll(async () => {
    await mongo.connect();
    await ensureIndexes(mongo.db);
  });

  beforeEach(async () => {
    const collections = getCollections(mongo.db);
    await Promise.all([
      collections.accounts.deleteMany({}),
      collections.authIdentities.deleteMany({}),
      collections.refreshSessions.deleteMany({}),
      collections.profiles.deleteMany({}),
      collections.subscriptions.deleteMany({}),
      collections.activityEvents.deleteMany({}),
    ]);
  });

  afterAll(async () => {
    await mongo.db.dropDatabase();
    await mongo.close();
  });

  it('records activity idempotently and exposes the admin active-users dashboard', async () => {
    const app = buildApp({ checkMongoReadiness: mongo.checkReadiness, db: mongo.db, env });

    const userAccountId = randomUUID();
    const adminAccountId = randomUUID();
    await seedEmailAccount({ accountId: userAccountId, email: 'user@example.com', password: 'password-123', role: 'user' });
    await seedEmailAccount({ accountId: adminAccountId, email: 'admin@example.com', password: 'password-123', role: 'admin' });

    const collections = getCollections(mongo.db);
    const now = new Date();
    await collections.subscriptions.insertOne({
      subscriptionId: randomUUID(),
      accountId: userAccountId,
      planId: 'plan-pro',
      status: 'active',
      currentPeriodStart: now,
      currentPeriodEnd: new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000),
      canceledAt: null,
      pausedAt: null,
      createdAt: now,
      updatedAt: now,
    });

    const userSignIn = await app.inject({
      method: 'POST',
      url: '/v1/auth/email/sign-in',
      payload: {
        email: 'user@example.com',
        password: 'password-123',
      },
    });
    expect(userSignIn.statusCode).toBe(200);
    const userToken = userSignIn.json<{ accessToken: string }>().accessToken;

    const eventId = randomUUID();
    const recordEvent = await app.inject({
      method: 'POST',
      url: '/v1/me/telemetry/activity',
      headers: {
        authorization: `Bearer ${userToken}`,
      },
      payload: {
        eventId,
        eventType: 'screen_viewed',
        screenName: 'dashboard',
      },
    });

    expect(recordEvent.statusCode).toBe(202);
    expect(recordEvent.json<{ duplicate: boolean }>().duplicate).toBe(false);

    const recordDuplicate = await app.inject({
      method: 'POST',
      url: '/v1/me/telemetry/activity',
      headers: {
        authorization: `Bearer ${userToken}`,
      },
      payload: {
        eventId,
        eventType: 'screen_viewed',
        screenName: 'dashboard',
      },
    });

    expect(recordDuplicate.statusCode).toBe(202);
    expect(recordDuplicate.json<{ duplicate: boolean }>().duplicate).toBe(true);

    const adminSignIn = await app.inject({
      method: 'POST',
      url: '/v1/auth/admin/sign-in',
      payload: {
        email: 'admin@example.com',
        password: 'password-123',
      },
    });
    expect(adminSignIn.statusCode).toBe(200);
    const adminToken = adminSignIn.json<{ accessToken: string }>().accessToken;

    const dashboardResponse = await app.inject({
      method: 'GET',
      url: '/v1/admin/telemetry/active-users?periodDays=30&limit=10',
      headers: {
        authorization: `Bearer ${adminToken}`,
      },
    });

    expect(dashboardResponse.statusCode).toBe(200);
    const dashboard = dashboardResponse.json<{
      kpis: { activeUsers: number; totalEvents: number; activeSubscribers: number; currentSessions: number };
      users: Array<{ accountId: string; email: string | null; hasActiveSubscription: boolean; hasCurrentSession: boolean; lastEventType: string }>;
    }>();
    expect(dashboard.kpis.activeUsers).toBe(1);
    expect(dashboard.kpis.totalEvents).toBe(1);
    expect(dashboard.kpis.activeSubscribers).toBe(1);
    expect(dashboard.kpis.currentSessions).toBe(1);
    expect(dashboard.users).toHaveLength(1);
    expect(dashboard.users[0]).toMatchObject({
      accountId: userAccountId,
      email: 'user@example.com',
      hasActiveSubscription: true,
      hasCurrentSession: true,
      lastEventType: 'screen_viewed',
    });
  });
});