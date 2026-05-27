import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { validationFailed, validationFieldsFromIssues } from '../../../shared/http/errors.js';
import { logValidationWarning } from '../../../shared/http/controller-logging.js';
import type { BillingService } from '../application/billing-service.js';

const createPlanSchema = z
  .object({
    code: z.string().trim().min(2).max(50),
    name: z.string().trim().min(2).max(120),
    amountCents: z.number().int().nonnegative(),
    currency: z.string().trim().length(3).transform((value) => value.toUpperCase()),
    interval: z.enum(['monthly', 'yearly']),
    isActive: z.boolean().optional(),
    providerCustomerId: z.string().trim().min(1).optional(),
    providerSubscriptionId: z.string().trim().min(1).optional(),
    metadata: z.record(z.string(), z.unknown()).optional(),
  })
  .strict();

const updatePlanSchema = createPlanSchema.partial().refine((payload) => Object.keys(payload).length > 0, {
  message: 'At least one field must be provided.',
});

const updateStatusSchema = z
  .object({
    status: z.enum(['active', 'paused', 'canceled', 'past_due']),
  })
  .strict();

interface RegisterAdminBillingRoutesDependencies {
  billingService: BillingService;
}

export function registerAdminBillingRoutes(
  app: FastifyInstance,
  dependencies: RegisterAdminBillingRoutesDependencies,
): void {
  app.get('/v1/admin/plans', { preHandler: app.requireAdmin }, async (_request, reply) => {
    const plans = await dependencies.billingService.listPlans();
    return reply.status(200).send({ plans });
  });

  app.post('/v1/admin/plans', { preHandler: app.requireAdmin }, async (request: FastifyRequest<{ Body: unknown }>, reply) => {
    const parsed = createPlanSchema.safeParse(request.body);
    if (!parsed.success) {
      logValidationWarning(request, 'adminBilling.createPlan', parsed.error.issues);
      throw validationFailed('Invalid request payload.', validationFieldsFromIssues(parsed.error.issues));
    }

    const plan = await dependencies.billingService.createPlan(parsed.data);
    return reply.status(201).send(plan);
  });

  app.patch('/v1/admin/plans/:id', { preHandler: app.requireAdmin }, async (request: FastifyRequest<{ Body: unknown; Params: { id: string } }>, reply) => {
    const parsed = updatePlanSchema.safeParse(request.body);
    if (!parsed.success) {
      logValidationWarning(request, 'adminBilling.updatePlan', parsed.error.issues);
      throw validationFailed('Invalid request payload.', validationFieldsFromIssues(parsed.error.issues));
    }

    const plan = await dependencies.billingService.updatePlan(request.params.id, parsed.data);
    return reply.status(200).send(plan);
  });

  app.get('/v1/admin/subscriptions', { preHandler: app.requireAdmin }, async (_request, reply) => {
    const subscriptions = await dependencies.billingService.listSubscriptions();
    return reply.status(200).send({ subscriptions });
  });

  app.patch('/v1/admin/subscriptions/:id/status', { preHandler: app.requireAdmin }, async (request: FastifyRequest<{ Body: unknown; Params: { id: string } }>, reply) => {
    const parsed = updateStatusSchema.safeParse(request.body);
    if (!parsed.success) {
      logValidationWarning(request, 'adminBilling.updateSubscriptionStatus', parsed.error.issues);
      throw validationFailed('Invalid request payload.', validationFieldsFromIssues(parsed.error.issues));
    }

    const subscription = await dependencies.billingService.updateSubscriptionStatus(request.params.id, parsed.data.status);
    return reply.status(200).send(subscription);
  });

  app.post('/v1/admin/subscriptions/:id/renew', { preHandler: app.requireAdmin }, async (request: FastifyRequest<{ Params: { id: string } }>, reply) => {
    const subscription = await dependencies.billingService.renewSubscription(request.params.id);
    return reply.status(200).send(subscription);
  });

  app.post('/v1/admin/subscriptions/:id/cancel', { preHandler: app.requireAdmin }, async (request: FastifyRequest<{ Params: { id: string } }>, reply) => {
    const subscription = await dependencies.billingService.cancelSubscription(request.params.id);
    return reply.status(200).send(subscription);
  });

  app.get('/v1/admin/invoices', { preHandler: app.requireAdmin }, async (_request, reply) => {
    const invoices = await dependencies.billingService.listInvoices();
    return reply.status(200).send({ invoices });
  });

  app.post('/v1/admin/invoices/:id/mark-paid', { preHandler: app.requireAdmin }, async (request: FastifyRequest<{ Params: { id: string } }>, reply) => {
    const invoice = await dependencies.billingService.markInvoicePaid(request.params.id);
    return reply.status(200).send(invoice);
  });
}
