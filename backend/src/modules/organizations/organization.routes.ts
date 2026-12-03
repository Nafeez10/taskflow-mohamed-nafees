import { Router, type RequestHandler } from 'express';
import { asyncHandler, type AsyncRouteHandler } from '../../shared/http/async-handler.js';
import type { OrganizationController } from './organization.controller.js';

export interface OrgScopedProjectHandlers {
  listByOrganization: AsyncRouteHandler;
  createInOrganization: AsyncRouteHandler;
}

export function createOrganizationRouter(
  controller: OrganizationController,
  projectHandlers: OrgScopedProjectHandlers,
  requireAuth: RequestHandler,
): Router {
  const router = Router();
  router.use(requireAuth);

  router.get('/', asyncHandler(controller.list));
  router.post('/', asyncHandler(controller.create));
  router.get('/:orgId', asyncHandler(controller.getById));
  router.patch('/:orgId', asyncHandler(controller.update));
  router.delete('/:orgId', asyncHandler(controller.delete));

  router.get('/:orgId/members', asyncHandler(controller.listMembers));
  router.get('/:orgId/members/search', asyncHandler(controller.searchMembers));
  router.patch('/:orgId/members/:userId/permissions', asyncHandler(controller.updateMemberPermissions));
  router.delete('/:orgId/members/:userId', asyncHandler(controller.removeMember));

  router.get('/:orgId/projects', asyncHandler(projectHandlers.listByOrganization));
  router.post('/:orgId/projects', asyncHandler(projectHandlers.createInOrganization));

  return router;
}

