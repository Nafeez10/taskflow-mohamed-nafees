import { createHmac } from 'node:crypto';
import { serverNow } from './db.js';
import { JWT_SECRET } from './env.js';
import type { Json } from './http.js';

const b64 = (v: unknown): string => Buffer.from(JSON.stringify(v)).toString('base64url');

export function signJwt(claims: object, secret = JWT_SECRET, header: object = { alg: 'HS256', typ: 'JWT' }): string {
  const input = `${b64(header)}.${b64(claims)}`;
  return `${input}.${createHmac('sha256', secret).update(input).digest('base64url')}`;
}

/** An access token like the service's own, valid for `ttl` seconds from now (may be negative). */
export async function accessToken(user: { id: string; email: string }, ttl = 900): Promise<string> {
  const now = Math.floor((await serverNow()) / 1000);
  return signJwt({ email: user.email, iat: Math.min(now, now + ttl) - 1, exp: now + ttl, sub: user.id });
}

export function decodeJwt(token: string): { header: Json; claims: Json; validSignature: boolean } {
  const [h = '', c = '', s = ''] = token.split('.');
  const parse = (part: string): Json => JSON.parse(Buffer.from(part, 'base64url').toString('utf8'));
  return {
    header: parse(h),
    claims: parse(c),
    validSignature: createHmac('sha256', JWT_SECRET).update(`${h}.${c}`).digest('base64url') === s,
  };
}
