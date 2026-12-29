import { expect } from 'vitest';
import { COOKIE_NAME } from './env.js';
import type { Json, Reply } from './http.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const INSTANT = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/;

type Check = (value: unknown, at: string) => void;
type Shape = { [key: string]: Check };

const matching = (pattern: RegExp): Check => (v, at) => {
  expect(v, at).toBeTypeOf('string');
  expect(v, at).toMatch(pattern);
};
export const str: Check = (v, at) => expect(v, at).toBeTypeOf('string');
export const bool: Check = (v, at) => expect(v, at).toBeTypeOf('boolean');
export const int: Check = (v, at) => expect(Number.isInteger(v), `${at} is an integer: ${String(v)}`).toBe(true);
export const id: Check = matching(UUID);
/** Always milliseconds and Z. */
export const instant: Check = matching(INSTANT);
export const date: Check = matching(/^\d{4}-\d\d-\d\d$/);
export const nullable = (inner: Check): Check => (v, at) => {
  if (v !== null) inner(v, at);
};
export const list = (inner: Check): Check => (v, at) => {
  expect(Array.isArray(v), `${at} is an array`).toBe(true);
  (v as unknown[]).forEach((item, i) => inner(item, `${at}[${i}]`));
};
/** Exactly these keys: a missing key and an extra key both fail. */
export const shape = (spec: Shape): Check => (v, at) => {
  expect(v, at).toBeTypeOf('object');
  expect(v, at).not.toBeNull();
  expect(Object.keys(v as object).sort(), `keys of ${at}`).toEqual(Object.keys(spec).sort());
  for (const [key, check] of Object.entries(spec)) check((v as Json)[key], `${at}.${key}`);
};

const userFields = { id, name: str, username: str, email: str, email_verified: bool, created_at: instant };
export const USER = shape(userFields);
export const MEMBER = shape({ ...userFields, role_label: str, permissions: list(str), joined_at: instant });
export const SESSION = shape({ accessToken: str, refreshToken: str, user: USER });
export const ORGANIZATION = shape({
  id, name: str, slug: str, description: nullable(str), owner_id: id, role_label: str,
  my_permissions: list(str), created_at: instant, updated_at: instant,
});
export const COLUMN = shape({ id: str, name: str, isDefault: bool, order: int });
export const PROJECT = shape({
  id, organization_id: id, name: str, description: nullable(str), owner_id: id, contributor_ids: list(id),
  columns: list(COLUMN), role_label: str, my_permissions: list(str), created_at: instant, updated_at: instant,
});
const taskFields = {
  id, title: str, description: nullable(str), status: str, status_name: str, priority: str, project_id: id,
  assignee_ids: list(id), column_id: str, due_date: nullable(date), created_at: instant, updated_at: instant,
};
export const TASK = shape(taskFields);
const NAMED = shape({ id, name: str });
export const MY_TASK = shape({ ...taskFields, project: NAMED, organization: NAMED });
export const INVITATION = shape({
  id, project_id: id, invitee_email: str, initial_preset: str, status: str,
  invited_by: shape({ id, name: str, email: str }), expires_at: instant, created_at: instant,
});
export const VERIFIED_INVITATION = shape({
  id, organization_name: str, project_name: str, inviter_name: str, invitee_email: str, initial_preset: str,
  account_exists: bool, expires_at: instant,
});
const ORG_REF = shape({ id, name: str, slug: str });
export const MY_INVITATION = shape({
  id, organization: ORG_REF, project: NAMED, inviter_name: str, initial_preset: str, expires_at: instant,
});
export const ACCEPTED_INVITATION = shape({ organization: ORG_REF, project: NAMED });

export function expectOk(res: Reply, status: number, check?: Check): Json {
  expect(res.status, res.text).toBe(status);
  if (status === 204) expect(res.text).toBe('');
  else expect(res.headers.get('content-type')).toMatch(/^application\/json/);
  check?.(res.body, 'body');
  return res.body;
}

/**
 * `message` is given only where the service words it deliberately. `fields` lists the expected keys;
 * leaving it out asserts that there is no `fields` at all.
 */
export function expectError(
  res: Reply,
  status: number,
  code: string,
  o: { message?: string | RegExp; fields?: string[] } = {},
): void {
  expect(res.status, res.text).toBe(status);
  expect(res.headers.get('content-type')).toMatch(/^application\/json/);
  expect(Object.keys(res.body).sort(), res.text).toEqual(o.fields ? ['error', 'fields', 'message'] : ['error', 'message']);
  expect(res.body.error).toBe(code);
  expect(res.body.message).toBeTypeOf('string');
  if (typeof o.message === 'string') expect(res.body.message).toBe(o.message);
  else if (o.message) expect(res.body.message).toMatch(o.message);
  if (o.fields) {
    expect(Object.keys(res.body.fields).sort(), res.text).toEqual([...o.fields].sort());
    for (const text of Object.values(res.body.fields)) expect(text).toBeTypeOf('string');
  }
}

export const expectInvalid = (res: Reply, ...fields: string[]): void =>
  expectError(res, 400, 'validation failed', { message: 'Validation failed', fields });
/**
 * Accepted difference: when a request has several problems and one is a wrong JSON type or enum value,
 * or when several IDs or query values are malformed, Node lists them all in `fields` and Java only the
 * first. Use this for exactly those inputs; everything else must match with expectInvalid.
 */
export function expectInvalidSome(res: Reply, ...fields: string[]): void {
  const reported = Object.keys(res.body?.fields ?? {});
  expect(reported.length, res.text).toBeGreaterThan(0);
  expect(fields, res.text).toEqual(expect.arrayContaining(reported));
  expectInvalid(res, ...reported);
}
export const expectMissing = (res: Reply, permission: string): void =>
  expectError(res, 403, 'forbidden', { message: `Missing required permission: ${permission}` });

export const sorted = (values: readonly string[]): string[] => [...values].sort();
export const ids = (rows: { id: string }[]): string[] => rows.map((r) => r.id);

export interface Cookie { value: string; attributes: Map<string, string> }

export function refreshCookie(res: Reply): Cookie | undefined {
  const matches = res.cookies.filter((c) => c.startsWith(`${COOKIE_NAME}=`));
  expect(matches.length, 'at most one refresh cookie').toBeLessThanOrEqual(1);
  const [pair, ...rest] = matches[0]?.split(';') ?? [];
  if (pair === undefined) return undefined;
  const attributes = new Map(
    rest.map((part) => {
      const [k = '', ...v] = part.trim().split('=');
      return [k.toLowerCase(), v.join('=')] as const;
    }),
  );
  return { value: pair.slice(COOKIE_NAME.length + 1), attributes };
}

function expectCookieScope(cookie: Cookie): void {
  // A browser only replaces or deletes a cookie whose path matches, and needs Secure with SameSite=None.
  expect(cookie.attributes.get('path')).toBe('/auth');
  expect(cookie.attributes.has('httponly')).toBe(true);
  expect(cookie.attributes.has('secure')).toBe(true);
  expect(cookie.attributes.get('samesite')?.toLowerCase()).toBe('none');
  expect(cookie.attributes.has('domain')).toBe(false);
}

export function expectCookieSet(res: Reply, value: string): void {
  const cookie = refreshCookie(res);
  if (!cookie) throw new Error('refresh cookie was not set');
  expect(cookie.value).toBe(value);
  expectCookieScope(cookie);
  expect(cookie.attributes.get('max-age')).toBe(String(7 * 24 * 3600));
}

export function expectCookieCleared(res: Reply): void {
  const cookie = refreshCookie(res);
  if (!cookie) throw new Error('refresh cookie was not cleared');
  expect(cookie.value).toBe('');
  expectCookieScope(cookie);
  // Express sends an epoch Expires; Max-Age=0 means the same.
  const expires = cookie.attributes.get('expires');
  expect(cookie.attributes.get('max-age') === '0' || (expires !== undefined && Date.parse(expires) < 86_400_000)).toBe(true);
}

export const expectCookieUntouched = (res: Reply): void => expect(refreshCookie(res)).toBeUndefined();
