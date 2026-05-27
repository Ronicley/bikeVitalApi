import type { Db } from 'mongodb';
import { MongoServerError } from 'mongodb';
import { getCollections, type ActivityEventDocument } from '../../../db/collections.js';

export type ActivityEventType = ActivityEventDocument['eventType'];

export interface RecordActivityEventInput {
  eventId: string;
  accountId: string;
  sessionId: string;
  eventType: ActivityEventType;
  screenName?: string;
  metadata?: Record<string, string | number | boolean | null>;
  occurredAt?: Date;
}

export interface ActiveUsersDashboardUser {
  accountId: string;
  email: string | null;
  name: string | null;
  lastActivityAt: string;
  lastEventType: ActivityEventType;
  eventCount: number;
  hasActiveSubscription: boolean;
  hasCurrentSession: boolean;
}

export interface ActiveUsersDashboardData {
  generatedAt: string;
  periodDays: number;
  kpis: {
    activeUsers: number;
    totalEvents: number;
    activeSubscribers: number;
    currentSessions: number;
  };
  trend: Array<{
    date: string;
    activeUsers: number;
    totalEvents: number;
  }>;
  users: ActiveUsersDashboardUser[];
}

export interface TelemetryService {
  recordActivityEvent: (input: RecordActivityEventInput) => Promise<{ accepted: true; duplicate: boolean }>;
  getActiveUsersDashboard: (input?: { periodDays?: number; limit?: number; now?: Date }) => Promise<ActiveUsersDashboardData>;
}

interface TelemetryServiceDependencies {
  db: Db;
}

function startOfUtcDay(date: Date): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
}

function toIsoDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function toDuplicateError(error: unknown): boolean {
  return error instanceof MongoServerError && error.code === 11000;
}

export function createTelemetryService(dependencies: TelemetryServiceDependencies): TelemetryService {
  const collections = getCollections(dependencies.db);

  return {
    async recordActivityEvent(input) {
      const receivedAt = new Date();
      const occurredAt = input.occurredAt ?? receivedAt;

      try {
        await collections.activityEvents.insertOne({
          eventId: input.eventId,
          accountId: input.accountId,
          sessionId: input.sessionId,
          eventType: input.eventType,
          screenName: input.screenName,
          metadata: input.metadata,
          occurredAt,
          receivedAt,
        });
      } catch (error) {
        if (toDuplicateError(error)) {
          return { accepted: true as const, duplicate: true };
        }

        throw error;
      }

      return { accepted: true as const, duplicate: false };
    },

    async getActiveUsersDashboard(input) {
      const now = input?.now ?? new Date();
      const periodDays = Math.max(1, Math.min(90, input?.periodDays ?? 30));
      const limit = Math.max(1, Math.min(100, input?.limit ?? 25));
      const periodStart = new Date(now.getTime() - periodDays * 24 * 60 * 60 * 1000);
      const currentSessionNow = now;

      const events = await collections.activityEvents
        .find({ receivedAt: { $gte: periodStart } })
        .sort({ receivedAt: -1 })
        .toArray();

      const activeSubscriptions = await collections.subscriptions
        .find({ status: 'active' }, { projection: { accountId: 1 } })
        .toArray();
      const currentSessions = await collections.refreshSessions
        .find(
          {
            revokedAt: null,
            expiresAt: { $gt: currentSessionNow },
          },
          { projection: { accountId: 1 } },
        )
        .toArray();
      const profiles = await collections.profiles.find({}, { projection: { accountId: 1, email: 1, name: 1 } }).toArray();

      const activeSubscriptionSet = new Set(activeSubscriptions.map((subscription) => subscription.accountId));
      const currentSessionSet = new Set(currentSessions.map((session) => session.accountId));
      const profileMap = new Map(profiles.map((profile) => [profile.accountId, profile]));

      const userMap = new Map<string, {
        accountId: string;
        lastActivityAt: Date;
        lastEventType: ActivityEventType;
        eventCount: number;
      }>();
      const trendMap = new Map<string, { eventCount: number; activeUsers: Set<string> }>();

      for (const event of events) {
        const trendKey = toIsoDate(startOfUtcDay(event.receivedAt));
        const trendEntry = trendMap.get(trendKey) ?? { eventCount: 0, activeUsers: new Set<string>() };
        trendEntry.eventCount += 1;
        trendEntry.activeUsers.add(event.accountId);
        trendMap.set(trendKey, trendEntry);

        const existing = userMap.get(event.accountId);
        if (!existing) {
          userMap.set(event.accountId, {
            accountId: event.accountId,
            lastActivityAt: event.receivedAt,
            lastEventType: event.eventType,
            eventCount: 1,
          });
          continue;
        }

        existing.eventCount += 1;
      }

      const users = Array.from(userMap.values())
        .sort((left, right) => right.lastActivityAt.getTime() - left.lastActivityAt.getTime())
        .slice(0, limit)
        .map((user) => {
          const profile = profileMap.get(user.accountId);
          return {
            accountId: user.accountId,
            email: profile?.email ?? null,
            name: profile?.name ?? null,
            lastActivityAt: user.lastActivityAt.toISOString(),
            lastEventType: user.lastEventType,
            eventCount: user.eventCount,
            hasActiveSubscription: activeSubscriptionSet.has(user.accountId),
            hasCurrentSession: currentSessionSet.has(user.accountId),
          };
        });

      const trend = Array.from({ length: periodDays }, (_, index) => {
        const day = startOfUtcDay(new Date(periodStart.getTime() + index * 24 * 60 * 60 * 1000));
        const key = toIsoDate(day);
        const value = trendMap.get(key);
        return {
          date: key,
          activeUsers: value?.activeUsers.size ?? 0,
          totalEvents: value?.eventCount ?? 0,
        };
      });

      return {
        generatedAt: now.toISOString(),
        periodDays,
        kpis: {
          activeUsers: userMap.size,
          totalEvents: events.length,
          activeSubscribers: new Set(users.filter((user) => user.hasActiveSubscription).map((user) => user.accountId)).size,
          currentSessions: new Set(users.filter((user) => user.hasCurrentSession).map((user) => user.accountId)).size,
        },
        trend,
        users,
      };
    },
  };
}