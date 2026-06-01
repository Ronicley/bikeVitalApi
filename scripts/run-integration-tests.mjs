import { spawnSync } from 'node:child_process';
import path from 'node:path';

const COMPOSE_FILE_ARGS = ['-f', 'docker-compose.dev.yml'];

const MONGO_WAIT_TIMEOUT_MS = 60_000;
const MONGO_WAIT_INTERVAL_MS = 2_000;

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
  if (result) {
    printOutput(result);
  }
  process.exit(1);
}

function sleep(ms) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    // Busy wait avoids adding async timing complexity in this bootstrap script.
  }
}

function ensureDockerMongoRunning() {
  const upResult = runCommand('docker', ['compose', ...COMPOSE_FILE_ARGS, 'up', '-d', 'mongodb']);
  if (upResult.error) {
    failWithResult(
      'Failed to execute Docker. Ensure Docker Desktop is installed and running before integration tests.',
      upResult,
    );
  }
  if (upResult.status !== 0) {
    failWithResult(
      'Failed to start MongoDB container with docker compose up -d mongodb.',
      upResult,
    );
  }
  printOutput(upResult);
}

function waitForMongoReadiness() {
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

    sleep(MONGO_WAIT_INTERVAL_MS);
  }

  const statusResult = runCommand('docker', ['compose', ...COMPOSE_FILE_ARGS, 'ps', 'mongodb']);
  failWithResult(
    'MongoDB did not become ready within 60 seconds. Check docker compose status/logs.',
    statusResult,
  );
}

function runVitest() {
  const forwardedArgs = process.argv.slice(2);
  const vitestArgs = ['run'];

  if (forwardedArgs.length > 0) {
    vitestArgs.push(...forwardedArgs);
  } else {
    vitestArgs.push('tests/integration');
  }

  const vitestEntrypoint = path.resolve('node_modules', 'vitest', 'vitest.mjs');
  const vitestResult = runCommand(process.execPath, [vitestEntrypoint, ...vitestArgs], {
    stdio: 'inherit',
  });
  if (vitestResult.error) {
    failWithResult('Failed to execute Vitest via npm exec.', vitestResult);
  }

  process.exit(vitestResult.status ?? 1);
}

ensureDockerMongoRunning();
waitForMongoReadiness();
runVitest();