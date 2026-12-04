import type { Express } from 'express';
import { env } from './config/env.js';
import { logger } from './config/logger.js';
import { prisma } from './infrastructure/database/prisma.client.js';
import { PrismaUnitOfWork } from './infrastructure/database/prisma-unit-of-work.js';
import { ConsoleEmailSender } from './infrastructure/email/console-email.sender.js';
import { MailjetEmailSender } from './infrastructure/email/mailjet-email.sender.js';
import { createApp } from './infrastructure/http/app.js';
import { createAuthMiddleware } from './infrastructure/http/middleware/auth.middleware.js';
import { requireVerifiedEmail } from './infrastructure/http/middleware/verified-email.middleware.js';
import { BcryptPasswordHasher } from './infrastructure/security/bcrypt-password-hasher.js';
import { JwtTokenService } from './infrastructure/security/jwt-token.service.js';
import {
  AuthController,
  AuthFacade,
  createAuthRouter,
  PrismaEmailVerificationRepository,
  PrismaPasswordResetRepository,
  PrismaRefreshTokenRepository,
} from './modules/auth/index.js';
import {
  createInvitationRouter,
  InvitationController,
  InvitationFacade,
  PrismaInvitationRepository,
} from './modules/invitations/index.js';
import {
  createOrganizationRouter,
  OrganizationAccessPolicy,
  OrganizationController,
  OrganizationFacade,
  PrismaOrganizationRepository,
} from './modules/organizations/index.js';
import {
  createProjectRouter,
  PrismaColumnRepository,
  PrismaProjectRepository,
  ProjectAccessPolicy,
  ProjectBoardFacade,
  ProjectController,
} from './modules/projects/index.js';
import {
  createTaskRouter,
  PrismaTaskRepository,
  TaskController,
  TaskWorkflowFacade,
} from './modules/tasks/index.js';
import { PrismaUserRepository } from './modules/users/prisma-user.repository.js';
import type { IEmailSender } from './shared/email/email-sender.interface.js';

export interface AppContainer {
  app: Express;
}

export function buildContainer(): AppContainer {
  const unitOfWork = new PrismaUnitOfWork(prisma);
  const passwordHasher = new BcryptPasswordHasher();
  const tokenService = new JwtTokenService(
    env.JWT_ACCESS_SECRET,
    env.JWT_ACCESS_EXPIRES_IN,
  );

  const emailSender: IEmailSender =
    env.MAILJET_API_KEY && env.MAILJET_SECRET_KEY
      ? new MailjetEmailSender(
          {
            apiKey: env.MAILJET_API_KEY,
            secretKey: env.MAILJET_SECRET_KEY,
            fromEmail: env.MAILJET_FROM_EMAIL,
            fromName: env.MAILJET_FROM_NAME,
          },
          logger,
        )
      : new ConsoleEmailSender(logger);

  // Repositories
  const userRepo = new PrismaUserRepository(prisma);
  const refreshTokenRepo = new PrismaRefreshTokenRepository(prisma);
  const emailVerificationRepo = new PrismaEmailVerificationRepository(prisma);
  const passwordResetRepo = new PrismaPasswordResetRepository(prisma);
  const orgRepo = new PrismaOrganizationRepository(prisma);
  const projectRepo = new PrismaProjectRepository(prisma);
  const columnRepo = new PrismaColumnRepository(prisma);
  const invitationRepo = new PrismaInvitationRepository(prisma);
  const taskRepo = new PrismaTaskRepository(prisma);

  // Policies
  const orgPolicy = new OrganizationAccessPolicy(orgRepo);
  const projectPolicy = new ProjectAccessPolicy(projectRepo);

  // Facades
  const authFacade = new AuthFacade({
    unitOfWork,
    userReader: userRepo,
    userWriter: userRepo,
    refreshTokenRepo,
    emailVerificationRepo,
    passwordResetRepo,
    emailSender,
    frontendUrl: env.FRONTEND_URL,
    passwordHasher,
    tokenService,
    refreshTokenTtlDays: env.REFRESH_TOKEN_TTL_DAYS,
    logger,
    inviteReader: invitationRepo,
  });

  const orgFacade = new OrganizationFacade({
    unitOfWork,
    orgReader: orgRepo,
    orgWriter: orgRepo,
    orgPolicy,
    logger,
  });

  const projectFacade = new ProjectBoardFacade({
    unitOfWork,
    orgPolicy,
    projectReader: projectRepo,
    projectWriter: projectRepo,
    columnReader: columnRepo,
    columnWriter: columnRepo,
    projectPolicy,
    taskCleanup: taskRepo,
    logger,
  });

  const invitationFacade = new InvitationFacade({
    unitOfWork,
    invitationReader: invitationRepo,
    invitationWriter: invitationRepo,
    projectPolicy,
    projectWriter: projectRepo,
    orgWriter: orgRepo,
    userReader: userRepo,
    emailSender,
    frontendUrl: env.FRONTEND_URL,
    invitationTtlDays: env.INVITATION_TTL_DAYS,
  });

  const taskFacade = new TaskWorkflowFacade({
    unitOfWork,
    orgPolicy,
    projectPolicy,
    projectReader: projectRepo,
    columnReader: columnRepo,
    taskReader: taskRepo,
    taskWriter: taskRepo,
  });

  // Controllers
  const authController = new AuthController(authFacade);
  const orgController = new OrganizationController(orgFacade);
  const projectController = new ProjectController(projectFacade);
  const invitationController = new InvitationController(invitationFacade);
  const taskController = new TaskController(taskFacade);

  // Middleware & Routers
  const requireAuth = createAuthMiddleware(tokenService, userRepo);
  const requireVerifiedAuth = [requireAuth, requireVerifiedEmail];

  const authRouter = createAuthRouter(authController, requireAuth);
  const organizationRouter = createOrganizationRouter(
    orgController,
    {
      listByOrganization: projectController.listByOrganization,
      createInOrganization: projectController.createInOrganization,
    },
    (req, res, next) => {
      requireAuth(req, res, (err) => {
        if (err) {
          next(err);
          return;
        }
        requireVerifiedEmail(req, res, next);
      });
    },
  );
  const projectRouter = createProjectRouter(
    projectController,
    {
      listTasks: taskController.listForProject,
      createTask: taskController.createForProject,
      listInvitations: invitationController.listForProject,
      createInvitation: invitationController.createForProject,
      resendInvitation: invitationController.resendForProject,
      revokeInvitation: invitationController.revokeForProject,
    },
    (req, res, next) => {
      requireAuth(req, res, (err) => {
        if (err) {
          next(err);
          return;
        }
        requireVerifiedEmail(req, res, next);
      });
    },
  );
  const invitationRouter = createInvitationRouter(invitationController, requireVerifiedAuth);
  const taskRouter = createTaskRouter(taskController, (req, res, next) => {
    requireAuth(req, res, (err) => {
      if (err) {
        next(err);
        return;
      }
      requireVerifiedEmail(req, res, next);
    });
  });

  const app = createApp({
    authRouter,
    organizationRouter,
    projectRouter,
    invitationRouter,
    taskRouter,
  });

  return { app };
}

