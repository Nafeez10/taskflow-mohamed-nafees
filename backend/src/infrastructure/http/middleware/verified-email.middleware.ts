import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { ForbiddenError } from '../../../shared/errors/app-error.js';
import { requireCurrentUser } from '../../../shared/http/async-handler.js';

export const requireVerifiedEmail: RequestHandler = (
  req: Request,
  _res: Response,
  next: NextFunction,
): void => {
  try {
    const user = requireCurrentUser(req);
    if (user.emailVerifiedAt === null) {
      throw new ForbiddenError(
        'Please verify your email address before accessing workspaces.',
        'email_not_verified',
      );
    }
    next();
  } catch (error) {
    next(error);
  }
};

