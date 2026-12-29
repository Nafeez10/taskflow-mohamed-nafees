import type { ErrorRequestHandler, RequestHandler } from 'express';
import { ZodError } from 'zod';
import { logger } from '../../../config/logger.js';
import { AppError, NotFoundError } from '../../../shared/errors/app-error.js';
import { formatZodFieldErrors } from '../../../shared/http/validate.middleware.js';
import { mapPrismaError } from '../../database/prisma-error.mapper.js';
import { stripQuery } from './request-logger.middleware.js';

export const notFoundHandler: RequestHandler = (_req, _res, next) => {
  next(new NotFoundError('Route not found'));
};

export const errorHandler: ErrorRequestHandler = (err, req, res, _next) => {
  if (err instanceof AppError) {
    res.status(err.statusCode).json({
      error: err.code,
      message: err.message,
      ...(err.fields ? { fields: err.fields } : {}),
    });
    return;
  }

  if (err instanceof ZodError) {
    res.status(400).json({
      error: 'validation failed',
      message: 'Validation failed',
      fields: formatZodFieldErrors(err),
    });
    return;
  }

  const prismaMapped = mapPrismaError(err);
  if (prismaMapped) {
    res.status(prismaMapped.statusCode).json({
      error: prismaMapped.code,
      message: prismaMapped.message,
      ...(prismaMapped.fields ? { fields: prismaMapped.fields } : {}),
    });
    return;
  }

  // Must not reach the logger: the error carries the raw body, which can include a password.
  if (err instanceof SyntaxError && 'body' in err) {
    res.status(400).json({
      error: 'validation failed',
      message: 'Validation failed',
      fields: { root: 'Malformed JSON' },
    });
    return;
  }

  logger.error(
    { err, method: req.method, path: stripQuery(req.originalUrl) },
    'Unhandled internal server error',
  );

  res.status(500).json({
    error: 'internal_error',
    message: 'An unexpected error occurred',
  });
};

