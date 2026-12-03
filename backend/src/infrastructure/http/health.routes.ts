import { Router } from 'express';
import { asyncHandler } from '../../shared/http/async-handler.js';
import { prisma } from '../database/prisma.client.js';

export function createHealthRouter(): Router {
  const router = Router();

  router.get(
    '/health',
    asyncHandler(async (_req, res) => {
      await prisma.user.findFirst({ select: { id: true } });
      res.status(200).json({ status: 'ok', database: 'connected' });
    }),
  );

  return router;
}
