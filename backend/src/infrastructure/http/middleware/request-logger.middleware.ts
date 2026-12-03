import type { RequestHandler } from 'express';
import { pinoHttp } from 'pino-http';
import { logger } from '../../../config/logger.js';

export const requestLoggerMiddleware: RequestHandler = pinoHttp({
  logger,
});

