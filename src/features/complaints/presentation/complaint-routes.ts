import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { requireAuthContext } from '../../../shared/http/auth-context.js';
import { validationFailed, validationFieldsFromIssues } from '../../../shared/http/errors.js';
import { logValidationWarning } from '../../../shared/http/controller-logging.js';
import type { ComplaintService } from '../application/complaint-service.js';

const createComplaintSchema = z
  .object({
    subject: z.string().trim().min(3).max(120),
    message: z.string().trim().min(10).max(5000),
  })
  .strict();

const adminUpdateComplaintSchema = z
  .object({
    status: z.enum(['open', 'in_review', 'resolved', 'rejected']).optional(),
    adminResponse: z.string().trim().min(3).max(5000).optional(),
    note: z.string().trim().min(3).max(500).optional(),
  })
  .strict()
  .refine((payload) => Object.keys(payload).length > 0, {
    message: 'At least one field must be provided.',
  });

interface RegisterComplaintRoutesDependencies {
  complaintService: ComplaintService;
}

export function registerComplaintRoutes(
  app: FastifyInstance,
  dependencies: RegisterComplaintRoutesDependencies,
): void {
  app.post('/v1/me/complaints', { preHandler: app.requireAuth }, async (request: FastifyRequest<{ Body: unknown }>, reply) => {
    const authContext = requireAuthContext(request);
    const parsed = createComplaintSchema.safeParse(request.body);

    if (!parsed.success) {
      logValidationWarning(request, 'complaints.create', parsed.error.issues);
      throw validationFailed('Invalid request payload.', validationFieldsFromIssues(parsed.error.issues));
    }

    const complaint = await dependencies.complaintService.createMyComplaint(
      authContext.accountId,
      parsed.data.subject,
      parsed.data.message,
    );

    return reply.status(201).send(complaint);
  });

  app.get('/v1/me/complaints', { preHandler: app.requireAuth }, async (request, reply) => {
    const authContext = requireAuthContext(request);
    const complaints = await dependencies.complaintService.listMyComplaints(authContext.accountId);
    return reply.status(200).send({ complaints });
  });

  app.get('/v1/me/complaints/:id/timeline', { preHandler: app.requireAuth }, async (request: FastifyRequest<{ Params: { id: string } }>, reply) => {
    const authContext = requireAuthContext(request);
    const progress = await dependencies.complaintService.getMyComplaintProgress(authContext.accountId, request.params.id);
    return reply.status(200).send(progress);
  });

  app.get('/v1/admin/complaints', { preHandler: app.requireAdmin }, async (_request, reply) => {
    const complaints = await dependencies.complaintService.listComplaints();
    return reply.status(200).send({ complaints });
  });

  app.patch('/v1/admin/complaints/:id', { preHandler: app.requireAdmin }, async (request: FastifyRequest<{ Body: unknown; Params: { id: string } }>, reply) => {
    const authContext = requireAuthContext(request);
    const parsed = adminUpdateComplaintSchema.safeParse(request.body);

    if (!parsed.success) {
      logValidationWarning(request, 'complaints.adminUpdate', parsed.error.issues);
      throw validationFailed('Invalid request payload.', validationFieldsFromIssues(parsed.error.issues));
    }

    const complaint = await dependencies.complaintService.updateComplaintAsAdmin({
      complaintId: request.params.id,
      adminAccountId: authContext.accountId,
      status: parsed.data.status,
      adminResponse: parsed.data.adminResponse,
      note: parsed.data.note,
    });

    return reply.status(200).send(complaint);
  });
}
