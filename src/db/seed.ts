import { validateEnv } from '../config/env.js';
import { createMongoConnection } from './client.js';
import { ensureIndexes } from './indexes.js';
import { seedFixedDevUser } from './seed-dev-user.js';
import { seedFixedAdminUser } from './seed-admin-user.js';

const DEFAULT_ADMIN_EMAIL = 'admin@bikevital.local';
const DEFAULT_ADMIN_PASSWORD = 'admin12345';
const DEFAULT_ADMIN_NAME = 'BikeVital Admin';

async function run(): Promise<void> {
  const env = validateEnv();
  const mongo = createMongoConnection(env);
  const adminEmail = process.env['ADMIN_SEED_EMAIL'] ?? DEFAULT_ADMIN_EMAIL;
  const adminPassword = process.env['ADMIN_SEED_PASSWORD'] ?? DEFAULT_ADMIN_PASSWORD;
  const adminName = process.env['ADMIN_SEED_NAME'] ?? DEFAULT_ADMIN_NAME;

  try {
    await mongo.connect();
    await ensureIndexes(mongo.db);
    const seeded = await seedFixedDevUser(mongo.db);
    const seededAdmin = await seedFixedAdminUser(mongo.db, {
      email: adminEmail,
      password: adminPassword,
      name: adminName,
    });
    console.log(`Seeded fixed development user: ${seeded.accountId} (${seeded.provider})`);
    console.log(`Seeded admin account: ${seededAdmin.accountId} (${seededAdmin.email})`);
    console.log('Admin login credentials for painel web:');
    console.log(`  email: ${adminEmail}`);
    console.log(`  password: ${adminPassword}`);
  } finally {
    await mongo.close();
  }
}

run().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : 'Unknown seed failure';
  console.error(`seed:dev failed: ${message}`);
  process.exit(1);
});
