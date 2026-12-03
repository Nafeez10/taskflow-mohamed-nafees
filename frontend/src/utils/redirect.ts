const SAFE_PATH_ORIGIN = 'http://localhost';

/**
 * Validates that a redirect target is a safe relative application path
 * (starts with a single `/`) to prevent open-redirect vulnerabilities.
 */
export function sanitizeRedirectPath(
  redirect: string | null | undefined,
  fallback = '',
): string {
  if (!redirect) return fallback;
  const trimmed = redirect.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//')) {
    return fallback;
  }
  return trimmed;
}

/**
 * Extracts an invitation token if the redirect path points to `/invites/accept?token=...`.
 */
export function extractInviteTokenFromRedirect(
  redirect: string | null | undefined,
): string {
  const safe = sanitizeRedirectPath(redirect);
  if (!safe) return '';
  try {
    const url = new URL(safe, SAFE_PATH_ORIGIN);
    if (url.pathname === '/invites/accept') {
      return url.searchParams.get('token') ?? '';
    }
  } catch {
    return '';
  }
  return '';
}

/**
 * Builds `/register` with preserved `inviteToken` or `redirect` query parameters.
 */
export function buildRegisterPath(redirect?: string | null): string {
  const safe = sanitizeRedirectPath(redirect);
  if (!safe) return '/register';
  const inviteToken = extractInviteTokenFromRedirect(safe);
  if (inviteToken) {
    return `/register?inviteToken=${encodeURIComponent(inviteToken)}`;
  }
  return `/register?redirect=${encodeURIComponent(safe)}`;
}

/**
 * Builds `/verify-email` while preserving `inviteToken` or `redirect` across verification.
 */
export function buildVerifyEmailPath(options: {
  redirect?: string | null;
  inviteToken?: string | null;
}): string {
  const params = new URLSearchParams();
  if (options.inviteToken) {
    params.set('inviteToken', options.inviteToken);
  }
  const safeRedirect = sanitizeRedirectPath(options.redirect);
  if (safeRedirect && safeRedirect !== '/organizations') {
    params.set('redirect', safeRedirect);
  }
  const qs = params.toString();
  return qs ? `/verify-email?${qs}` : '/verify-email';
}

/**
 * Builds `/login` while preserving an invitation link or internal redirect target.
 */
export function buildLoginPath(options: {
  redirect?: string | null;
  inviteToken?: string | null;
}): string {
  const safeRedirect = sanitizeRedirectPath(options.redirect);
  const target = options.inviteToken
    ? `/invites/accept?token=${encodeURIComponent(options.inviteToken)}`
    : safeRedirect && safeRedirect !== '/organizations'
      ? safeRedirect
      : '';
  return target ? `/login?redirect=${encodeURIComponent(target)}` : '/login';
}
