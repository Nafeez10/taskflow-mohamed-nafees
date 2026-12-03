import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { UnauthorizedError } from '../../../shared/errors/app-error.js';
import type { ITokenService } from '../../../shared/security/token-service.interface.js';
import type { AuthenticatedUser } from '../../../shared/types/common.js';

export interface IAuthUserLookup {
  findAuthenticatedById(id: string): Promise<AuthenticatedUser | null>;
}

export function createAuthMiddleware(
  tokenService: ITokenService,
  userLookup: IAuthUserLookup,
): RequestHandler {
  return async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    try {
      const header = req.header('Authorization') ?? '';
      if (!header.startsWith('Bearer ')) {
        throw new UnauthorizedError('Missing bearer token');
      }

      const rawToken = header.slice('Bearer '.length).trim();
      if (!rawToken) {
        throw new UnauthorizedError('Empty bearer token');
      }

      const payload = tokenService.verifyAccessToken(rawToken);
      const user = await userLookup.findAuthenticatedById(payload.sub);
      if (!user) {
        throw new UnauthorizedError('Account not found');
      }

      req.currentUser = user;
      next();
    } catch (error) {
      next(error);
    }
  };
}

