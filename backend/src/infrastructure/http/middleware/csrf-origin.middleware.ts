import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { env } from '../../../config/env.js';
import { AppError } from '../../../shared/errors/app-error.js';

export function requireCsrfProtection(): RequestHandler {
  const allowedOrigin = new URL(env.CORS_ORIGIN).origin;

  return (req: Request, _res: Response, next: NextFunction): void => {
    const clientHeader = req.header('X-TaskFlow-Client');
    const originHeader = req.header('Origin');
    const refererHeader = req.header('Referer');

    if (clientHeader !== 'web') {
      next(new AppError(403, 'csrf_rejected', 'Missing required client header'));
      return;
    }

    if (originHeader) {
      if (originHeader !== allowedOrigin) {
        next(new AppError(403, 'csrf_rejected', 'Origin not allowed'));
        return;
      }
    } else if (refererHeader) {
      try {
        if (new URL(refererHeader).origin !== allowedOrigin) {
          next(new AppError(403, 'csrf_rejected', 'Referer origin not allowed'));
          return;
        }
      } catch {
        next(new AppError(403, 'csrf_rejected', 'Invalid referer header'));
        return;
      }
    }

    next();
  };
}

