import type { RequestHandler } from 'express';
import rateLimit from 'express-rate-limit';
import { env } from '../../../config/env.js';

const skipInTest = (): boolean => env.NODE_ENV === 'test';

export const authRateLimiter: RequestHandler = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  skip: skipInTest,
  message: {
    error: 'rate_limited',
    message: 'Too many authentication attempts. Please try again shortly.',
  },
});

export const inviteRateLimiter: RequestHandler = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 40,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  skip: skipInTest,
  message: {
    error: 'rate_limited',
    message: 'Too many invitation requests. Please try again shortly.',
  },
});
