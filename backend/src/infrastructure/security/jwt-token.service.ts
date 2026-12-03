import jwt, { type SignOptions } from 'jsonwebtoken';
import { UnauthorizedError } from '../../shared/errors/app-error.js';
import type {
  AccessTokenPayload,
  ITokenService,
} from '../../shared/security/token-service.interface.js';

export class JwtTokenService implements ITokenService {
  public constructor(
    private readonly secret: string,
    private readonly expiresIn: string,
  ) {}

  public signAccessToken(payload: AccessTokenPayload): string {
    const options: SignOptions = {
      expiresIn: this.expiresIn as NonNullable<SignOptions['expiresIn']>,
    };
    return jwt.sign({ email: payload.email }, this.secret, {
      ...options,
      subject: payload.sub,
    });
  }

  public verifyAccessToken(token: string): AccessTokenPayload {
    try {
      const decoded = jwt.verify(token, this.secret);
      if (typeof decoded === 'string' || !decoded.sub || typeof decoded.email !== 'string') {
        throw new UnauthorizedError('Invalid access token payload');
      }
      return {
        sub: decoded.sub,
        email: decoded.email,
      };
    } catch {
      throw new UnauthorizedError('Invalid or expired access token');
    }
  }
}

