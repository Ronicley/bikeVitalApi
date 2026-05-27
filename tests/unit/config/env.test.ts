import { describe, expect, it } from 'vitest';
import { validateEnv } from '../../../src/config/env.js';

const baseEnv = {
  PORT: '3000',
  MONGODB_URI: 'mongodb://localhost:27017',
  MONGODB_DATABASE: 'bikevital_test',
  JWT_SECRET: 'this-is-a-test-secret-that-has-more-than-thirty-two-chars',
  JWT_ISSUER: 'bikevital-api',
  JWT_AUDIENCE: 'bikevital-mobile',
};

describe('validateEnv log level', () => {
  it('defaults test logs to silent', () => {
    const env = validateEnv({
      ...baseEnv,
      NODE_ENV: 'test',
    });

    expect(env.LOG_LEVEL).toBe('silent');
  });

  it('defaults development logs to info', () => {
    const env = validateEnv({
      ...baseEnv,
      NODE_ENV: 'development',
    });

    expect(env.LOG_LEVEL).toBe('info');
  });

  it('accepts explicit debug logs', () => {
    const env = validateEnv({
      ...baseEnv,
      NODE_ENV: 'development',
      LOG_LEVEL: 'debug',
    });

    expect(env.LOG_LEVEL).toBe('debug');
  });

  it('normalizes log and warning aliases', () => {
    const logEnv = validateEnv({
      ...baseEnv,
      NODE_ENV: 'development',
      LOG_LEVEL: 'log',
    });
    const warningEnv = validateEnv({
      ...baseEnv,
      NODE_ENV: 'development',
      LOG_LEVEL: 'warning',
    });

    expect(logEnv.LOG_LEVEL).toBe('info');
    expect(warningEnv.LOG_LEVEL).toBe('warn');
  });

  it('rejects invalid log levels', () => {
    expect(() =>
      validateEnv({
        ...baseEnv,
        NODE_ENV: 'development',
        LOG_LEVEL: 'verbose',
      }),
    ).toThrow(/LOG_LEVEL/);
  });
});