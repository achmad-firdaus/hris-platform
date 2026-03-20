# HRIS Platform

Production-grade Human Resources Information System (HRIS) with dynamic RBAC, append-only audit logs, and security alerting.

---

## 1. Project Overview

This system provides an internal platform to manage employees, leave requests, user accounts, and security/audit operations.

Core capabilities:

- Dynamic RBAC (permission-driven, database-managed, not hardcoded role checks)
- Multi-role access model (`admin`, `manager`, `employee`, and custom roles)
- Tamper-evident audit logging (hash-chain based)
- Security alerting for suspicious activity patterns
- Dockerized development and production workflows

Important domain note:

- **There is no attendance module** in the current system.

---

## 2. Tech Stack

- Backend: Node.js + Express
- Frontend: Next.js (App Router)
- Database: PostgreSQL
- Containerization: Docker + Docker Compose

---

## 3. Project Structure

Current structure:

```text
root/
├── backend/
│   ├── src/
│   │   ├── modules/
│   │   ├── middlewares/
│   │   ├── utils/
│   │   ├── config/
│   │   ├── jobs/
│   │   └── index.js
│   ├── migrations/
│   ├── seeds/
│   ├── tests/
│   ├── package.json
│   └── Dockerfile
│
├── frontend/
│   ├── src/
│   │   ├── app/
│   │   ├── components/
│   │   ├── hooks/
│   │   ├── lib/
│   │   └── styles/
│   ├── public/
│   ├── package.json
│   └── Dockerfile
│
├── docker/
│   ├── dev/
│   ├── prod/
│   └── postgres/
│
├── .env
├── .env.example
├── docker-compose.dev.yml
├── docker-compose.prod.yml
└── README.md
```

What each area is for:

- `backend/src/modules`: feature modules (controllers/services/repositories/routes/validations)
- `backend/src/middlewares`: auth, RBAC, ownership, error handling
- `backend/src/utils`: logging, JWT, audit helpers, response helpers
- `backend/migrations`: ordered SQL schema migrations
- `backend/seeds`: idempotent SQL seed data (roles, permissions, menus, default user)
- `frontend/src/app`: page-level UI routes
- `frontend/src/components`: reusable UI and app shell components
- `docker/`: supporting infra notes/assets for environment-specific runtime concerns

---

## 4. Environment Variables

Use `.env` as the single source of truth for runtime config.

Example (`.env.example`):

```env
APP_PORT=3000

DB_HOST=postgres
DB_PORT=5432
DB_USER=postgres
DB_PASSWORD=mysecretpassword
DB_NAME=db_hris
RESET_DB=false

JWT_SECRET=supersecret
JWT_EXPIRES_IN=1h
REFRESH_TOKEN_SECRET=superrefreshsecret
REFRESH_TOKEN_EXPIRES_IN=30d
JWT_REFRESH_SECRET=superrefreshsecret

NEXT_PUBLIC_API_BASE_URL=http://localhost:3000
NEXT_PUBLIC_API_URL=http://localhost:3000

ADMIN_EMAIL=ivy.admin@acme.example
ADMIN_PASSWORD=Admin123!
SECURITY_ALERT_DEDUP_WINDOW_MINUTES=10
```

Variable explanations:

- `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`: PostgreSQL connection settings
- `JWT_SECRET`, `JWT_EXPIRES_IN`: access token signing and lifetime
- `REFRESH_TOKEN_SECRET`, `REFRESH_TOKEN_EXPIRES_IN`: refresh token signing and lifetime
- `APP_PORT`: backend HTTP port
- `RESET_DB`: when `true`, backend startup drops public schema tables/sequences then re-runs migrations + seeds
- `RBAC_DEBUG` (optional): enables backend RBAC debug logs
- `NEXT_PUBLIC_RBAC_DEBUG` (optional): enables frontend RBAC debug panel/visibility
- `NEXT_PUBLIC_API_BASE_URL`, `NEXT_PUBLIC_API_URL`: frontend API endpoint configuration

---

## 5. Docker Setup

### Development Mode

Run:

```bash
docker compose -f docker-compose.dev.yml up --build
```

What development mode provides:

- Backend hot reload with `nodemon`
- Frontend hot reload with `next dev`
- Backend auto migration + seed execution on startup
- Automatic smoke-test watcher service:
  - runs smoke checks after stack restart/startup
  - re-runs smoke checks when backend/frontend code changes
- Source bind mounts (no image rebuild needed for normal code edits)
- PostgreSQL persisted in `postgres_data_dev` volume

Backend startup command in dev:

```bash
sh -c "npm install && npm run migrate && npm run dev"
```

Frontend startup command in dev:

```bash
npm run dev
```

### Production Mode

Run:

```bash
docker compose -f docker-compose.prod.yml up --build
```

Production mode characteristics:

- No source bind mounts
- Optimized frontend production build
- Backend starts with migration flow before serving traffic
- PostgreSQL persisted in `postgres_data_prod` volume

---

## 6. Database Migration and Seeding

Migration runner:

- `backend/src/database/runMigrations.js`

Behavior:

- Executes all SQL files in `backend/migrations/` in sorted order
- Executes all SQL files in `backend/seeds/` in sorted order
- Designed for repeated runs with idempotent SQL patterns

Auto-run behavior:

- In Docker dev backend startup: migrate + seed runs automatically
- In Docker prod backend startup: migrate runs before app starts (same runner)

Reset mode:

- Set `RESET_DB=true` in `.env`
- On backend migration run, all public tables and sequences are dropped, then rebuilt from migrations + seeds
- Use this only for local development/fresh-start workflows

Default data inserted by seeds includes:

- Roles
- Permissions
- Role-permission mappings
- Menu items
- Menu-permission mappings
- Default user and application settings

---

## 7. Default Admin User

Default development admin account (seeded):

- Email: `ivy.admin@acme.example`
- Password (hashed): `$2b$12$yWxFP6gr4tLhUv8ipRmkY.3cLn/diPATLx9UAnJMDCL3W.vPcM1pq`
- Role: `admin`

How to login:

1. Start stack with Docker dev compose.
2. Open frontend at `http://localhost:3001`.
3. Login with the seeded admin credentials.

Notes:

- The value shown above is a bcrypt hash stored in DB.
- This seeded credential is for local development/testing only.

---

## 8. RBAC System

RBAC is fully dynamic and permission-based:

- Permissions are stored in DB and assigned via role mappings
- Menu visibility is permission-filtered from DB mappings
- API authorization checks permissions in backend middleware
- Frontend role behavior is derived from granted permissions

Frontend RBAC hooks:

- `usePermission(permissionName)`: button/action-level control
- `usePagePermission(permissionName | permissionName[])`: route/page guard

Backend middleware flow (typical):

1. `authenticateAccessToken`
2. `loadRolePermissions`
3. `authorizePermission(...)` or `authorizeAnyPermission(...)`

Critical rule:

- Never hardcode role-name checks in feature logic when permission checks are available.

---

## 9. RBAC Debug

Backend debug:

- Set `RBAC_DEBUG=true`
- Shows permission-loading and permission-check traces for requests

Frontend debug:

- Set `NEXT_PUBLIC_RBAC_DEBUG=true`
- Shows RBAC-oriented debug state in frontend context/UI diagnostics

Usage:

- Enable in local `.env`
- Restart relevant containers after env changes

---

## 10. Testing

Run RBAC regression test:

```bash
npm run test:rbac
```

Run API smoke test once:

```bash
npm run test:smoke
```

Run API smoke test in watch mode (auto re-run on code changes):

```bash
npm run test:smoke:watch
```

In Docker development mode, smoke watch is already enabled automatically through the `smoke` service in `docker-compose.dev.yml`.

What is covered:

- Authentication and protected route access behavior
- Permission and role access expectations across scenarios
- CRUD permission boundaries on major modules
- Security-related authorization regressions
- Critical API smoke checks:
  - `auth/login`
  - `users/me`
  - `menu`
  - `employees`
  - `leave/history`
  - `leave/pending-approvals`
  - `audit-logs`
  - `security/alerts`

---

## 11. Security Features

Implemented security controls include:

- JWT access tokens + refresh token flow
- Permission-based backend authorization at API level
- Append-only audit log design with hash-chain verification
- Security alerts for suspicious behavior patterns (e.g. brute-force/abuse indicators)
- Password policy and forced-change flows for temporary credentials

---

## 12. Frontend UX Rules

Frontend behavior must enforce UX-safe access control:

- Unauthorized protected pages redirect to `/protected/403`
- Sidebar/menu is dynamic and permission-driven
- Buttons/forms/actions are gated by permission checks
- UI authorization is UX-only; backend remains source of truth for enforcement

---

## 13. Development Rules

Mandatory engineering rules:

1. Every protected page must use `usePagePermission(...)`.
2. Never use hardcoded role checks when permission checks exist.
3. Every protected backend API endpoint must enforce permission middleware.
4. New menu entries must be linked to permissions in DB seed/config.
5. Any new sensitive action must emit audit events as required.

---

## 14. How to Add a New Feature (RBAC-Compliant)

Recommended process:

1. Create backend module
   - Add route/controller/service/repository/validation in `backend/src/modules/<feature>`.
2. Add permissions
   - Define new permission rows in seed/migration scripts as needed.
3. Assign permissions to roles
   - Update role-permission mappings for intended access matrix.
4. Add menu mapping
   - Add menu items and permission mappings so authorized users can navigate.
5. Apply backend authorization
   - Protect endpoints using `authorizePermission(...)` middleware chain.
6. Apply frontend page and action guards
   - Use `usePagePermission(...)` for route access and `usePermission(...)` for buttons/actions.
7. Add tests
   - Extend RBAC/API tests to cover allowed and denied behavior paths.

---

## Developer Commands

Root commands:

```bash
npm run dev:docker
npm run prod:docker
npm run db:migrate
npm run db:seed
npm run db:reset
npm run test:rbac
npm run test:smoke
npm run test:smoke:watch
```

Backend-only (inside `backend/`):

```bash
npm run dev
npm run migrate
npm run seed
npm run migrate:reset
```

---

## Notes

- `docker-compose.dev.yml` is for development workflows with hot reload.
- `docker-compose.prod.yml` is for production-like runtime behavior.
- `docker-compose.yml` may still exist for compatibility, but standard workflows should use explicit dev/prod compose files.
