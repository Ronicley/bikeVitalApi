import { spawnSync } from 'node:child_process';

const COMPOSE_FILE_ARGS = ['-f', 'docker-compose.dev.yml'];

const VERIFY_HEALTH_ARG = '--verify-health';
const MONGO_WAIT_TIMEOUT_MS = 60_000;
const MONGO_WAIT_INTERVAL_MS = 2_000;
const API_WAIT_TIMEOUT_MS = 60_000;
const API_WAIT_INTERVAL_MS = 2_000;

const verifyHealth = process.argv.slice(2).includes(VERIFY_HEALTH_ARG);

function runCommand(command, args, options = {}) {
  return spawnSync(command, args, {
    stdio: 'pipe',
    encoding: 'utf-8',
    ...options,
  });
}

function printOutput(result) {
  if (result.stdout) {
    process.stdout.write(result.stdout);
  }
  if (result.stderr) {
    process.stderr.write(result.stderr);
  }
}

function failWithResult(message, result) {
  console.error(message);
  if (result?.error) {
    console.error(result.error.message);
  }
  if (result) {
    printOutput(result);
  }
  process.exit(1);
}

function runStep(command, args, failureMessage, options = {}) {
  const result = runCommand(command, args, options);
  if (result.error || result.status !== 0) {
    failWithResult(failureMessage, result);
  }
  printOutput(result);
}

function sleep(ms) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

async function waitForMongoReadiness() {
  const startedAt = Date.now();

  while (Date.now() - startedAt < MONGO_WAIT_TIMEOUT_MS) {
    const pingResult = runCommand('docker', [
      'compose',
      ...COMPOSE_FILE_ARGS,
      'exec',
      '-T',
      'mongodb',
      'mongosh',
      '--quiet',
      '--eval',
      'db.adminCommand({ ping: 1 }).ok',
    ]);

    if (pingResult.status === 0 && pingResult.stdout.trim() === '1') {
      return;
    }

    await sleep(MONGO_WAIT_INTERVAL_MS);
  }

  const statusResult = runCommand('docker', ['compose', ...COMPOSE_FILE_ARGS, 'ps', 'mongodb']);
  failWithResult('MongoDB did not become ready within 60 seconds.', statusResult);
}

async function waitForHealthReadiness() {
  const startedAt = Date.now();

  while (Date.now() - startedAt < API_WAIT_TIMEOUT_MS) {
    try {
      const response = await fetch('http://localhost:9000/health', {
        signal: AbortSignal.timeout(2_000),
      });
      if (response.status === 200) {
        const body = await response.json();
        if (body?.mongo === 'ready') {
          return;
        }
      }
    } catch {
      // Ignore transient startup failures while waiting for readiness.
    }

    await sleep(API_WAIT_INTERVAL_MS);
  }

  throw new Error('/health did not report mongo: ready within 60 seconds');
}

async function main() {
  runStep(
    'docker',
    ['compose', ...COMPOSE_FILE_ARGS, 'up', '-d', 'mongodb'],
    'Failed to start MongoDB service via Docker Compose.',
  );
  await waitForMongoReadiness();

  runStep(process.execPath, ['node_modules/typescript/bin/tsc'], 'Build failed while preparing dev:docker startup.');
  runStep(
    process.execPath,
    ['dist/src/db/seed.js'],
    'Seeding failed during dev:docker startup.',
    {
      env: {
        ...process.env,
        NODE_ENV: process.env.NODE_ENV ?? 'development',
        LOG_LEVEL: process.env.LOG_LEVEL ?? 'debug',
        MONGODB_URI: process.env.MONGODB_URI ?? 'mongodb://localhost:27018',
        MONGODB_DATABASE: process.env.MONGODB_DATABASE ?? 'bikevital_dev',
        JWT_SECRET:
          process.env.JWT_SECRET ?? 'replace-this-with-a-strong-random-secret-at-least-32-chars',
        JWT_ISSUER: process.env.JWT_ISSUER ?? 'bikevital-local',
        JWT_AUDIENCE: process.env.JWT_AUDIENCE ?? 'bikevital-local',
      },
    },
  );
  runStep(
    'docker',
    ['compose', ...COMPOSE_FILE_ARGS, 'up', '--build', '-d', 'api'],
    'Failed to start API service via Docker Compose.',
  );

  if (verifyHealth) {
    try {
      await waitForHealthReadiness();
      console.log('Health verification passed: /health is ready.');
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown health verification error';
      console.error(message);
      process.exit(1);
    }
  }
}

main().catch((error) => {
  const message = error instanceof Error ? error.message : 'Unknown dev:docker startup error';
  console.error(message);
  process.exit(1);
});
