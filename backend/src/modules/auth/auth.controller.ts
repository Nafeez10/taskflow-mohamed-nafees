import type { CookieOptions, Request, Response } from 'express';
import { env } from '../../config/env.js';
import { ConflictError } from '../../shared/errors/app-error.js';
import { requireCurrentUser } from '../../shared/http/async-handler.js';
import { parseWithSchema } from '../../shared/http/validate.middleware.js';
import type { AuthFacade } from './auth.facade.js';
import {
  forgotPasswordBodySchema,
  loginBodySchema,
  registerBodySchema,
  resetPasswordBodySchema,
  verifyEmailBodySchema,
  verifyPasswordResetBodySchema,
} from './auth.validator.js';

export class AuthController {
  public constructor(private readonly authFacade: AuthFacade) {}

  private refreshCookieOptions(): CookieOptions {
    return {
      httpOnly: true,
      secure: env.COOKIE_SECURE,
      sameSite: env.COOKIE_SAME_SITE,
      path: '/auth',
      maxAge: env.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000,
    };
  }

  private clearRefreshCookieOptions(): CookieOptions {
    return {
      httpOnly: true,
      secure: env.COOKIE_SECURE,
      sameSite: env.COOKIE_SAME_SITE,
      path: '/auth',
    };
  }

  private extractRefreshCookie(req: Request): string | undefined {
    const cookies: unknown = req.cookies;
    if (cookies && typeof cookies === 'object' && env.COOKIE_NAME in cookies) {
      const value = (cookies as Record<string, unknown>)[env.COOKIE_NAME];
      return typeof value === 'string' && value.length > 0 ? value : undefined;
    }
    return undefined;
  }

  private extractRefreshBody(req: Request): string | undefined {
    const body: unknown = req.body;
    if (body && typeof body === 'object' && 'refreshToken' in body) {
      const value = (body as Record<string, unknown>).refreshToken;
      return typeof value === 'string' && value.trim().length > 0 ? value.trim() : undefined;
    }
    return undefined;
  }

  private extractRefreshToken(req: Request): string | undefined {
    return this.extractRefreshCookie(req) ?? this.extractRefreshBody(req);
  }

  private extractUserAgent(req: Request): string | null {
    const ua = req.header('user-agent');
    return ua ? ua.slice(0, 255) : null;
  }

  public register = async (req: Request, res: Response): Promise<void> => {
    const body = parseWithSchema(registerBodySchema, req.body);
    const result = await this.authFacade.register(body, {
      userAgent: this.extractUserAgent(req),
    });

    res.cookie(env.COOKIE_NAME, result.refreshToken, this.refreshCookieOptions());
    res.status(201).json({
      accessToken: result.accessToken,
      refreshToken: result.refreshToken,
      user: result.user,
    });
  };

  public login = async (req: Request, res: Response): Promise<void> => {
    const body = parseWithSchema(loginBodySchema, req.body);
    const result = await this.authFacade.login(body, {
      userAgent: this.extractUserAgent(req),
    });

    res.cookie(env.COOKIE_NAME, result.refreshToken, this.refreshCookieOptions());
    res.status(200).json({
      accessToken: result.accessToken,
      refreshToken: result.refreshToken,
      user: result.user,
    });
  };

  public refresh = async (req: Request, res: Response): Promise<void> => {
    try {
      const rawToken = this.extractRefreshToken(req);
      const result = await this.authFacade.refresh(rawToken);

      res.cookie(env.COOKIE_NAME, result.refreshToken, this.refreshCookieOptions());
      res.status(200).json({
        accessToken: result.accessToken,
        refreshToken: result.refreshToken,
        user: result.user,
      });
    } catch (error) {
      // A lost rotation race must not clear the cookie the winning request just set.
      if (!(error instanceof ConflictError)) {
        res.clearCookie(env.COOKIE_NAME, this.clearRefreshCookieOptions());
      }
      throw error;
    }
  };

  public logout = async (req: Request, res: Response): Promise<void> => {
    const rawToken = this.extractRefreshToken(req);
    await this.authFacade.logout(rawToken);
    res.clearCookie(env.COOKIE_NAME, this.clearRefreshCookieOptions());
    res.sendStatus(204);
  };

  public me = (req: Request, res: Response): void => {
    const user = requireCurrentUser(req);
    res.status(200).json(this.authFacade.getMe(user));
  };

  public verifyEmail = async (req: Request, res: Response): Promise<void> => {
    const { token } = parseWithSchema(verifyEmailBodySchema, req.body);
    const result = await this.authFacade.verifyEmail(token);
    res.status(200).json(result);
  };

  public verificationStatus = async (req: Request, res: Response): Promise<void> => {
    const user = requireCurrentUser(req);
    const status = await this.authFacade.getVerificationStatus(user);
    res.status(200).json(status);
  };

  public resendVerification = async (req: Request, res: Response): Promise<void> => {
    const user = requireCurrentUser(req);
    const result = await this.authFacade.resendVerification(user);
    res.status(200).json(result);
  };

  public forgotPassword = async (req: Request, res: Response): Promise<void> => {
    const body = parseWithSchema(forgotPasswordBodySchema, req.body);
    const result = await this.authFacade.forgotPassword(body);
    res.status(200).json(result);
  };

  public verifyPasswordReset = async (req: Request, res: Response): Promise<void> => {
    const { token } = parseWithSchema(verifyPasswordResetBodySchema, req.body);
    const result = await this.authFacade.verifyPasswordResetToken(token);
    res.status(200).json(result);
  };

  public resetPassword = async (req: Request, res: Response): Promise<void> => {
    const { token, password } = parseWithSchema(resetPasswordBodySchema, req.body);
    const result = await this.authFacade.resetPassword(token, password);
    res.clearCookie(env.COOKIE_NAME, this.clearRefreshCookieOptions());
    res.status(200).json(result);
  };
}

