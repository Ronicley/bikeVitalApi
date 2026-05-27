import { randomUUID } from 'node:crypto';
import type { Db } from 'mongodb';
import { getCollections } from '../../../db/collections.js';
import type { Complaint, ComplaintAuditEvent, ComplaintStatus } from '../domain/complaint-types.js';

function toComplaint(document: {
  complaintId: string;
  accountId: string;
  subject: string;
  message: string;
  status: ComplaintStatus;
  adminResponse?: string;
  createdAt: Date;
  updatedAt: Date;
}): Complaint {
  return {
    complaintId: document.complaintId,
    accountId: document.accountId,
    subject: document.subject,
    message: document.message,
    status: document.status,
    adminResponse: document.adminResponse,
    createdAt: document.createdAt.toISOString(),
    updatedAt: document.updatedAt.toISOString(),
  };
}

function toAuditEvent(document: {
  auditId: string;
  complaintId: string;
  actorAccountId: string;
  actorRole: 'user' | 'admin';
  action: string;
  fromStatus: string | null;
  toStatus: string | null;
  note?: string;
  createdAt: Date;
}): ComplaintAuditEvent {
  return {
    auditId: document.auditId,
    complaintId: document.complaintId,
    actorAccountId: document.actorAccountId,
    actorRole: document.actorRole,
    action: document.action,
    fromStatus: document.fromStatus,
    toStatus: document.toStatus,
    note: document.note,
    createdAt: document.createdAt.toISOString(),
  };
}

export interface ComplaintRepository {
  createComplaint: (accountId: string, subject: string, message: string) => Promise<Complaint>;
  listMyComplaints: (accountId: string) => Promise<Complaint[]>;
  listComplaints: () => Promise<Complaint[]>;
  getComplaintById: (complaintId: string) => Promise<Complaint | null>;
  updateComplaint: (input: {
    complaintId: string;
    status?: ComplaintStatus;
    adminResponse?: string;
    actorAccountId: string;
    actorRole: 'user' | 'admin';
    action: string;
    note?: string;
  }) => Promise<Complaint | null>;
  listComplaintAuditTrail: (complaintId: string) => Promise<ComplaintAuditEvent[]>;
}

export function createComplaintRepository(db: Db): ComplaintRepository {
  const collections = getCollections(db);

  async function appendAudit(input: {
    complaintId: string;
    actorAccountId: string;
    actorRole: 'user' | 'admin';
    action: string;
    fromStatus: string | null;
    toStatus: string | null;
    note?: string;
    now: Date;
  }): Promise<void> {
    await collections.complaintAuditTrail.insertOne({
      auditId: randomUUID(),
      complaintId: input.complaintId,
      actorAccountId: input.actorAccountId,
      actorRole: input.actorRole,
      action: input.action,
      fromStatus: input.fromStatus,
      toStatus: input.toStatus,
      note: input.note,
      createdAt: input.now,
    });
  }

  return {
    async createComplaint(accountId, subject, message) {
      const now = new Date();
      const complaintId = randomUUID();
      const complaint = {
        complaintId,
        accountId,
        subject,
        message,
        status: 'open' as const,
        createdAt: now,
        updatedAt: now,
      };

      await collections.complaints.insertOne(complaint);
      await appendAudit({
        complaintId,
        actorAccountId: accountId,
        actorRole: 'user',
        action: 'create',
        fromStatus: null,
        toStatus: 'open',
        now,
      });

      return toComplaint(complaint);
    },

    async listMyComplaints(accountId) {
      const complaints = await collections.complaints.find({ accountId }).sort({ createdAt: -1 }).toArray();
      return complaints.map((complaint) => toComplaint(complaint as Parameters<typeof toComplaint>[0]));
    },

    async listComplaints() {
      const complaints = await collections.complaints.find({}).sort({ updatedAt: -1 }).toArray();
      return complaints.map((complaint) => toComplaint(complaint as Parameters<typeof toComplaint>[0]));
    },

    async getComplaintById(complaintId) {
      const complaint = await collections.complaints.findOne({ complaintId });
      return complaint ? toComplaint(complaint as Parameters<typeof toComplaint>[0]) : null;
    },

    async updateComplaint(input) {
      const now = new Date();
      const current = await collections.complaints.findOne({ complaintId: input.complaintId });
      if (!current) {
        return null;
      }

      const nextStatus = input.status ?? current.status;

      await collections.complaints.updateOne(
        { complaintId: input.complaintId },
        {
          $set: {
            status: nextStatus,
            adminResponse: input.adminResponse ?? current.adminResponse,
            updatedAt: now,
          },
        },
      );

      await appendAudit({
        complaintId: input.complaintId,
        actorAccountId: input.actorAccountId,
        actorRole: input.actorRole,
        action: input.action,
        fromStatus: current.status,
        toStatus: nextStatus,
        note: input.note,
        now,
      });

      const updated = await collections.complaints.findOne({ complaintId: input.complaintId });
      return updated ? toComplaint(updated as Parameters<typeof toComplaint>[0]) : null;
    },

    async listComplaintAuditTrail(complaintId) {
      const events = await collections.complaintAuditTrail
        .find({ complaintId })
        .sort({ createdAt: 1 })
        .toArray();
      return events.map((event) => toAuditEvent(event as Parameters<typeof toAuditEvent>[0]));
    },
  };
}
