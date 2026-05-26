import { validateEnv } from './config/env.js';
import { buildApp } from './app.js';
import { createMongoConnection } from './db/client.js';
import { ensureIndexes } from './db/indexes.js';

// Validate environment on startup — throws and exits before listen() if invalid
// or if D-08 OAuth guard fails outside local/test.
const env = validateEnv();
const mongo = createMongoConnection(env);

const app = buildApp({
  checkMongoReadiness: mongo.checkReadiness,
  db: mongo.db,
  env,
});

async function start(): Promise<void> {
  try {
    await mongo.connect();
    await ensureIndexes(mongo.db);
    await app.listen({ port: env.PORT, host: '0.0.0.0' });
  } catch (err) {
    app.log.error(err);
    process.exit(1);
  }
}

async function shutdown(signal: string): Promise<void> {
  app.log.info(`Received ${signal} — shutting down gracefully`);
  try {
    await app.close();
    await mongo.close();
    process.exit(0);
  } catch (err) {
    app.log.error({ err }, 'Error during shutdown');
    process.exit(1);
  }
}

process.on('SIGTERM', () => {
  void shutdown('SIGTERM');
});

process.on('SIGINT', () => {
  void shutdown('SIGINT');
});

void start();
