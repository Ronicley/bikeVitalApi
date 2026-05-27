import { randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../../src/app.js';
import { createMongoConnection } from '../../src/db/client.js';
import { getCollections } from '../../src/db/collections.js';
import { ensureIndexes } from '../../src/db/indexes.js';

const MONGODB_URI = process.env['MONGODB_URI'] ?? 'mongodb://localhost:27018';
const MONGODB_DATABASE = process.env['MONGODB_DATABASE'] ?? `bikevital_integration_admin_${Date.now()}`;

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

describe('admin workflows', () => {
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
      collections.subscriptionPlans.deleteMany({}),
      collections.subscriptions.deleteMany({}),
      collections.invoices.deleteMany({}),
      collections.complaints.deleteMany({}),
      collections.complaintAuditTrail.deleteMany({}),
      collections.passwordResetTokens.deleteMany({}),
      collections.passwordResetRateLimits.deleteMany({}),
    ]);
  });

  afterAll(async () => {
    await mongo.db.dropDatabase();
    await mongo.close();
  });

  it('enforces admin-only access and supports admin sign-in', async () => {
    const app = buildApp({ checkMongoReadiness: mongo.checkReadiness, db: mongo.db, env });

    const userAccountId = randomUUID();
    const adminAccountId = randomUUID();
    await seedEmailAccount({ accountId: userAccountId, email: 'user@example.com', password: 'password-123', role: 'user' });
    await seedEmailAccount({ accountId: adminAccountId, email: 'admin@example.com', password: 'password-123', role: 'admin' });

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

    const forbiddenResponse = await app.inject({
      method: 'GET',
      url: '/v1/admin/subscriptions',
      headers: {
        authorization: `Bearer ${userToken}`,
      },
    });
    expect(forbiddenResponse.statusCode).toBe(403);

    const adminSignIn = await app.inject({
      method: 'POST',
      url: '/v1/auth/admin/sign-in',
      payload: {
        email: 'admin@example.com',
        password: 'password-123',
      },
    });
    expect(adminSignIn.statusCode).toBe(200);
    expect(adminSignIn.json<{ session: { user: { role: string } } }>().session.user.role).toBe('admin');
  });

  it('allows billing plan CRUD and me/subscription read path', async () => {
    const app = buildApp({ checkMongoReadiness: mongo.checkReadiness, db: mongo.db, env });

    const adminAccountId = randomUUID();
    const userAccountId = randomUUID();
    await seedEmailAccount({ accountId: adminAccountId, email: 'admin@example.com', password: 'password-123', role: 'admin' });
    await seedEmailAccount({ accountId: userAccountId, email: 'user@example.com', password: 'password-123', role: 'user' });

    const adminSignIn = await app.inject({
      method: 'POST',
      url: '/v1/auth/admin/sign-in',
      payload: {
        email: 'admin@example.com',
        password: 'password-123',
      },
    });
    const adminToken = adminSignIn.json<{ accessToken: string }>().accessToken;

    const createPlan = await app.inject({
      method: 'POST',
      url: '/v1/admin/plans',
      headers: {
        authorization: `Bearer ${adminToken}`,
      },
      payload: {
        code: 'pro-monthly',
        name: 'Pro Monthly',
        amountCents: 2990,
        currency: 'brl',
        interval: 'monthly',
      },
    });

    expect(createPlan.statusCode).toBe(201);
    const createdPlan = createPlan.json<{ planId: string }>();

    const listPlans = await app.inject({
      method: 'GET',
      url: '/v1/admin/plans',
      headers: {
        authorization: `Bearer ${adminToken}`,
      },
    });

    expect(listPlans.statusCode).toBe(200);
    expect(listPlans.json<{ plans: Array<{ planId: string }> }>().plans.some((plan) => plan.planId === createdPlan.planId)).toBe(true);

    const now = new Date();
    const collections = getCollections(mongo.db);
    await collections.subscriptions.insertOne({
      subscriptionId: randomUUID(),
      accountId: userAccountId,
      planId: createdPlan.planId,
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
    const userToken = userSignIn.json<{ accessToken: string }>().accessToken;

    const mySubscription = await app.inject({
      method: 'GET',
      url: '/v1/me/subscription',
      headers: {
        authorization: `Bearer ${userToken}`,
      },
    });

    expect(mySubscription.statusCode).toBe(200);
    expect(mySubscription.json<{ subscription: { accountId: string } }>().subscription.accountId).toBe(userAccountId);
  });

  it('supports forgot/reset password flow without email enumeration', async () => {
    const app = buildApp({ checkMongoReadiness: mongo.checkReadiness, db: mongo.db, env });

    const userAccountId = randomUUID();
    await seedEmailAccount({ accountId: userAccountId, email: 'reset-user@example.com', password: 'old-password-123', role: 'user' });

    const forgotUnknown = await app.inject({
      method: 'POST',
      url: '/v1/auth/email/forgot-password',
      payload: {
        email: 'unknown-user@example.com',
      },
    });
    expect(forgotUnknown.statusCode).toBe(202);
    expect(forgotUnknown.json<{ accepted: boolean }>().accepted).toBe(true);

    const forgotKnown = await app.inject({
      method: 'POST',
      url: '/v1/auth/email/forgot-password',
      payload: {
        email: 'reset-user@example.com',
      },
    });

    expect(forgotKnown.statusCode).toBe(202);
    const resetToken = forgotKnown.json<{ resetToken?: string }>().resetToken;
    expect(typeof resetToken).toBe('string');

    const resetResponse = await app.inject({
      method: 'POST',
      url: '/v1/auth/email/reset-password',
      payload: {
        email: 'reset-user@example.com',
        token: resetToken,
        newPassword: 'new-password-123',
      },
    });
    expect(resetResponse.statusCode).toBe(204);

    const signIn = await app.inject({
      method: 'POST',
      url: '/v1/auth/email/sign-in',
      payload: {
        email: 'reset-user@example.com',
        password: 'new-password-123',
      },
    });
    expect(signIn.statusCode).toBe(200);
  });

  it('supports user complaint creation and admin triage', async () => {
    const app = buildApp({ checkMongoReadiness: mongo.checkReadiness, db: mongo.db, env });

    const adminAccountId = randomUUID();
    const userAccountId = randomUUID();
    const outsiderAccountId = randomUUID();
    await seedEmailAccount({ accountId: adminAccountId, email: 'admin@example.com', password: 'password-123', role: 'admin' });
    await seedEmailAccount({ accountId: userAccountId, email: 'user@example.com', password: 'password-123', role: 'user' });
    await seedEmailAccount({ accountId: outsiderAccountId, email: 'outsider@example.com', password: 'password-123', role: 'user' });

    const userSignIn = await app.inject({
      method: 'POST',
      url: '/v1/auth/email/sign-in',
      payload: {
        email: 'user@example.com',
        password: 'password-123',
      },
    });
    const userToken = userSignIn.json<{ accessToken: string }>().accessToken;

    const createComplaint = await app.inject({
      method: 'POST',
      url: '/v1/me/complaints',
      headers: {
        authorization: `Bearer ${userToken}`,
      },
      payload: {
        subject: 'Cobrança indevida',
        message: 'Recebi cobrança duplicada no ciclo atual.',
      },
    });

    expect(createComplaint.statusCode).toBe(201);
    const complaintId = createComplaint.json<{ complaintId: string }>().complaintId;

    const adminSignIn = await app.inject({
      method: 'POST',
      url: '/v1/auth/admin/sign-in',
      payload: {
        email: 'admin@example.com',
        password: 'password-123',
      },
    });
    const adminToken = adminSignIn.json<{ accessToken: string }>().accessToken;

    const updateComplaint = await app.inject({
      method: 'PATCH',
      url: `/v1/admin/complaints/${complaintId}`,
      headers: {
        authorization: `Bearer ${adminToken}`,
      },
      payload: {
        status: 'in_review',
        adminResponse: 'Estamos analisando seu caso.',
      },
    });

    expect(updateComplaint.statusCode).toBe(200);
    expect(updateComplaint.json<{ status: string }>().status).toBe('in_review');

    const myTimeline = await app.inject({
      method: 'GET',
      url: `/v1/me/complaints/${complaintId}/timeline`,
      headers: {
        authorization: `Bearer ${userToken}`,
      },
    });

    expect(myTimeline.statusCode).toBe(200);
    const timelinePayload = myTimeline.json<{
      complaint: { complaintId: string; status: string };
      timeline: Array<{ fromStatus: string | null; toStatus: string | null }>;
    }>();
    expect(timelinePayload.complaint.complaintId).toBe(complaintId);
    expect(timelinePayload.complaint.status).toBe('in_review');
    expect(timelinePayload.timeline.length).toBe(2);
    expect(timelinePayload.timeline[0].fromStatus).toBe(null);
    expect(timelinePayload.timeline[0].toStatus).toBe('open');
    expect(timelinePayload.timeline[1].fromStatus).toBe('open');
    expect(timelinePayload.timeline[1].toStatus).toBe('in_review');

    const outsiderSignIn = await app.inject({
      method: 'POST',
      url: '/v1/auth/email/sign-in',
      payload: {
        email: 'outsider@example.com',
        password: 'password-123',
      },
    });
    const outsiderToken = outsiderSignIn.json<{ accessToken: string }>().accessToken;

    const outsiderTimeline = await app.inject({
      method: 'GET',
      url: `/v1/me/complaints/${complaintId}/timeline`,
      headers: {
        authorization: `Bearer ${outsiderToken}`,
      },
    });

    expect(outsiderTimeline.statusCode).toBe(404);
  });
});
