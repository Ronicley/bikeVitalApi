import { z } from 'zod';

const nodeEnvSchema = z
  .enum(['development', 'test', 'production'])
  .default('production');

const logLevels = ['silent', 'debug', 'info', 'warn', 'error', 'fatal'] as const;

export type LogLevel = (typeof logLevels)[number];

function normalizeLogLevel(value: unknown): unknown {
  if (typeof value !== 'string') {
    return value;
  }

  const normalized = value.trim().toLowerCase();

  if (normalized === '') {
    return undefined;
  }

  if (normalized === 'log') {
    return 'info';
  }

  if (normalized === 'warning') {
    return 'warn';
  }

  return normalized;
}

const logLevelSchema = z.preprocess(
  normalizeLogLevel,
  z.enum(logLevels).optional(),
);

function defaultLogLevel(nodeEnv: z.infer<typeof nodeEnvSchema>): LogLevel {
  return nodeEnv === 'test' ? 'silent' : 'info';
}

export function resolveLogLevel(source: NodeJS.ProcessEnv = process.env): LogLevel {
  const nodeEnvResult = nodeEnvSchema.safeParse(source.NODE_ENV);
  const nodeEnv = nodeEnvResult.success ? nodeEnvResult.data : 'production';
  const logLevelResult = logLevelSchema.safeParse(source.LOG_LEVEL);

  if (!logLevelResult.success) {
    throw new Error(
      `Invalid LOG_LEVEL. Expected one of: ${[...logLevels, 'log', 'warning'].join(', ')}.`,
    );
  }

  return logLevelResult.data ?? defaultLogLevel(nodeEnv);
}

const envSchema = z.object({
  NODE_ENV: nodeEnvSchema,
  LOG_LEVEL: logLevelSchema,
  PORT: z.coerce.number().int().min(1).max(65535).default(9000),

  // MongoDB
  MONGODB_URI: z.string().min(1),
  MONGODB_DATABASE: z.string().min(1),

  // JWT
  JWT_SECRET: z.string().min(32),
  JWT_ISSUER: z.string().min(1),
  JWT_AUDIENCE: z.string().min(1),

  // CORS
  ADMIN_FRONTEND_ORIGINS: z.string().trim().optional(),

  // Google OAuth (required outside local/test — see D-08 guard below)
  GOOGLE_CLIENT_ID: z.string().trim().optional(),

  // Apple OAuth (required outside local/test — see D-08 guard below)
  APPLE_CLIENT_ID: z.string().trim().optional(),
  APPLE_TEAM_ID: z.string().trim().optional(),
  APPLE_KEY_ID: z.string().trim().optional(),
  APPLE_PRIVATE_KEY: z.string().trim().optional(),
}).transform((env) => ({
  ...env,
  LOG_LEVEL: env.LOG_LEVEL ?? defaultLogLevel(env.NODE_ENV),
}));

export type Env = z.infer<typeof envSchema>;

/**
 * D-08: Outside local development and test environments, missing Google or
 * Apple OAuth credentials must cause startup to fail rather than allowing a
 * partially configured server to run.
 */
function enforceOAuthCredentials(env: Env): void {
  if (env.NODE_ENV === 'development' || env.NODE_ENV === 'test') {
    return;
  }

  const missing: string[] = [];

  if (!env.GOOGLE_CLIENT_ID) missing.push('GOOGLE_CLIENT_ID');
  if (!env.APPLE_CLIENT_ID) missing.push('APPLE_CLIENT_ID');
  if (!env.APPLE_TEAM_ID) missing.push('APPLE_TEAM_ID');
  if (!env.APPLE_KEY_ID) missing.push('APPLE_KEY_ID');
  if (!env.APPLE_PRIVATE_KEY) missing.push('APPLE_PRIVATE_KEY');

  if (missing.length > 0) {
    throw new Error(
      `[D-08] Missing required OAuth credentials for non-local startup: ${missing.join(', ')}. ` +
        `Set these environment variables or run with NODE_ENV=development.`,
    );
  }
}

/**
 * Validate and return typed environment variables.
 * Throws on missing or invalid values, and enforces D-08 outside local/test.
 */
export function validateEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const result = envSchema.safeParse(source);

  if (!result.success) {
    const formatted = result.error.issues
      .map((i) => `  ${i.path.join('.')}: ${i.message}`)
      .join('\n');
    throw new Error(`Environment validation failed:\n${formatted}`);
  }

  enforceOAuthCredentials(result.data);

  return result.data;
}
