/**
 * Health service — dependency-injected Mongo readiness check.
 *
 * The readiness function is injected so that:
 *   - Plan 03 tests can pass a mock that resolves immediately.
 *   - Plan 04 can wire the real MongoClient ping without changing this module.
 */

export interface HealthDependencies {
  checkMongoReadiness: () => Promise<boolean>;
}

export interface HealthStatus {
  status: 'ok' | 'unhealthy';
  mongo: 'ready' | 'not-ready';
}

export function createHealthService(deps: HealthDependencies) {
  return {
    async check(): Promise<HealthStatus> {
      try {
        const mongoReady = await deps.checkMongoReadiness();
        if (mongoReady) {
          return { status: 'ok', mongo: 'ready' };
        }
        return { status: 'unhealthy', mongo: 'not-ready' };
      } catch {
        return { status: 'unhealthy', mongo: 'not-ready' };
      }
    },
  };
}
