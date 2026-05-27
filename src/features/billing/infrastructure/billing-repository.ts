import { randomUUID } from 'node:crypto';
import type { Db } from 'mongodb';
import { getCollections } from '../../../db/collections.js';
import type {
  CreatePlanInput,
  Invoice,
  InvoiceStatus,
  Subscription,
  SubscriptionPlan,
  SubscriptionStatus,
  UpdatePlanInput,
} from '../domain/billing-types.js';

function toPlan(document: {
  planId: string;
  code: string;
  name: string;
  amountCents: number;
  currency: string;
  interval: 'monthly' | 'yearly';
  isActive: boolean;
  providerCustomerId?: string;
  providerSubscriptionId?: string;
  metadata?: Record<string, unknown>;
}): SubscriptionPlan {
  return {
    planId: document.planId,
    code: document.code,
    name: document.name,
    amountCents: document.amountCents,
    currency: document.currency,
    interval: document.interval,
    isActive: document.isActive,
    providerCustomerId: document.providerCustomerId,
    providerSubscriptionId: document.providerSubscriptionId,
    metadata: document.metadata,
  };
}

function toSubscription(document: {
  subscriptionId: string;
  accountId: string;
  planId: string;
  status: SubscriptionStatus;
  currentPeriodStart: Date;
  currentPeriodEnd: Date;
  canceledAt: Date | null;
  pausedAt: Date | null;
  providerCustomerId?: string;
  providerSubscriptionId?: string;
  metadata?: Record<string, unknown>;
}): Subscription {
  return {
    subscriptionId: document.subscriptionId,
    accountId: document.accountId,
    planId: document.planId,
    status: document.status,
    currentPeriodStart: document.currentPeriodStart.toISOString(),
    currentPeriodEnd: document.currentPeriodEnd.toISOString(),
    canceledAt: document.canceledAt ? document.canceledAt.toISOString() : null,
    pausedAt: document.pausedAt ? document.pausedAt.toISOString() : null,
    providerCustomerId: document.providerCustomerId,
    providerSubscriptionId: document.providerSubscriptionId,
    metadata: document.metadata,
  };
}

function toInvoice(document: {
  invoiceId: string;
  subscriptionId: string;
  accountId: string;
  amountDueCents: number;
  amountPaidCents: number;
  currency: string;
  status: InvoiceStatus;
  dueAt: Date;
  paidAt: Date | null;
  providerInvoiceId?: string;
  metadata?: Record<string, unknown>;
}): Invoice {
  return {
    invoiceId: document.invoiceId,
    subscriptionId: document.subscriptionId,
    accountId: document.accountId,
    amountDueCents: document.amountDueCents,
    amountPaidCents: document.amountPaidCents,
    currency: document.currency,
    status: document.status,
    dueAt: document.dueAt.toISOString(),
    paidAt: document.paidAt ? document.paidAt.toISOString() : null,
    providerInvoiceId: document.providerInvoiceId,
    metadata: document.metadata,
  };
}

export interface BillingRepository {
  listPlans: () => Promise<SubscriptionPlan[]>;
  createPlan: (input: CreatePlanInput) => Promise<SubscriptionPlan>;
  updatePlan: (planId: string, input: UpdatePlanInput) => Promise<SubscriptionPlan | null>;
  listSubscriptions: () => Promise<Subscription[]>;
  getLatestSubscriptionByAccount: (accountId: string) => Promise<Subscription | null>;
  updateSubscriptionStatus: (subscriptionId: string, status: SubscriptionStatus) => Promise<Subscription | null>;
  renewSubscription: (subscriptionId: string, months?: number) => Promise<Subscription | null>;
  cancelSubscription: (subscriptionId: string) => Promise<Subscription | null>;
  listInvoices: () => Promise<Invoice[]>;
  markInvoicePaid: (invoiceId: string) => Promise<Invoice | null>;
}

export function createBillingRepository(db: Db): BillingRepository {
  const collections = getCollections(db);

  return {
    async listPlans() {
      const plans = await collections.subscriptionPlans.find({}).sort({ createdAt: -1 }).toArray();
      return plans.map(toPlan);
    },

    async createPlan(input) {
      const now = new Date();
      const planId = randomUUID();
      const payload = {
        planId,
        code: input.code,
        name: input.name,
        amountCents: input.amountCents,
        currency: input.currency,
        interval: input.interval,
        isActive: input.isActive ?? true,
        providerCustomerId: input.providerCustomerId,
        providerSubscriptionId: input.providerSubscriptionId,
        metadata: input.metadata,
        createdAt: now,
        updatedAt: now,
      };

      await collections.subscriptionPlans.insertOne(payload);
      return toPlan(payload);
    },

    async updatePlan(planId, input) {
      const now = new Date();
      await collections.subscriptionPlans.updateOne(
        { planId },
        {
          $set: {
            ...input,
            updatedAt: now,
          },
        },
      );

      const plan = await collections.subscriptionPlans.findOne({ planId });
      return plan ? toPlan(plan) : null;
    },

    async listSubscriptions() {
      const subscriptions = await collections.subscriptions.find({}).sort({ updatedAt: -1 }).toArray();
      return subscriptions.map((subscription) =>
        toSubscription(subscription as Parameters<typeof toSubscription>[0]),
      );
    },

    async getLatestSubscriptionByAccount(accountId) {
      const subscription = await collections.subscriptions
        .find({ accountId })
        .sort({ updatedAt: -1 })
        .limit(1)
        .next();

      return subscription
        ? toSubscription(subscription as Parameters<typeof toSubscription>[0])
        : null;
    },

    async updateSubscriptionStatus(subscriptionId, status) {
      const now = new Date();
      await collections.subscriptions.updateOne(
        { subscriptionId },
        {
          $set: {
            status,
            pausedAt: status === 'paused' ? now : null,
            canceledAt: status === 'canceled' ? now : null,
            updatedAt: now,
          },
        },
      );

      const subscription = await collections.subscriptions.findOne({ subscriptionId });
      return subscription
        ? toSubscription(subscription as Parameters<typeof toSubscription>[0])
        : null;
    },

    async renewSubscription(subscriptionId, months = 1) {
      const now = new Date();
      const subscription = await collections.subscriptions.findOne({ subscriptionId });
      if (!subscription) {
        return null;
      }

      const currentEnd = subscription.currentPeriodEnd ?? now;
      const base = currentEnd.getTime() > now.getTime() ? currentEnd : now;
      const renewedEnd = new Date(base);
      renewedEnd.setMonth(renewedEnd.getMonth() + Math.max(1, months));

      await collections.subscriptions.updateOne(
        { subscriptionId },
        {
          $set: {
            status: 'active',
            currentPeriodStart: now,
            currentPeriodEnd: renewedEnd,
            canceledAt: null,
            pausedAt: null,
            updatedAt: now,
          },
        },
      );

      const updated = await collections.subscriptions.findOne({ subscriptionId });
      return updated ? toSubscription(updated as Parameters<typeof toSubscription>[0]) : null;
    },

    async cancelSubscription(subscriptionId) {
      return this.updateSubscriptionStatus(subscriptionId, 'canceled');
    },

    async listInvoices() {
      const invoices = await collections.invoices.find({}).sort({ dueAt: -1 }).toArray();
      return invoices.map((invoice) => toInvoice(invoice as Parameters<typeof toInvoice>[0]));
    },

    async markInvoicePaid(invoiceId) {
      const now = new Date();
      const invoice = await collections.invoices.findOne({ invoiceId });
      if (!invoice) {
        return null;
      }

      await collections.invoices.updateOne(
        { invoiceId },
        {
          $set: {
            amountPaidCents: invoice.amountDueCents,
            status: 'paid',
            paidAt: now,
            updatedAt: now,
          },
        },
      );

      const updated = await collections.invoices.findOne({ invoiceId });
      return updated ? toInvoice(updated as Parameters<typeof toInvoice>[0]) : null;
    },
  };
}
