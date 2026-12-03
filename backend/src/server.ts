import { env } from './config/env.js';
import { logger } from './config/logger.js';
import { buildContainer } from './container.js';
import { prisma } from './infrastructure/database/prisma.client.js';

const { app } = buildContainer();

const server = app.listen(env.PORT, () => {
  logger.info(
    { port: env.PORT, env: env.NODE_ENV },
    `TaskFlow API listening on http://localhost:${String(env.PORT)}`,
  );
});

let isShuttingDown = false;

async function shutdown(signal: string): Promise<void> {
  if (isShuttingDown) return;
  isShuttingDown = true;

  logger.info({ signal }, 'Graceful shutdown initiated');

  await new Promise<void>((resolve) => {
    server.close(() => {
      resolve();
    });
  });

  await prisma.$disconnect();
  logger.info('Database connections closed; exiting');
  process.exit(0);
}

process.on('SIGINT', () => {
  void shutdown('SIGINT');
});

process.on('SIGTERM', () => {
  void shutdown('SIGTERM');
});

