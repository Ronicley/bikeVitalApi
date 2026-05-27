export type BillingInterval = 'monthly' | 'yearly';
export type SubscriptionStatus = 'active' | 'paused' | 'canceled' | 'past_due';
export type InvoiceStatus = 'open' | 'paid' | 'void';

export interface SubscriptionPlan {
  planId: string;
  code: string;
  name: string;
  amountCents: number;
  currency: string;
  interval: BillingInterval;
  isActive: boolean;
  providerCustomerId?: string;
  providerSubscriptionId?: string;
  metadata?: Record<string, unknown>;
}

export interface Subscription {
  subscriptionId: string;
  accountId: string;
  planId: string;
  status: SubscriptionStatus;
  currentPeriodStart: string;
  currentPeriodEnd: string;
  canceledAt: string | null;
  pausedAt: string | null;
  providerCustomerId?: string;
  providerSubscriptionId?: string;
  metadata?: Record<string, unknown>;
}

export interface Invoice {
  invoiceId: string;
  subscriptionId: string;
  accountId: string;
  amountDueCents: number;
  amountPaidCents: number;
  currency: string;
  status: InvoiceStatus;
  dueAt: string;
  paidAt: string | null;
  providerInvoiceId?: string;
  metadata?: Record<string, unknown>;
}

export interface CreatePlanInput {
  code: string;
  name: string;
  amountCents: number;
  currency: string;
  interval: BillingInterval;
  isActive?: boolean;
  providerCustomerId?: string;
  providerSubscriptionId?: string;
  metadata?: Record<string, unknown>;
}

export interface UpdatePlanInput {
  name?: string;
  amountCents?: number;
  currency?: string;
  interval?: BillingInterval;
  isActive?: boolean;
  providerCustomerId?: string;
  providerSubscriptionId?: string;
  metadata?: Record<string, unknown>;
}
