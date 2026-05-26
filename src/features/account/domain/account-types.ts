export interface AccountProfile {
  accountId: string;
  email?: string;
  name?: string;
}

export interface UpsertAccountProfileInput {
  email?: string;
  name?: string;
}
