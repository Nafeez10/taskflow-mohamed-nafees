import cookieParser from 'cookie-parser';
import express, { type Express, type Router } from 'express';
import helmet from 'helmet';
import { createHealthRouter } from './health.routes.js';
import { corsMiddleware } from './middleware/cors.middleware.js';
import { errorHandler, notFoundHandler } from './middleware/error.middleware.js';
import { requestLoggerMiddleware } from './middleware/request-logger.middleware.js';

export interface AppRouters {
  authRouter: Router;
  organizationRouter: Router;
  projectRouter: Router;
  invitationRouter: Router;
  taskRouter: Router;
}

export function createApp(routers: AppRouters): Express {
  const app = express();

  app.set('trust proxy', 1);
  app.use(helmet());
  app.use(corsMiddleware);
  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());
  app.use(requestLoggerMiddleware);

  app.use(createHealthRouter());
  app.use('/auth', routers.authRouter);
  app.use('/organizations', routers.organizationRouter);
  app.use('/projects', routers.projectRouter);
  app.use('/', routers.invitationRouter);
  app.use('/', routers.taskRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

