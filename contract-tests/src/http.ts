import { randomInt } from 'node:crypto';
import { BASE_URL, COOKIE_NAME } from './env.js';

// Response bodies are untyped on purpose: expectShape() checks them at run time.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Json = any;

export interface CallOptions {
  token?: string;
  /** Sent as JSON. */
  body?: unknown;
  /** Sent verbatim, with `contentType` if given. */
  raw?: string;
  contentType?: string;
  /** Sets the refresh cookie. */
  cookie?: string;
  /** Adds `X-TaskFlow-Client: web`, which refresh and logout require. */
  web?: boolean;
  /** Full X-Forwarded-For value. Defaults to an address nobody else uses. */
  ip?: string;
  headers?: Record<string, string>;
}

export interface Reply {
  status: number;
  headers: Headers;
  body: Json;
  text: string;
  cookies: string[];
}

/** A public address: private ranges in X-Forwarded-For are treated as proxies by some servers. */
export function uniqueIp(): string {
  return `${randomInt(20, 100)}.${randomInt(256)}.${randomInt(256)}.${randomInt(1, 255)}`;
}

export async function call(method: string, path: string, o: CallOptions = {}): Promise<Reply> {
  const headers: Record<string, string> = { 'X-Forwarded-For': o.ip ?? uniqueIp() };
  if (o.token !== undefined) headers.Authorization = `Bearer ${o.token}`;
  if (o.cookie !== undefined) headers.Cookie = `${COOKIE_NAME}=${o.cookie}`;
  if (o.web) headers['X-TaskFlow-Client'] = 'web';
  let body: Uint8Array<ArrayBuffer> | undefined;
  if (o.raw !== undefined) {
    // Bytes, not a string: fetch would add its own Content-Type to a string.
    body = new TextEncoder().encode(o.raw);
    if (o.contentType) headers['Content-Type'] = o.contentType;
  } else if (o.body !== undefined) {
    body = new TextEncoder().encode(JSON.stringify(o.body));
    headers['Content-Type'] = 'application/json';
  }
  const res = await fetch(BASE_URL + path, {
    method,
    headers: { ...headers, ...o.headers },
    redirect: 'manual',
    ...(body === undefined ? {} : { body }),
  });
  const text = await res.text();
  let parsed: Json;
  try {
    parsed = text === '' ? undefined : JSON.parse(text);
  } catch {
    parsed = undefined;
  }
  return { status: res.status, headers: res.headers, body: parsed, text, cookies: res.headers.getSetCookie() };
}

export const get = (path: string, o?: CallOptions): Promise<Reply> => call('GET', path, o);
export const post = (path: string, o?: CallOptions): Promise<Reply> => call('POST', path, o);
export const patch = (path: string, o?: CallOptions): Promise<Reply> => call('PATCH', path, o);
export const del = (path: string, o?: CallOptions): Promise<Reply> => call('DELETE', path, o);
