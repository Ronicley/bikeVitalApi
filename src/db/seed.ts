import { validateEnv } from '../config/env.js';
import { createMongoConnection } from './client.js';
import { ensureIndexes } from './indexes.js';
import { seedFixedDevUser } from './seed-dev-user.js';

async function run(): Promise<void> {
  const env = validateEnv();
  const mongo = createMongoConnection(env);

  try {
    await mongo.connect();
    await ensureIndexes(mongo.db);
    const seeded = await seedFixedDevUser(mongo.db);
    console.log(`Seeded fixed development user: ${seeded.accountId} (${seeded.provider})`);
  } finally {
    await mongo.close();
  }
}

run().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : 'Unknown seed failure';
  console.error(`seed:dev failed: ${message}`);
  process.exit(1);
});
