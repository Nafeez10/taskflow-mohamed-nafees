import { Router, type RequestHandler } from 'express';
import { requireCsrfProtection } from '../../infrastructure/http/middleware/csrf-origin.middleware.js';
import { authRateLimiter } from '../../infrastructure/http/middleware/rate-limit.middleware.js';
import { asyncHandler } from '../../shared/http/async-handler.js';
import type { AuthController } from './auth.controller.js';

export function createAuthRouter(
  controller: AuthController,
  requireAuth: RequestHandler,
): Router {
  const router = Router();
  const csrfGuard = requireCsrfProtection();

  router.post('/register', authRateLimiter, asyncHandler(controller.register));
  router.post('/login', authRateLimiter, asyncHandler(controller.login));
  router.post('/refresh', authRateLimiter, csrfGuard, asyncHandler(controller.refresh));
  router.post('/logout', csrfGuard, asyncHandler(controller.logout));
  router.get('/me', requireAuth, (req, res) => {
    controller.me(req, res);
  });
  router.post('/verify-email', authRateLimiter, asyncHandler(controller.verifyEmail));
  router.get(
    '/verification-status',
    requireAuth,
    asyncHandler(controller.verificationStatus),
  );
  router.post(
    '/resend-verification',
    requireAuth,
    authRateLimiter,
    asyncHandler(controller.resendVerification),
  );
  router.post('/forgot-password', authRateLimiter, asyncHandler(controller.forgotPassword));
  router.post(
    '/reset-password/verify',
    authRateLimiter,
    asyncHandler(controller.verifyPasswordReset),
  );
  router.post('/reset-password', authRateLimiter, asyncHandler(controller.resetPassword));

  return router;
}

