# TaskSetter

**TaskSetter** is a full-stack, multi-tenant project management and Kanban platform built with **React 19 + TypeScript + Vite** on the frontend and a **Domain-Sliced Modular Monolith (Express 5 + TypeScript + Prisma + PostgreSQL)** on the backend.

- **Live Frontend (Firebase Hosting):** https://tasksetter.web.app
- **Backend API (Render):** https://tasksetter-backend.onrender.com
- **Database:** Prisma Postgres (PostgreSQL)
- **Repository:** https://github.com/Nafeez10/taskflow-mohamed-nafees

---

## 1. Key Capabilities

- **Multi-Tenant Organization Workspaces & Projects:** Users can create multiple organizations, switch workspaces from a persistent responsive sidebar (`DashboardLayout` / `AppSidebar`), and manage projects inside each organization.
- **Customizable Role-Based Access Control (RBAC):** Normalized PostgreSQL permission tables (`OrgPermission`, `ProjectPermission`) enforced server-side via Policy classes, with live **Organization Settings** and **Project Settings / RBAC** editors (`Maintainer`, `Editor`, `Viewer`, and custom per-member permissions).
- **Interactive Kanban Workflows:** Drag-and-drop board (`@dnd-kit`) with customizable columns, task priorities (`low`, `medium`, `high`), due-date tracking, multi-assignee management, filtering, and a cross-workspace **My Tasks** view.
- **Email Invitations & Dedicated Inbox:** Invite existing or new teammates by email via **Mailjet** (`ConsoleEmailSender` fallback in local dev). Manage pending invites via the email acceptance link (`/invites/accept`) or the dedicated **Invitations** page (`/invitations`), with invite tokens preserved across signup and email verification.
- **Hardened Authentication & Session Security:**
  - Short-lived JWT access tokens stored in memory, paired with **rotating refresh-token families** and reuse detection (plus family revocation on logout confirmation).
  - Cross-site **Web-Lock (`navigator.locks`) `localStorage` fallback** alongside `HttpOnly` cookies so multi-tab sessions and reloads also work in Incognito across separate frontend/backend origins.
  - **Email Verification:** Single-active-token invariant (`uq_active_email_verification` partial unique index), 60s resend cooldown, 5s visibility-aware polling, and cross-tab `BroadcastChannel` sync.
  - **Forgot & Reset Password:** Anti-enumeration `POST /auth/forgot-password`, `POST /auth/reset-password/verify` body validation, 30-minute single-use tokens (`uq_active_password_reset`), and global session revocation across all devices on password reset.
  - **Canonical Lowercase Usernames:** Strict frontend + backend validation paired with a PostgreSQL `CHECK ("username" = LOWER("username"))` constraint (`users_username_lowercase_chk`) and case-insensitive login resolution.
- **Polished UX:** Dark/light theme toggle, accessible show/hide password toggles, logout confirmation dialog, and a 5-second delayed `ColdStartToast` when Render free-tier instances wake up.

---

## 2. Tech Stack

- **Frontend (`/frontend`):** React 19, TypeScript, Vite, Tailwind CSS v4, shadcn/ui (`@base-ui/react`), SWR, Axios, React Hook Form, Zod, `@dnd-kit`, `lucide-react`, `next-themes`, `sonner`
- **Backend (`/backend`):** Node.js 20, Express 5, TypeScript (strict, zero `any`), Prisma ORM (`@prisma/client`), PostgreSQL, Zod, bcryptjs, `jsonwebtoken`, Pino logger, Helmet, `express-rate-limit`, `node-mailjet`
- **Testing & Tooling:** Vitest, Supertest, ESLint, Docker & Docker Compose
- **Deployment:** Firebase Hosting (frontend), Render (backend Web Service), Prisma Postgres (managed PostgreSQL)

---

## 3. Architecture

### Backend (`/backend`)
- `src/config/`: Zod-validated runtime environment (`env.ts`) and structured `pino` logger.
- `src/shared/`: Domain-agnostic kernel (`AppError`, `IUnitOfWork`, `IEmailSender`, `IPasswordHasher`, `ITokenService`, RBAC permission catalog/presets, `validateRequest`, `asyncHandler`).
- `src/infrastructure/`: Concrete adapters (`PrismaClient`, `PrismaUnitOfWork`, `BcryptPasswordHasher`, `JwtTokenService`, `MailjetEmailSender` / `ConsoleEmailSender`, Express HTTP pipeline with Helmet, CORS, CSRF origin guard, and rate limiting).
- `src/modules/`: Encapsulated vertical domain modules (`auth`, `users`, `organizations`, `projects`, `invitations`, `tasks`) using **Facade**, **Repository**, **Data Mapper**, **Policy**, and **Unit-of-Work** patterns.
- `src/container.ts`: Typed Composition Root (Dependency Injection).
- `prisma/`: 15-table normalized PostgreSQL schema with 4 tracked migrations (`0001_init`, `0002_email_verification`, `0003_lowercase_username_constraint`, `0004_password_reset_tokens`).

### Frontend (`/frontend`)
- `src/api/`: Axios client with silent single-flight + Web-Lock cross-tab refresh (`refreshCoordinator.ts`, `tokenStore.ts`), SWR fetcher/hooks, and typed API route modules.
- `src/context/AuthContext/`: Auth state provider with `BroadcastChannel` tab sync.
- `src/components/`: Reusable UI primitives (`shadcn`/Base UI), Kanban board, RBAC matrix editor, responsive `DashboardLayout` + `AppSidebar`, `ColdStartToast`, and `DeveloperFooter`.
- `src/features/`: Feature pages (`auth`, `organizations`, `projects`, `project-detail`, `invitations`, `my-tasks`).

---

## 4. Running Locally

### Option A: Docker Compose (Recommended)
1. Copy `.env.example` to `.env` and configure `JWT_ACCESS_SECRET` (at least 32 characters) and optional Mailjet keys (`MAILJET_API_KEY`, `MAILJET_SECRET_KEY`, `MAILJET_FROM_EMAIL`).
2. Build and start PostgreSQL, Backend API, and Frontend:
```bash
npm run docker:up
```
- **Frontend:** `http://localhost:3000`
- **Backend API:** `http://localhost:4000`
- **PostgreSQL:** `localhost:5433` (mapped to container `5432`)

Stop containers when done:
```bash
npm run docker:down
```

### Option B: Native Node.js (Dev Mode)
1. Install root, backend, and frontend dependencies:
```bash
npm run install:all
```
2. Copy `backend/.env.example` to `backend/.env` and set `DATABASE_URL` to your local PostgreSQL or **Prisma Postgres** URL (`?sslmode=require`).
3. Generate Prisma Client and apply migrations:
```bash
npx --prefix backend prisma generate
npm run prisma:deploy --prefix backend
```
4. Start both backend (`tsx watch`) and Vite dev server (`http://localhost:5173`):
```bash
npm run dev
```

---

## 5. Quality Checks & Tests

```bash
# Backend typecheck, lint, build, and unit tests
npm run typecheck --prefix backend
npm run lint --prefix backend
npm run build --prefix backend
npm run test:unit --prefix backend

# Backend PostgreSQL integration tests (requires running DB)
DATABASE_URL="postgresql://taskflow:taskflow_dev_password@localhost:5433/taskflow?schema=public" npm run test:integration --prefix backend

# Frontend lint and production build
npm run lint --prefix frontend
npm run build --prefix frontend
```

---

## 6. Deployment Overview (Prisma Postgres + Render + Firebase)

1. **Database (Prisma Postgres):** Provision a Prisma Postgres instance and use the direct `postgresql://...?sslmode=require` connection string as `DATABASE_URL`.
2. **Backend (Render Web Service — Root Directory: `backend`):**
   - **Build Command:** `npm ci --include=dev && npx prisma generate && npm run build`
   - **Start Command:** `npx prisma migrate deploy && npm run start`
   - **Health Check:** `/health`
   - **Key Env Vars:** `NODE_ENV=production`, `DATABASE_URL`, `JWT_ACCESS_SECRET`, `COOKIE_SECURE=true`, `COOKIE_SAME_SITE=none`, `CORS_ORIGIN=https://tasksetter.web.app`, `FRONTEND_URL=https://tasksetter.web.app`, `MAILJET_API_KEY`, `MAILJET_SECRET_KEY`, `MAILJET_FROM_EMAIL`, `MAILJET_FROM_NAME=TaskSetter`.
3. **Frontend (Firebase Hosting — `frontend/`):**
   - Set `VITE_API_URL=https://tasksetter-backend.onrender.com` in `frontend/.env.production`.
   - `firebase.json` serves `dist` with SPA rewrites (`"**" -> "/index.html"`).
   - Build and deploy:
     ```bash
     cd frontend
     npm run build && firebase deploy --only hosting
     ```
