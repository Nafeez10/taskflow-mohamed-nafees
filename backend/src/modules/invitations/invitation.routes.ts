import { Router, type RequestHandler } from 'express';
import { inviteRateLimiter } from '../../infrastructure/http/middleware/rate-limit.middleware.js';
import { asyncHandler } from '../../shared/http/async-handler.js';
import type { InvitationController } from './invitation.controller.js';

export function createInvitationRouter(
  controller: InvitationController,
  requireVerifiedAuth: RequestHandler[],
): Router {
  const router = Router();

  router.get('/invitations/verify', inviteRateLimiter, asyncHandler(controller.verify));
  router.get('/invitations/mine', ...requireVerifiedAuth, asyncHandler(controller.listMine));
  router.post(
    '/invitations/accept',
    ...requireVerifiedAuth,
    inviteRateLimiter,
    asyncHandler(controller.acceptByToken),
  );
  router.post(
    '/invitations/:invitationId/accept',
    ...requireVerifiedAuth,
    asyncHandler(controller.acceptById),
  );
  router.post(
    '/invitations/:invitationId/decline',
    ...requireVerifiedAuth,
    asyncHandler(controller.declineById),
  );

  return router;
}
