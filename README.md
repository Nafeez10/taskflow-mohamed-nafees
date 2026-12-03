# TaskFlow (Full-Stack Monorepo)

TaskFlow is a multi-tenant, role-based Kanban task management platform built with **React 19 + Vite + TypeScript** on the frontend and a **Domain-Sliced Modular Monolith (Express.js + TypeScript + Prisma + PostgreSQL)** backend.

## 1. Key Capabilities

- **Multi-Tenant Organization Workspaces**: Users sign up with 0 organizations, create organizations, and manage multiple projects inside each organization.
- **Strict, Editable RBAC**: Normalized PostgreSQL permission tables (`OrgPermission` and `ProjectPermission`) enforced server-side via Policy classes, with live **Organization Settings** and **Project Settings / RBAC** UIs.
- **Email-Based Project Contributor Invitations (Mailjet)**: Invite existing or unregistered teammates by email; invitees can sign up first and automatically enter the organization and project with scoped visibility.
- **Zero-`localStorage` Token Security**: Short-lived JWT Access Token stored strictly in an **in-memory JS closure** on the client, paired with a rotating **server-set `HttpOnly` Refresh Token cookie** with token-family reuse detection.
- **BCNF Normalized PostgreSQL Schema**: 13-table BCNF relational schema ready for local PostgreSQL and **Prisma Postgres** deployment.

## 2. Architecture

### Backend (`/backend`)
- `src/config/`: Zod-validated environment configuration and structured `pino` logger.
- `src/shared/`: Domain-agnostic kernel (`AppError`, `IUnitOfWork`, `IEmailSender`, `IPasswordHasher`, `ITokenService`, RBAC permission catalog/presets, `validateRequest`, `asyncHandler`).
- `src/infrastructure/`: Concrete adapters (`PrismaClient`, `PrismaUnitOfWork`, `BcryptPasswordHasher`, `JwtTokenService`, `MailjetEmailSender` / `ConsoleEmailSender`, Express HTTP pipeline).
- `src/modules/`: Encapsulated vertical domain modules (`auth`, `users`, `organizations`, `projects`, `invitations`, `tasks`) following **SOLID**, **Facade**, **Repository**, **Data Mapper**, **Policy**, and **Strategy** patterns with zero `any`.
- `src/container.ts`: Typed Composition Root (Dependency Injection).

### Frontend (`/frontend`)
- **Framework**: React 19 + Vite + TypeScript + Tailwind CSS v4 + shadcn/ui (`@base-ui/react`)
- **State & Forms**: SWR + Axios (single-flight silent refresh) + React Hook Form + Zod

## 3. Running Locally

### Option A: Docker Compose
1. Copy `.env.example` to `.env` and configure secrets (`JWT_ACCESS_SECRET`, optional `MAILJET_API_KEY` / `MAILJET_SECRET_KEY`).
2. Start PostgreSQL, Backend API, and Frontend:
```bash
npm run docker:up
```
- **Frontend**: `http://localhost:3000`
- **Backend API**: `http://localhost:4000`

### Option B: Native Node.js (Dev Mode)
1. Install dependencies:
```bash
npm run install:all
```
2. Copy `backend/.env.example` to `backend/.env` and point `DATABASE_URL` to your local PostgreSQL or **Prisma Postgres** database.
3. Run Prisma migrations:
```bash
npm run prisma:migrate --prefix backend
```
4. Start both services:
```bash
npm run dev
```

## 4. Deploying Database to Prisma Postgres

1. Provision a **Prisma Postgres** instance in Prisma Console (or `npx prisma init --db`) and set `DATABASE_URL` in your production environment.
2. Deploy migrations:
```bash
npm run prisma:generate --prefix backend
npm run prisma:deploy --prefix backend
```
3. Set `NODE_ENV=production`, `COOKIE_SECURE=true`, `CORS_ORIGIN`, `FRONTEND_URL`, and your Mailjet API keys (`MAILJET_API_KEY`, `MAILJET_SECRET_KEY`, `MAILJET_FROM_EMAIL`).
