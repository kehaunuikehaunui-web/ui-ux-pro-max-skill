import type { TFunction } from 'i18next';

/** Error with a stable machine code (mapped to a translated message for users). */
export class AppError extends Error {
  constructor(
    public readonly code: string,
    message?: string,
    public readonly details?: unknown,
  ) {
    super(message ?? code);
    this.name = 'AppError';
  }
}

const CODE_TO_KEY = {
  backend_not_configured: 'errors.notConfigured',
  network: 'errors.network',
  offline: 'errors.aiOffline',
  session_expired: 'errors.sessionExpired',
  not_found: 'errors.notFound',
  forbidden: 'errors.permissionDenied',
  rate_limited: 'errors.rateLimited',
  email_rate_limited: 'errors.emailRateLimited',
  email_delivery_unavailable: 'auth.emailDeliveryUnavailable',
  email_invalid: 'auth.invalidEmail',
  ai_not_configured: 'errors.aiNotConfigured',
  account_required: 'errors.aiAccountRequired',
  refused: 'errors.aiRefused',
  blocked: 'errors.aiBlocked',
  ai_disabled_by_parent: 'errors.aiDisabledByParent',
  assistant_not_allowed: 'errors.assistantNotAllowed',
  invalid_output: 'errors.aiInvalidOutput',
  timeout: 'errors.timeout',
  invalid_credentials: 'auth.invalidCredentials',
  email_not_confirmed: 'auth.confirmEmail',
  account_holder_too_young: 'auth.under15',
  sign_up_failed: 'auth.signUpFailed',
  unsupported_file: 'errors.unsupportedFile',
  sharing_unavailable: 'errors.sharingUnavailable',
  too_many_child_profiles: 'errors.tooManyChildren',
  child_age: 'learners.childAgeInvalid',
  feature_not_allowed: 'errors.featureNotAllowed',
  ai_busy: 'errors.aiBusy',
  ai_unavailable: 'errors.aiUnavailable',
  assistant_disabled: 'errors.assistantDisabled',
  rate_limited_child: 'errors.rateLimitedChild',
  file_too_large: 'errors.fileTooLarge',
  camera_permission: 'errors.cameraPermission',
  course_rejected: 'errors.courseRejected',
  cannot_demote_self: 'admin.cannotDemoteSelf',
} as const;

export function errorCode(error: unknown): string {
  if (error instanceof AppError) return error.code;
  const message =
    error instanceof Error
      ? error.message
      : typeof error === 'string'
        ? error
        : typeof error === 'object' && error !== null && typeof (error as { message?: unknown }).message === 'string'
          ? (error as { message: string }).message
          : '';
  const dbCode = typeof error === 'object' && error !== null && typeof (error as { code?: unknown }).code === 'string' ? (error as { code: string }).code : '';
  if (/cannot_demote_self/.test(message)) return 'cannot_demote_self';
  if (dbCode === '42501' || /^forbidden$|permission denied|moderators_can_only_change_status/i.test(message)) return 'forbidden';
  if (/too_many_child_profiles/.test(message)) return 'too_many_child_profiles';
  if (/child_profile_must_be_minor|child_profile_too_young/.test(message)) return 'child_age';
  if (/backend_not_configured/.test(message)) return 'backend_not_configured';
  if (/account_holder_too_young/.test(message)) return 'account_holder_too_young';
  if (/invalid login credentials/i.test(message)) return 'invalid_credentials';
  if (/network request failed|failed to fetch|networkerror|load failed/i.test(message)) return 'network';
  if (/jwt expired|refresh token/i.test(message)) return 'session_expired';
  if (/timeout|timed out|aborted/i.test(message)) return 'timeout';
  return 'generic';
}

/** Translated, user-safe message (never leaks raw server errors). */
export function userMessage(error: unknown, t: TFunction): string {
  const code = errorCode(error);
  const key = (CODE_TO_KEY as Record<string, string>)[code] ?? 'errors.generic';
  return t(key as 'errors.fileTooLarge', { max: 5 });
}
