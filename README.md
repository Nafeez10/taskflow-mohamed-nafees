# TaskSetter

**TaskSetter** is a full-stack, multi-tenant project management and Kanban platform built with **React 19 + TypeScript + Vite** on the frontend and a **Domain-Sliced Modular Monolith (Java 25 + Spring Boot + PostgreSQL)** on the backend.

- **Live Frontend (Firebase Hosting):** https://tasksetter.web.app
- **Backend API:** Render (Docker web service)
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
- **Backend (`/backend-java`):** Java 25, Spring Boot 4 (Web MVC, Security, Validation), `JdbcClient` with plain SQL, Flyway, HikariCP, PostgreSQL, bcrypt, Mailjet
- **Testing & Tooling:** JUnit 6, a black-box HTTP contract suite (`/contract-tests`, Vitest), ESLint, Docker & Docker Compose, GitHub Actions
- **Deployment:** Firebase Hosting (frontend), Render (backend Web Service), Prisma Postgres (managed PostgreSQL)

---

## 3. Architecture

### Backend (`/backend-java`)
Under `src/main/java/com/tasksetter/`:
- `config/`: validated environment settings, connection pool and JSON setup.
- `shared/`: permission catalogs and presets, API errors and small helpers.
- `infrastructure/`: HTTP pipeline (error format, CORS, CSRF origin guard, rate limiting, request logging), security (JWT, bcrypt) and email (Mailjet or console).
- `auth/`, `users/`, `organizations/`, `projects/`, `invitations/`, `tasks/`: one package per domain, each with a controller, service, repository and, where needed, access policies.

The database schema is in `src/main/resources/db/migration/`, applied by Flyway at startup. See [its README](backend-java/README.md) for conventions.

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

If your local database was created by the previous Node backend, start once with `ADOPT_PRISMA_DATABASE=true npm run docker:up`.

### Option B: Vite dev server with the backend in Docker
1. Install dependencies with `npm run install:all`.
2. Set `VITE_API_URL=http://localhost:4000` in `frontend/.env.development.local`.
3. Start PostgreSQL, the API (`http://localhost:4000`) and Vite (`http://localhost:5173`):
```bash
npm run dev
```

The backend is rebuilt when you restart the command. To run it directly you need JDK 25; see [its README](backend-java/README.md).

---

## 5. Quality Checks & Tests

```bash
# Backend unit tests (needs JDK 25)
cd backend-java && ./mvnw test

# Every endpoint over HTTP against a fresh image and a disposable database (needs Docker)
contract-tests/run.sh

# Frontend lint and production build
npm run lint --prefix frontend
npm run build --prefix frontend
```

---

## 6. Deployment (Prisma Postgres + Render + Firebase)

1. **Database (Prisma Postgres):** use the direct `postgresql://...?sslmode=require` connection string as `DATABASE_URL`.
2. **Backend (Render Web Service):**

   | Setting | Value |
   |---|---|
   | Language | Docker |
   | Root Directory | `backend-java` |
   | Dockerfile Path | `./Dockerfile` |
   | Health Check Path | `/livez` |

   Environment: `NODE_ENV=production`, `DATABASE_URL`, `JWT_ACCESS_SECRET`, `COOKIE_SECURE=true`, `COOKIE_SAME_SITE=none`, `CORS_ORIGIN=https://tasksetter.web.app`, `FRONTEND_URL=https://tasksetter.web.app`, `MAILJET_API_KEY`, `MAILJET_SECRET_KEY`, `MAILJET_FROM_EMAIL`, `MAILJET_FROM_NAME=TaskSetter`.

   Flyway applies new migrations at startup.
3. **Frontend (Firebase Hosting):** set `VITE_API_URL` to the Render URL in `frontend/.env.production`, then:
   ```bash
   cd frontend
   npm run build && firebase deploy --only hosting
   ```

### Moving production from the Node backend

The Node backend was removed from the repository; its last version is tagged `node-backend-final`. Its Render service stays up, unchanged, until Java has proven itself.

1. **Old Render service:** turn Auto-Deploy off. It would otherwise try to build a folder that no longer exists.
2. **Back up the database**, using the direct URL without `schema=public`:
   ```bash
   docker run --rm postgres:18-alpine pg_dump -Fc "$DATABASE_URL" > tasksetter.dump
   ```
3. **Create a new Render web service** with the settings above. Copy every environment variable from the old service, including `JWT_ACCESS_SECRET`, `COOKIE_NAME` and the TTLs if set, and add `ADOPT_PRISMA_DATABASE=true`. Without it, startup stops with "Found non-empty schema". It only records the existing migrations as done.
4. **Check** that `https://<new service>/health` answers `"database":"connected"`.
5. **Switch the frontend:** set `VITE_API_URL` to the new URL, build and deploy. Test login, a board and an invitation email.
6. **Remove** `ADOPT_PRISMA_DATABASE`.
7. **After two weeks without problems,** delete the old service.

**To go back:** set `VITE_API_URL` to the old URL, deploy the frontend, and suspend the Java service. No data has to be converted. Some users will have to log in again.

Both services share the workspace's 750 free hours a month, so do not keep them awake with an uptime pinger.
