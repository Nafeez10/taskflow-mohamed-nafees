import cors from 'cors';
import type { RequestHandler } from 'express';
import { env } from '../../../config/env.js';

export const corsMiddleware: RequestHandler = cors({
  origin: env.CORS_ORIGIN,
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-TaskFlow-Client'],
});

