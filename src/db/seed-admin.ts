import { validateEnv } from '../config/env.js';
import { createMongoConnection } from './client.js';
import { ensureIndexes } from './indexes.js';
import { seedFixedAdminUser } from './seed-admin-user.js';

const DEFAULT_ADMIN_EMAIL = 'admin@bikevital.local';
const DEFAULT_ADMIN_PASSWORD = 'admin12345';
const DEFAULT_ADMIN_NAME = 'BikeVital Admin';

async function run(): Promise<void> {
  const env = validateEnv();
  const mongo = createMongoConnection(env);

  const email = process.env['ADMIN_SEED_EMAIL'] ?? DEFAULT_ADMIN_EMAIL;
  const password = process.env['ADMIN_SEED_PASSWORD'] ?? DEFAULT_ADMIN_PASSWORD;
  const name = process.env['ADMIN_SEED_NAME'] ?? DEFAULT_ADMIN_NAME;

  try {
    await mongo.connect();
    await ensureIndexes(mongo.db);
    const seeded = await seedFixedAdminUser(mongo.db, {
      email,
      password,
      name,
    });
    console.log(`Seeded admin account: ${seeded.accountId} (${seeded.email})`);
  } finally {
    await mongo.close();
  }
}

run().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : 'Unknown seed failure';
  console.error(`seed:admin failed: ${message}`);
  process.exit(1);
});
