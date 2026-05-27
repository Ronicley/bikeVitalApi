export type ComplaintStatus = 'open' | 'in_review' | 'resolved' | 'rejected';

export interface Complaint {
  complaintId: string;
  accountId: string;
  subject: string;
  message: string;
  status: ComplaintStatus;
  adminResponse?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ComplaintAuditEvent {
  auditId: string;
  complaintId: string;
  actorAccountId: string;
  actorRole: 'user' | 'admin';
  action: string;
  fromStatus: string | null;
  toStatus: string | null;
  note?: string;
  createdAt: string;
}

export interface ComplaintTimelineEvent {
  changedAt: string;
  fromStatus: ComplaintStatus | null;
  toStatus: ComplaintStatus | null;
}

export interface ComplaintProgress {
  complaint: Complaint;
  timeline: ComplaintTimelineEvent[];
}
