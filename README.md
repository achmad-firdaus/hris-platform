# HRIS Platform

Production-grade Human Resources Information System (HRIS) with dynamic RBAC, append-only audit logs (hash-chain verified), and security alerting.

---

## A. Project Overview

Single-instance HRIS (one organization in the database—no per-row tenant isolation). The app covers:

- **Employees** linked to optional **login accounts** (`employees` + `auth_users`): directory CRUD, self-service profile (`/api/employees/me`), admin reset-password and deactivate.
- **Divisions** and per-division **leave approval chains** (ordered approvers = specific users).
- **Leave**: apply with optional file attachments, yearly quota from `app_settings`, overlap checks, **sequential multi-level approval**, cancel while pending.
- **RBAC**: roles, permissions (`module.action` plus a `*` wildcard), and menu visibility from DB mappings.
- **Audit logs**: append-only, hash-chained rows for tamper detection.
- **Security alerts**: persisted signals (e.g. brute-force login spikes, repeated `authorization_denied`, broken audit chain) with de-duplication.

Domain notes:

- **No attendance or payroll UI/API** in this codebase (some enum types from early migrations may still exist in Postgres; they are unused by the app).
- **Self-registration** is not exposed: the frontend `/register` route redirects to `/login`; `auth` has no `POST /api/auth/register` route mounted.

---

## A.1 Business processes (as implemented)

### Employee and account

- Each **employee** has profile fields (code, name, work email, hire date, optional manager link, division, etc.).
- A **login** is an `auth_users` row (email, password hash, `role` enum, `role_id` → `roles`, optional `employee_id`). JWT access tokens can carry `must_change_password`; until the user changes password, protected routes use `enforcePasswordChange`.
- **Who can do what**: list/get/update/delete employees are permission-gated (`employee.*`). Viewing another employee by id requires `employee.read` or `employee.read.self` (self-only enforced by middleware for the latter).

### Divisions

- Divisions are soft-deleted; active division names are unique (case-insensitive).
- Employees reference `division_id` (required for leave apply: approval routing uses the employee’s division).
- **Listing divisions** (`GET /api/divisions`) is allowed for `employee.create`, `employee.update`, or `rbac.manage` (e.g. pickers when editing people). **Create/update/delete** divisions require `rbac.manage`.

### Leave approval configuration

- Per division, an active **approval config** defines **ordered steps** (`step_order` 1..n). Each step names one **approver** (`approver_user_id` → `auth_users`).
- Admins manage configs via `PUT /api/leave/approval-configs/:divisionId` (requires `rbac.manage`). Without a valid config and at least one step, **apply** fails (`INVALID_APPROVAL_CONFIG` / `APPROVAL_CONFIG_NOT_FOUND`).
- DB tables `approval_templates` / `approval_template_steps` exist and are seeded for reference; **runtime leave routing uses `approval_configs` + `approval_config_steps` only**.

### Leave lifecycle

- **Types** (Postgres enum `leave_type`): `vacation`, `sick`, `unpaid`, `personal`.

1. **Apply** (`POST /api/leave` or `POST /api/leave/apply`): validates body, checks **quota** (calendar-year sum of **approved** leave by type vs `app_settings`: `leave_quota_<leave_type>` or `leave_quota_default_days`, default 20), rejects **overlapping** pending/approved ranges, inserts `leave_requests` as `pending`, creates one `leave_approvals` row per step (all `pending`). Optional **attachments**: up to 5 files, 5MB each, types JPEG/PNG/WebP/PDF (requires `multer` on the server).
2. **Sequential approval**: only the **lowest `approval_level` still `pending`** may be approved or rejected by that step’s `approver_user_id`. Approve advances the chain; when no pending approvals remain, the request becomes `approved`. Reject marks the request `rejected` and rejects remaining pending steps.
3. **Cancel** (applicant, `leave.create`): only while request is `pending`; sets request to `cancelled` and closes approval rows.
4. **Read paths**: history and dashboards use `leave.read` / `leave.read_all_divisions` as implemented in services; approvers use `leave.approve` for queues and decision endpoints.

### RBAC and menu

- Permissions are stored in `permissions`; role grants in `role_permissions`; menus in `menu_items` with required permissions in `menu_permissions`.
- **`GET /api/menu`** returns items the current user may see (wildcard `*` grants everything).
- **`GET /api/rbac/meta`** plus role CRUD and mapping endpoints live under `/api/rbac/*` (all require `rbac.manage`).
- **`GET /api/roles`** lists roles for `rbac.manage` or for `employee.create` / `employee.update` (e.g. assignment dropdowns).

### Audit and security monitoring

- Sensitive actions call `logAuditAsync` (and auth flows log success/failure). Logs are **append-only** with a **hash chain**; `POST /api/audit-logs/verify` checks integrity (`audit.read`).
- **`backend/src/index.js`** starts **`startAuditMonitoring()`** by default unless `AUDIT_MONITORING_ENABLED=false`. On a cron schedule (every 5 minutes), the job re-verifies the audit chain (critical alert if broken), scans for **brute-force login** and **authorization_denied** bursts, and writes **security alerts** (with deduplication controlled by `SECURITY_ALERT_DEDUP_WINDOW_MINUTES`).

### Dashboard

- **`/api/dashboard/*`** endpoints aggregate leave-focused data for users with `leave.read` (summary, lists, stats, division breakdown, calendar), with query validation for date ranges where applicable.

---

## B. Tech Stack

- Backend: Node.js + Express
- Frontend: Next.js 16 (App Router) + React 18 + TypeScript + Tailwind CSS; charts via Recharts; motion via Framer Motion
- Database: PostgreSQL
- Auth: JWT access tokens + refresh token stored in an `httpOnly` cookie
- RBAC: database-driven roles/permissions + menu mappings
- Logging: structured logging via `pino` (+ request logging middleware)
- Security: hardened HTTP headers (`helmet`) + API rate limiting
- Audit logs: tamper-evident, hash-chain based design

---

## C. Features

- Authentication and refresh token rotation (`POST /api/auth/login`, `POST /api/auth/refresh`, `POST /api/auth/logout`, `POST /api/auth/change-password`)
- Logout clears the `httpOnly` refresh cookie (`path: /api/auth`)
- RBAC-enforced API (backend is source of truth); frontend guards are UX-only
- Permission-filtered menu (`GET /api/menu`)
- Leave workflow: **multi-step sequential** approvers per division, quota and overlap enforcement, optional attachments
- Audit log listing, hash-chain verification endpoint, and integration tests
- Background audit/security monitor (chain check + pattern-based alerts + deduplication)
- Dockerized dev and production runtime

---

## D. Architecture

High-level layout:

Backend (`backend/`):

- `src/modules/`: feature modules (controllers/services/repositories/validations/routes)
- `src/middlewares/`: auth, RBAC, ownership, rate limiting, error handling
- `src/utils/`: JWT verification, structured responses, audit/security logger helpers
- `src/routes/index.js`: mounts feature routers under `/api`
- `migrations/`: ordered SQL migrations
- `seeds/`: ordered SQL seed data (roles, permissions, menus, default admin user)
- `src/jobs/`: audit monitoring runner (cron: audit chain verification + suspicious activity); loaded from `src/index.js` unless disabled via env

Frontend (`frontend/`):

- `src/app/`: App Router pages (`/login`, `/change-password`, `/protected/*`). Menu-driven areas include dashboard, employees, leave (incl. new request), audit logs, security alerts, settings hub, roles, approval management, divisions, and profile.
- `src/components/`: shared UI (e.g. `ProtectedShell`, `Sidebar`, guards) and dashboard widgets
- `src/contexts/`, `src/hooks/`, `src/lib/`: auth, RBAC, API client (`apiClient.ts`), preferences

Legacy / auxiliary:

- `db/`: small `pg` helper for `npm run db:test` only (see `db/README.md`). **Schema and seeds live in `backend/migrations/` + `backend/seeds/`.**

### API documentation

HTTP API reference (paths, auth, RBAC, validation, and response envelopes as implemented): [`docs/API.md`](docs/API.md).

---

## E. Setup (Local / Docker)

### Local (quick start)

1. Ensure PostgreSQL is running (default expects `localhost:5432`)
2. Create your environment file:
   - `cp .env.example .env`
3. Install dependencies:
   - `npm ci`
   - `npm ci --prefix backend`
   - `npm ci --prefix frontend`
4. Run migrations + seeds:
   - `npm run db:migrate`
5. Start services:
   - Backend: `npm start` (root) or `npm --prefix backend run start`
   - Frontend: `npm --prefix frontend run dev`

Default URLs:

- Frontend: `http://localhost:3001`
- Backend API: `http://localhost:3000`

### Docker (recommended)

Single command to run the full stack (DB ready + migrations + seeds + smoke checks):

```bash
docker compose -f docker-compose.dev.yml up --build
```

Production runtime:

```bash
docker compose -f docker-compose.prod.yml up --build
```

Convenience (same as above, from root `package.json`):

```bash
npm run dev:docker
npm run prod:docker
```

---

## F. Default User

The SQL seed `backend/seeds/006_default_users.sql` creates (if missing) a **super admin** account:

- Email: **`ivy.admin@acme.example`** (fixed in the seed file)
- Password: must match the **bcrypt hash baked into that seed** (the repo convention is **`Admin123!`**)
- Role: PostgreSQL enum **`super_admin`**, with `role_id` pointing at the `super_admin` row in table `roles`

**Environment variables** `ADMIN_EMAIL` / `ADMIN_PASSWORD` in `.env.example` are **not** substituted into SQL seeds. They are used by **smoke scripts** (`scripts/smoke-api.mjs`) and **integration tests** so you can override credentials when your DB was created with different values.

`ADMIN_TENANT_NAME` / `ADMIN_TENANT_SLUG` appear in `.env.example` for legacy/documentation; the current backend code does **not** read them (single-instance schema).

Security note: default credentials are for **local development only**.

---

## G. API Overview

Base paths:

- Health (public): `GET /health`
- API (authenticated/authorized): all routes below are mounted under `/api`

Auth model:

- Access token: send as `Authorization: Bearer <accessToken>`
- Refresh token: stored in an `httpOnly` cookie named `refresh_token`

Response format:

- Success: `{ "success": true, "message": "...", "data": ... }`
- Error: `{ "success": false, "message": "...", "error_code": "...", "details": {} }`

Endpoints (main):

Auth

- `POST /api/auth/login`
- `POST /api/auth/refresh`
- `POST /api/auth/logout`
- `POST /api/auth/change-password`

Menu / RBAC

- `GET /api/menu`
- `GET /api/rbac/meta`
- `POST /api/rbac/roles`
- `PATCH /api/rbac/roles/:id`
- `PUT /api/rbac/roles/:id/permissions`
- `PUT /api/rbac/roles/:id/menus`
- `GET /api/roles`

Employees (directory + account; former “Users” APIs are merged here)

- `GET /api/employees/me` — session profile (same shape as former `/api/users/me`)
- `PATCH /api/employees/me`
- `GET /api/employees`
- `GET /api/employees/:id`
- `POST /api/employees`
- `PATCH /api/employees/:id`
- `PUT /api/employees/:id`
- `DELETE /api/employees/:id`
- `POST /api/employees/:id/reset-password` (requires `rbac.manage`) — empty body auto-generates a temporary password (`data.temporary_password`, `must_change_password` set); optional `{"new_password":"..."}` still supported for tests/scripts
- `POST /api/employees/:id/deactivate` (requires `rbac.manage`)

Divisions

- `GET /api/divisions` — requires one of: `employee.create`, `employee.update`, `rbac.manage`
- `POST /api/divisions` — `rbac.manage`
- `PATCH /api/divisions/:id` — `rbac.manage`
- `DELETE /api/divisions/:id` — `rbac.manage`

Leave

- `POST /api/leave` (apply)
- `POST /api/leave/apply` (apply alias)
- `POST /api/leave/:id/cancel`
- `POST /api/leave/:id/approve`
- `POST /api/leave/:id/reject`
- `GET /api/leave/approver-options`
- `GET /api/leave/approval-configs/meta`
- `GET /api/leave/approval-configs/:divisionId`
- `PUT /api/leave/approval-configs/:divisionId`
- `GET /api/leave/history`
- `GET /api/leave/pending-approvals`
- `GET /api/leave/non-pending-history`
- `GET /api/leave/attachments/:attachmentId/file`
- `GET /api/leave/dashboard-summary`

Audit logs (admin only)

- `GET /api/audit-logs`
- `POST /api/audit-logs/verify`

Security alerts (admin only)

- `GET /api/security/alerts`

Dashboard (leave.read)

- `GET /api/dashboard/summary`
- `GET /api/dashboard/leave-list`
- `GET /api/dashboard/leave-stats`
- `GET /api/dashboard/divisions`
- `GET /api/dashboard/calendar`

---

## H. RBAC Guide

How RBAC works:

- Roles and permissions live in the database.
- Menu visibility is permission-filtered from DB mappings.
- Backend authorization checks enforced by middleware; frontend UI gating is UX-only.

Typical middleware flow:

- `authenticateAccessToken`
- `enforcePasswordChange` (when applicable)
- `loadRolePermissions`
- `authorizePermission(...)` / `authorizeAnyPermission(...)`

Frontend hooks:

- `usePermission(permissionName)`: button/action-level control
- `usePagePermission(permissionName | permissionName[])`: route/page guard

How to test RBAC:

- Run: `npm run test:rbac`
- Use the RBAC menu endpoint to validate what each role can see: `GET /api/menu`

RBAC administration:

- Admins can manage role-permission mappings and role menu mappings through the `/api/rbac/...` endpoints (permission-gated).

Critical rule:

- Never hardcode role-name checks in feature logic when permission checks are available.

---

## I. Troubleshooting

Common issues:

- `ECONNREFUSED` / database not ready in Docker: verify Postgres health and ensure you are using the dev compose file (it waits on `service_healthy`).
- `DB_HOST=postgres not resolvable` when running locally: use `DB_HOST=localhost` (the migration runner retries with localhost for ENOTFOUND).
- Login fails with `429 Too Many Requests`: rate limiting is enabled; reduce request frequency or wait for the limiter window.
- Audit hash-chain verification fails: ensure migrations + seeds have fully run (or start from a clean DB via `RESET_DB=true npm run db:migrate`).
- Leave attachment uploads: attachments require multipart support (some dev environments may start without the optional upload handler; leave apply still works).

Operational validation:

- Lint: `npm run lint`
- Smoke tests: `npm run test:smoke` and `npm run test:smoke:watch`
- Focused integration scripts: `npm run test:auth`, `npm run test:employee`, `npm run test:leave`, `npm run test:audit`, `npm run test:security`, `npm run test:rbac`
- Full integration suite (running API + DB): `npm run test:integration`
- Manual audit monitor (same logic as the in-process cron): `npm run audit:monitor`

---

## Appendix

### Environment variables

The canonical template is `.env.example`. Common groups:

- **Database:** `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`, optional `RESET_DB`, optional `DATABASE_URL` (replaces discrete DB_* when set)
- **API:** `APP_PORT`
- **JWT:** `JWT_SECRET`, `JWT_EXPIRES_IN`, `REFRESH_TOKEN_SECRET`, optional `REFRESH_TOKEN_EXPIRES_IN` (the backend does **not** read `JWT_REFRESH_SECRET`; keep secrets in sync manually if both appear in your env files)
- **Frontend (Next.js):** `NEXT_PUBLIC_API_BASE_URL`, `NEXT_PUBLIC_API_URL`
- **Smoke / tests (not SQL seed):** `ADMIN_EMAIL`, `ADMIN_PASSWORD` — override login used by `scripts/smoke-api.mjs` and `backend/tests/*.test.js`
- **Security alerts:** `SECURITY_ALERT_DEDUP_WINDOW_MINUTES` (see `.env.example`); monitor tuning in code defaults: `SECURITY_MONITOR_BRUTE_FORCE_WINDOW_MINUTES`, `SECURITY_MONITOR_BRUTE_FORCE_MIN_FAILURES`, `SECURITY_MONITOR_ABUSE_WINDOW_MINUTES`, `SECURITY_MONITOR_ABUSE_MIN_DENIED`
- **Rate limits:** `RATE_LIMIT_LOGIN_MAX`, `RATE_LIMIT_WRITE_MAX`, `RATE_LIMIT_WINDOW_MS`; defaults in `backend/src/config/env.js` also define `RATE_LIMIT_REFRESH_MAX` and `RATE_LIMIT_SENSITIVE_GET_MAX` (used for refresh and sensitive GET routes such as audit/security lists)
- **Audit monitoring:** `AUDIT_MONITORING_ENABLED` — set to `false` to disable the cron started from `backend/src/index.js`
- **Debug (optional):** `RBAC_DEBUG=true`, `NEXT_PUBLIC_RBAC_DEBUG=true` — restart services after changes

**Leave quotas** are data, not env: keys in `app_settings` (seeded), e.g. `leave_quota_vacation`, `leave_quota_default_days`.

### Migrations and seeding

Runner: `backend/src/database/runMigrations.js`

- Runs all `backend/migrations/*.sql` in sorted order, then all `backend/seeds/*.sql`.
- Idempotent patterns are used so it is safe on repeated runs.
- `RESET_DB=true` (with care): drops public tables/sequences, then reapplies migrations + seeds.

### Security & UX expectations

- JWT access + refresh cookie flow; backend is authoritative for authorization.
- Append-only audit logs with hash-chain verification; security alerts for suspicious patterns.
- Unauthorized protected UI routes should redirect to `/protected/403`; backend still enforces permissions.

### Adding a new RBAC-compliant feature

1. Add module under `backend/src/modules/<feature>/` (routes, controller, service, repository, validations).
2. Define permissions in migrations/seeds; map to roles.
3. Add menu entries + permission mappings if users need navigation.
4. Protect routes with `authorizePermission` / `authorizeAnyPermission`.
5. Gate frontend with `usePagePermission` / `usePermission`.
6. Extend tests (`test:rbac`, `test:integration`, smoke).

### Compose files

- Prefer `docker-compose.dev.yml` (dev) and `docker-compose.prod.yml` (prod-like).
- Root `docker-compose.yml` exists for a simpler stack; align ports/env with `.env` when using it.
