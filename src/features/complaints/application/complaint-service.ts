import type { Db } from 'mongodb';
import { forbidden, notFound } from '../../../shared/http/errors.js';
import type { ComplaintProgress, ComplaintStatus } from '../domain/complaint-types.js';
import { createComplaintRepository } from '../infrastructure/complaint-repository.js';

export interface ComplaintService {
  createMyComplaint: (accountId: string, subject: string, message: string) => Promise<Awaited<ReturnType<ReturnType<typeof createComplaintRepository>['createComplaint']>>>;
  listMyComplaints: (accountId: string) => Promise<Awaited<ReturnType<ReturnType<typeof createComplaintRepository>['listMyComplaints']>>>;
  getMyComplaintProgress: (accountId: string, complaintId: string) => Promise<ComplaintProgress>;
  listComplaints: () => Promise<Awaited<ReturnType<ReturnType<typeof createComplaintRepository>['listComplaints']>>>;
  updateComplaintAsAdmin: (input: {
    complaintId: string;
    adminAccountId: string;
    status?: ComplaintStatus;
    adminResponse?: string;
    note?: string;
  }) => Promise<Awaited<ReturnType<ReturnType<typeof createComplaintRepository>['updateComplaint']>>>;
}

interface ComplaintServiceDependencies {
  db: Db;
}

export function createComplaintService(dependencies: ComplaintServiceDependencies): ComplaintService {
  const repository = createComplaintRepository(dependencies.db);

  return {
    createMyComplaint(accountId, subject, message) {
      return repository.createComplaint(accountId, subject, message);
    },

    listMyComplaints(accountId) {
      return repository.listMyComplaints(accountId);
    },

    async getMyComplaintProgress(accountId, complaintId) {
      const complaint = await repository.getComplaintById(complaintId);
      if (!complaint || complaint.accountId !== accountId) {
        throw notFound('Complaint not found.');
      }

      const timeline = await repository.listComplaintAuditTrail(complaintId);
      return {
        complaint,
        timeline: timeline.map((event) => ({
          changedAt: event.createdAt,
          fromStatus: event.fromStatus as ComplaintStatus | null,
          toStatus: event.toStatus as ComplaintStatus | null,
        })),
      };
    },

    listComplaints() {
      return repository.listComplaints();
    },

    async updateComplaintAsAdmin(input) {
      const current = await repository.getComplaintById(input.complaintId);
      if (!current) {
        throw notFound('Complaint not found.');
      }

      if (current.status === 'resolved' || current.status === 'rejected') {
        if (typeof input.status !== 'undefined' && input.status !== current.status) {
          throw forbidden('Finalized complaints cannot change status.');
        }
      }

      const updated = await repository.updateComplaint({
        complaintId: input.complaintId,
        status: input.status,
        adminResponse: input.adminResponse,
        actorAccountId: input.adminAccountId,
        actorRole: 'admin',
        action: 'admin_update',
        note: input.note,
      });

      if (!updated) {
        throw notFound('Complaint not found.');
      }

      return updated;
    },
  };
}
