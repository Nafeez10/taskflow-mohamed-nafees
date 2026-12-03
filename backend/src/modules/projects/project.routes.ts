import { Router, type RequestHandler } from 'express';
import { asyncHandler, type AsyncRouteHandler } from '../../shared/http/async-handler.js';
import type { ProjectController } from './project.controller.js';

export interface ProjectNestedHandlers {
  listTasks: AsyncRouteHandler;
  createTask: AsyncRouteHandler;
  listInvitations: AsyncRouteHandler;
  createInvitation: AsyncRouteHandler;
  resendInvitation: AsyncRouteHandler;
  revokeInvitation: AsyncRouteHandler;
}

export function createProjectRouter(
  controller: ProjectController,
  nested: ProjectNestedHandlers,
  requireAuth: RequestHandler,
): Router {
  const router = Router();
  router.use(requireAuth);

  router.get('/:id', asyncHandler(controller.getById));
  router.patch('/:id', asyncHandler(controller.update));
  router.delete('/:id', asyncHandler(controller.delete));

  router.post('/:id/columns', asyncHandler(controller.addColumn));
  router.delete('/:id/columns/:columnId', asyncHandler(controller.deleteColumn));

  router.get('/:id/members', asyncHandler(controller.listMembers));
  router.patch('/:id/members/:userId/permissions', asyncHandler(controller.updateMemberPermissions));
  router.delete('/:id/contributors/:userId', asyncHandler(controller.removeContributor));

  router.get('/:id/tasks', asyncHandler(nested.listTasks));
  router.post('/:id/tasks', asyncHandler(nested.createTask));

  router.get('/:id/invitations', asyncHandler(nested.listInvitations));
  router.post('/:id/invitations', asyncHandler(nested.createInvitation));
  router.post('/:id/invitations/:invitationId/resend', asyncHandler(nested.resendInvitation));
  router.delete('/:id/invitations/:invitationId', asyncHandler(nested.revokeInvitation));

  return router;
}

