import type { FastifyInstance } from 'fastify';
import { requireAuthContext } from '../../../shared/http/auth-context.js';
import type { BillingService } from '../application/billing-service.js';

interface RegisterMySubscriptionRoutesDependencies {
  billingService: BillingService;
}

export function registerMySubscriptionRoutes(
  app: FastifyInstance,
  dependencies: RegisterMySubscriptionRoutesDependencies,
): void {
  app.get('/v1/me/subscription', { preHandler: app.requireAuth }, async (request, reply) => {
    const authContext = requireAuthContext(request);
    const subscription = await dependencies.billingService.getMySubscription(authContext.accountId);

    return reply.status(200).send({ subscription });
  });
}
