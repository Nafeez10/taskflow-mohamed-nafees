import type { RequestHandler } from 'express';
import type { Logger } from 'pino';
import { pinoHttp } from 'pino-http';
import { logger } from '../../../config/logger.js';

/** Query strings can carry secrets, such as the token on GET /invitations/verify. */
export function stripQuery(url: string): string {
  return url.split('?', 1)[0] ?? '';
}

export function createRequestLogger(log: Logger): RequestHandler {
  return pinoHttp({
    logger: log,
    serializers: {
      req: (req: { url: string; query?: unknown; headers: Record<string, unknown> }) => {
        req.url = stripQuery(req.url);
        delete req.query;
        const { referer, ...headers } = req.headers;
        req.headers =
          typeof referer === 'string' ? { ...headers, referer: stripQuery(referer) } : headers;
        return req;
      },
    },
  });
}

export const requestLoggerMiddleware: RequestHandler = createRequestLogger(logger);
