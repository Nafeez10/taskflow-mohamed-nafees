import { Router, type RequestHandler } from 'express';
import { asyncHandler } from '../../shared/http/async-handler.js';
import type { TaskController } from './task.controller.js';

export function createTaskRouter(
  controller: TaskController,
  requireAuth: RequestHandler,
): Router {
  const router = Router();
  router.use(requireAuth);

  router.get('/tasks/mine', asyncHandler(controller.listMine));
  router.patch('/tasks/:id', asyncHandler(controller.update));
  router.delete('/tasks/:id', asyncHandler(controller.delete));

  return router;
}

