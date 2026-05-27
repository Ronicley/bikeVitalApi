import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../../src/app.js';
import { createMongoConnection } from '../../src/db/client.js';
import { getCollections } from '../../src/db/collections.js';
import { ensureIndexes } from '../../src/db/indexes.js';
import { createTokenService } from '../../src/features/auth/application/token-service.js';
import type { BikeSetupState } from '../../src/features/bikes/domain/bike-types.js';

const MONGODB_URI = process.env['MONGODB_URI'] ?? 'mongodb://localhost:27018';
const MONGODB_DATABASE = process.env['MONGODB_DATABASE'] ?? `bikevital_integration_bikes_${Date.now()}`;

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
};

const validBikePayload = {
  name: 'Trail Bike',
  type: 'mtb',
  components: [{ name: 'Chain', intervalHours: 40, initialUsageHours: 0 }],
};

async function signInDev(app: ReturnType<typeof buildApp>): Promise<string> {
  const signInResponse = await app.inject({
    method: 'POST',
    url: '/v1/auth/dev/sign-in',
  });

  expect(signInResponse.statusCode).toBe(200);
  return signInResponse.json<{ accessToken: string }>().accessToken;
}

async function issueAccessToken(accountId: string): Promise<string> {
  const tokenService = createTokenService(env);
  const issued = await tokenService.issueAccessToken({
    accountId,
    sessionId: `session-${accountId}`,
    provider: 'dev',
    role: 'user',
  });
  return issued.token;
}

describe('bike routes', () => {
  beforeAll(async () => {
    await mongo.connect();
    await ensureIndexes(mongo.db);
  });

  beforeEach(async () => {
    await getCollections(mongo.db).bikeSetups.deleteMany({});
  });

  afterAll(async () => {
    await mongo.db.dropDatabase();
    await mongo.close();
  });

  it('rejects GET /v1/bikes without a bearer token', async () => {
    const app = buildApp({ checkMongoReadiness: mongo.checkReadiness, db: mongo.db, env });

    const response = await app.inject({ method: 'GET', url: '/v1/bikes' });

    expect(response.statusCode).toBe(401);
    expect(response.json()).toEqual({ error: { code: 'unauthorized', message: 'Unauthorized.' } });
  });

  it('returns 415 for unsupported request media types', async () => {
    const app = buildApp({ checkMongoReadiness: mongo.checkReadiness, db: mongo.db, env });

    const response = await app.inject({
      method: 'POST',
      url: '/v1/bikes',
      headers: { 'content-type': 'application/xml' },
      payload: '<bike />',
    });

    expect(response.statusCode).toBe(415);
    expect(response.json()).toMatchObject({
      error: {
        code: 'unsupported_media_type',
      },
    });
  });

  it('returns an empty setup for a new account', async () => {
    const app = buildApp({ checkMongoReadiness: mongo.checkReadiness, db: mongo.db, env });
    const accessToken = await signInDev(app);

    const response = await app.inject({
      method: 'GET',
      url: '/v1/bikes',
      headers: { authorization: `Bearer ${accessToken}` },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ activeBikeId: null, bikes: [] });
  });

  it('creates a bike and returns the canonical setup', async () => {
    const app = buildApp({ checkMongoReadiness: mongo.checkReadiness, db: mongo.db, env });
    const accessToken = await signInDev(app);

    const response = await app.inject({
      method: 'POST',
      url: '/v1/bikes',
      headers: { authorization: `Bearer ${accessToken}` },
      payload: validBikePayload,
    });

    const body = response.json<BikeSetupState>();
    expect(response.statusCode).toBe(201);
    expect(body.bikes).toHaveLength(1);
    expect(body.bikes[0]).toMatchObject({ name: 'Trail Bike', type: 'mtb', archivedAt: null });
    expect(body.activeBikeId).toBe(body.bikes[0]?.id);
  });

  it('rejects invalid and mass-assignment create payloads', async () => {
    const app = buildApp({ checkMongoReadiness: mongo.checkReadiness, db: mongo.db, env });
    const accessToken = await signInDev(app);

    const missingName = await app.inject({
      method: 'POST',
      url: '/v1/bikes',
      headers: { authorization: `Bearer ${accessToken}` },
      payload: { type: 'mtb' },
    });
    expect(missingName.statusCode).toBe(400);
    expect(missingName.json<{ error: { code: string } }>().error.code).toBe('validation_failed');

    const invalidType = await app.inject({
      method: 'POST',
      url: '/v1/bikes',
      headers: { authorization: `Bearer ${accessToken}` },
      payload: { name: 'Bad Bike', type: 'city' },
    });
    expect(invalidType.statusCode).toBe(400);

    const extraField = await app.inject({
      method: 'POST',
      url: '/v1/bikes',
      headers: { authorization: `Bearer ${accessToken}` },
      payload: { ...validBikePayload, accountId: 'attacker-account' },
    });
    expect(extraField.statusCode).toBe(400);
    expect(extraField.json()).toMatchObject({ error: { fields: { accountId: 'Unrecognized field.' } } });
  });

  it('updates bike name and preserves component service events when component id is submitted', async () => {
    const app = buildApp({ checkMongoReadiness: mongo.checkReadiness, db: mongo.db, env });
    const accessToken = await signInDev(app);

    const createResponse = await app.inject({
      method: 'POST',
      url: '/v1/bikes',
      headers: { authorization: `Bearer ${accessToken}` },
      payload: validBikePayload,
    });
    const created = createResponse.json<BikeSetupState>();
    const bike = created.bikes[0]!;
    const component = bike.components[0]!;
    const serviceEvent = {
      id: 'service-1',
      bikeId: bike.id,
      bikeNameSnapshot: bike.name,
      componentId: component.id,
      componentNameSnapshot: component.name,
      serviceDate: '2026-05-26',
      createdAt: '2026-05-26T00:00:00.000Z',
      snapshot: {
        intervalHours: 40,
        usedBeforeHours: 10,
        usedAfterHours: 0,
        remainingBeforeHours: 30,
        remainingAfterHours: 40,
        statusAtRegistration: 'ok',
      },
    };

    const storedSetup = await getCollections(mongo.db).bikeSetups.findOne({ accountId: 'dev-account-local' });
    const bikesWithServiceEvent = (storedSetup?.bikes as BikeSetupState['bikes']).map((storedBike) =>
      storedBike.id === bike.id
        ? {
            ...storedBike,
            components: storedBike.components.map((storedComponent) =>
              storedComponent.id === component.id
                ? { ...storedComponent, serviceEvents: [serviceEvent], lastServiceAt: serviceEvent.serviceDate }
                : storedComponent,
            ),
          }
        : storedBike,
    );
    await getCollections(mongo.db).bikeSetups.updateOne(
      { accountId: 'dev-account-local' },
      { $set: { bikes: bikesWithServiceEvent } },
    );

    const response = await app.inject({
      method: 'PATCH',
      url: `/v1/bikes/${bike.id}`,
      headers: { authorization: `Bearer ${accessToken}` },
      payload: {
        name: 'Updated Trail Bike',
        components: [{ id: component.id, name: 'Updated Chain', intervalHours: 45, initialUsageHours: 2 }],
      },
    });

    const body = response.json<BikeSetupState>();
    expect(response.statusCode).toBe(200);
    expect(body.bikes[0]).toMatchObject({ name: 'Updated Trail Bike' });
    expect(body.bikes[0]?.components[0]).toMatchObject({
      name: 'Updated Chain',
      serviceEvents: [serviceEvent],
      lastServiceAt: serviceEvent.serviceDate,
    });
  });

  it('archives, restores, selects, and deletes bikes with canonical setup responses', async () => {
    const app = buildApp({ checkMongoReadiness: mongo.checkReadiness, db: mongo.db, env });
    const accessToken = await signInDev(app);

    const first = await app.inject({
      method: 'POST',
      url: '/v1/bikes',
      headers: { authorization: `Bearer ${accessToken}` },
      payload: { ...validBikePayload, name: 'First Bike' },
    });
    const second = await app.inject({
      method: 'POST',
      url: '/v1/bikes',
      headers: { authorization: `Bearer ${accessToken}` },
      payload: { ...validBikePayload, name: 'Second Bike' },
    });
    const firstBikeId = first.json<BikeSetupState>().bikes[0]!.id;
    const secondBikeId = second.json<BikeSetupState>().bikes[1]!.id;

    const selectResponse = await app.inject({
      method: 'POST',
      url: `/v1/bikes/${firstBikeId}/select`,
      headers: { authorization: `Bearer ${accessToken}` },
    });
    expect(selectResponse.statusCode).toBe(200);
    expect(selectResponse.json<BikeSetupState>().activeBikeId).toBe(firstBikeId);

    const deleteActive = await app.inject({
      method: 'DELETE',
      url: `/v1/bikes/${firstBikeId}`,
      headers: { authorization: `Bearer ${accessToken}` },
    });
    expect(deleteActive.statusCode).toBe(409);

    const archiveResponse = await app.inject({
      method: 'POST',
      url: `/v1/bikes/${firstBikeId}/archive`,
      headers: { authorization: `Bearer ${accessToken}` },
    });
    const archived = archiveResponse.json<BikeSetupState>();
    expect(archiveResponse.statusCode).toBe(200);
    expect(archived.bikes.find((bike) => bike.id === firstBikeId)?.archivedAt).toEqual(expect.any(String));
    expect(archived.activeBikeId).toBe(secondBikeId);

    const restoreResponse = await app.inject({
      method: 'POST',
      url: `/v1/bikes/${firstBikeId}/restore`,
      headers: { authorization: `Bearer ${accessToken}` },
    });
    expect(restoreResponse.statusCode).toBe(200);
    expect(restoreResponse.json<BikeSetupState>().bikes.find((bike) => bike.id === firstBikeId)?.archivedAt).toBeNull();

    await app.inject({
      method: 'POST',
      url: `/v1/bikes/${firstBikeId}/archive`,
      headers: { authorization: `Bearer ${accessToken}` },
    });
    const deleteArchived = await app.inject({
      method: 'DELETE',
      url: `/v1/bikes/${firstBikeId}`,
      headers: { authorization: `Bearer ${accessToken}` },
    });
    expect(deleteArchived.statusCode).toBe(200);
    expect(deleteArchived.json<BikeSetupState>().bikes.map((bike) => bike.id)).not.toContain(firstBikeId);
  });

  it('keeps bike setup data isolated between accounts', async () => {
    const app = buildApp({ checkMongoReadiness: mongo.checkReadiness, db: mongo.db, env });
    const accountAToken = await issueAccessToken('account-a');
    const accountBToken = await issueAccessToken('account-b');

    await app.inject({
      method: 'POST',
      url: '/v1/bikes',
      headers: { authorization: `Bearer ${accountAToken}` },
      payload: { ...validBikePayload, name: 'Account A Bike' },
    });
    await app.inject({
      method: 'POST',
      url: '/v1/bikes',
      headers: { authorization: `Bearer ${accountBToken}` },
      payload: { ...validBikePayload, name: 'Account B Bike' },
    });

    const accountAResponse = await app.inject({
      method: 'GET',
      url: '/v1/bikes',
      headers: { authorization: `Bearer ${accountAToken}` },
    });
    const accountBResponse = await app.inject({
      method: 'GET',
      url: '/v1/bikes',
      headers: { authorization: `Bearer ${accountBToken}` },
    });

    expect(accountAResponse.json<BikeSetupState>().bikes.map((bike) => bike.name)).toEqual(['Account A Bike']);
    expect(accountBResponse.json<BikeSetupState>().bikes.map((bike) => bike.name)).toEqual(['Account B Bike']);
  });
});