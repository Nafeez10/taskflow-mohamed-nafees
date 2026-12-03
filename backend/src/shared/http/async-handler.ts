import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { UnauthorizedError } from '../errors/app-error.js';
import type { AuthenticatedUser } from '../types/common.js';

export type AsyncRouteHandler = (
  req: Request,
  res: Response,
  next: NextFunction,
) => Promise<void>;

export function asyncHandler(fn: AsyncRouteHandler): RequestHandler {
  return (req: Request, res: Response, next: NextFunction): void => {
    void Promise.resolve(fn(req, res, next)).catch(next);
  };
}

export function requireCurrentUser(req: Request): AuthenticatedUser {
  if (!req.currentUser) {
    throw new UnauthorizedError('Authentication required');
  }
  return req.currentUser;
}

