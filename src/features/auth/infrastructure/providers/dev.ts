import {
  DEV_PROFILE_EMAIL,
  DEV_PROFILE_NAME,
  DEV_PROVIDER,
  DEV_PROVIDER_SUBJECT,
} from '../../../../db/seed-dev-user.js';
import type { ProviderIdentity } from '../../domain/auth-types.js';

export function getDevProviderIdentity(): ProviderIdentity {
  return {
    provider: DEV_PROVIDER,
    providerSubject: DEV_PROVIDER_SUBJECT,
    email: DEV_PROFILE_EMAIL,
    name: DEV_PROFILE_NAME,
  };
}
