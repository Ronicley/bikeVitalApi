export type AuthProvider = 'google' | 'apple' | 'dev' | 'email';
export type AccountRole = 'user' | 'admin';

export interface ProviderIdentity {
  provider: AuthProvider;
  providerSubject: string;
  email?: string;
  name?: string;
}

export interface EmailAuthInput {
  email: string;
  password: string;
  name?: string;
}

export interface ChangePasswordInput {
  currentPassword: string;
  newPassword: string;
}

export interface AppleSignInInput {
  providerToken?: string;
  authorizationCode?: string;
}

export interface AuthSession {
  user: {
    id: string;
    provider: AuthProvider;
    role: AccountRole;
    email?: string;
    name?: string;
  };
  signedInAt: string;
}

export interface AuthSuccessResponse {
  session: AuthSession;
  accessToken: string;
  refreshToken: string;
}

export interface AccessTokenClaims {
  accountId: string;
  sessionId: string;
  provider: AuthProvider;
  role: AccountRole;
  issuedAt: string;
  expiresAt: string;
}
