import type { Db } from 'mongodb';
import { notFound } from '../../../shared/http/errors.js';
import type {
  CreatePlanInput,
  Invoice,
  Subscription,
  SubscriptionPlan,
  SubscriptionStatus,
  UpdatePlanInput,
} from '../domain/billing-types.js';
import { createBillingRepository } from '../infrastructure/billing-repository.js';

export interface BillingService {
  listPlans: () => Promise<SubscriptionPlan[]>;
  createPlan: (input: CreatePlanInput) => Promise<SubscriptionPlan>;
  updatePlan: (planId: string, input: UpdatePlanInput) => Promise<SubscriptionPlan | null>;
  listSubscriptions: () => Promise<Subscription[]>;
  updateSubscriptionStatus: (subscriptionId: string, status: SubscriptionStatus) => Promise<Subscription>;
  renewSubscription: (subscriptionId: string) => Promise<Subscription>;
  cancelSubscription: (subscriptionId: string) => Promise<Subscription>;
  listInvoices: () => Promise<Invoice[]>;
  markInvoicePaid: (invoiceId: string) => Promise<Invoice>;
  getMySubscription: (accountId: string) => Promise<Subscription | null>;
}

interface BillingServiceDependencies {
  db: Db;
}

export function createBillingService(dependencies: BillingServiceDependencies): BillingService {
  const repository = createBillingRepository(dependencies.db);

  return {
    listPlans() {
      return repository.listPlans();
    },

    createPlan(input) {
      return repository.createPlan(input);
    },

    updatePlan(planId, input) {
      return repository.updatePlan(planId, input);
    },

    listSubscriptions() {
      return repository.listSubscriptions();
    },

    async updateSubscriptionStatus(subscriptionId, status) {
      const subscription = await repository.updateSubscriptionStatus(subscriptionId, status);
      if (!subscription) {
        throw notFound('Subscription not found.');
      }

      return subscription;
    },

    async renewSubscription(subscriptionId) {
      const subscription = await repository.renewSubscription(subscriptionId);
      if (!subscription) {
        throw notFound('Subscription not found.');
      }

      return subscription;
    },

    async cancelSubscription(subscriptionId) {
      const subscription = await repository.cancelSubscription(subscriptionId);
      if (!subscription) {
        throw notFound('Subscription not found.');
      }

      return subscription;
    },

    listInvoices() {
      return repository.listInvoices();
    },

    async markInvoicePaid(invoiceId) {
      const invoice = await repository.markInvoicePaid(invoiceId);
      if (!invoice) {
        throw notFound('Invoice not found.');
      }

      return invoice;
    },

    getMySubscription(accountId) {
      return repository.getLatestSubscriptionByAccount(accountId);
    },
  };
}
