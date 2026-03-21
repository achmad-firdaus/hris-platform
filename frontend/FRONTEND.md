# HRIS Frontend Documentation

Modern Next.js (App Router) frontend for the HRIS SaaS. Role-aware, multi-tenant-safe, and wired to all backend APIs.

---

## Running the Frontend

### With Docker (recommended)

From the project root:

```bash
docker-compose up --build
```

- **Frontend**: http://localhost:3001  
- **Backend API**: http://localhost:3000  

### Without Docker

1. Backend and Postgres must be running (see main README).
2. In `frontend/`:

```bash
npm ci
npm run dev
```

Frontend runs at http://localhost:3001 and uses `NEXT_PUBLIC_API_BASE_URL` / `NEXT_PUBLIC_API_URL` (default `http://localhost:3000`) for API calls.

### Default admin login (development)

| Field       | Value |
|------------|--------|
| **Email**  | `ivy.admin@acme.example` |
| **Password** | `Admin123!` |
Admin user role: `admin`.

Tenant scope is derived from the logged-in user/session (no tenant ID input in the UI).

Do not use these credentials in production.

---

## Design Principles

- **Top-level management focus**: Dashboard shows KPIs, charts, and pending approvals at a glance.
- **Color hierarchy**: Critical/errors → red; Pending → yellow; Success/OK → green; Neutral → gray/white cards.
- **Typography**: Clear hierarchy (headings, tables, cards); consistent spacing.
- **Security**: No sensitive data bypass; RBAC and tenant are enforced by the backend. UI only hides or shows actions for usability.
- **Dynamic UX**: Loading skeletons, empty states, toasts for success/error; buttons disabled during requests.

---

## UUID v4 Standardization

All `id` fields (employees, leave requests/approvals, audit logs, security correlation identifiers, and tenant-scoped entities) are UUID v4.

Implication for UI/API examples: you should treat all UUIDs as opaque values. The frontend never relies on UUID ordering or version bits.

---

## Example API Responses (UUID v4)

Employee (from `GET /api/employees`)
```json
{
  "id": "a6f1c2d3-2b4e-4d2a-9a1b-8d0a2b5c7e11",
  "employee_code": "E-1002",
  "first_name": "Noah",
  "last_name": "Employee",
  "work_email": "noah.employee@acme.example",
  "phone": "+15550002",
  "position": "Employee",
  "department": "Engineering",
  "hire_date": "2022-06-01",
  "status": "active"
}
```

Leave request (from `GET /api/leave/history`)
```json
{
  "id": "c0d1e2f3-a4b5-4c6d-8e9f-0123456789ab",
  "tenant_id": "f47ac10b-58cc-4372-a567-0e02b2c3d479",
  "employee_id": "a6f1c2d3-2b4e-4d2a-9a1b-8d0a2b5c7e11",
  "leave_type": "vacation",
  "start_date": "2026-03-20",
  "end_date": "2026-03-22",
  "status": "pending",
  "created_at": "2026-03-19T12:34:56.000Z"
}
```

Audit log entry (from `GET /api/audit-logs`)
```json
{
  "id": "e2f3a4b5-c6d7-4e8f-9012-3456789abcde",
  "user_id": "8c3e7a86-6cc6-4dbb-9b9f-3d2f1a6e2c11",
  "action": "audit_chain_broken",
  "entity_type": "audit_logs",
  "entity_id": null,
  "metadata": {
    "issueType": "CURRENT_HASH_MISMATCH",
    "brokenLogId": "e2f3a4b5-c6d7-4e8f-9012-3456789abcde",
    "correlation_id": "f3a4b5c6-d7e8-4f90-1234-56789abcdef0"
  },
  "created_at": "2026-03-19T12:35:00.000Z"
}
```

Security alert (from `GET /api/security/alerts`)
```json
{
  "id": "e2f3a4b5-c6d7-4e8f-9012-3456789abcde",
  "severity": "CRITICAL",
  "action": "audit_chain_broken",
  "correlation_id": "f3a4b5c6-d7e8-4f90-1234-56789abcdef0",
  "created_at": "2026-03-19T12:35:00.000Z"
}
```

---

## Navigation

- **Sidebar**: Collapsible; sections per module; role-aware (employee vs manager vs admin).
- **Top bar**: Tenant, role badge, Refresh, Logout.
- **Breadcrumbs**: Dashboard / … for nested pages.

### Role-based visibility

| Section          | Employee | Manager | Admin / Super Admin |
|------------------|----------|---------|----------------------|
| Dashboard        | ✓        | ✓       | ✓                    |
| Employees        | —        | ✓       | ✓                    |
| Leave & Approvals| ✓        | ✓       | ✓                    |
| Audit Logs       | —        | —       | ✓                    |
| Security Alerts  | —        | —       | ✓                    |
| Settings         | ✓        | ✓       | ✓                    |

---

## Module List (Paths, Purpose, RBAC, APIs)

### 1. Login & Registration

| Path        | Purpose              | Access   | APIs |
|-------------|----------------------|----------|------|
| `/login`    | Sign in              | Public   | `POST /api/auth/login` |
| `/register` | Redirects to `/login` | Public   | `POST /api/auth/register` (backend) |

- Forms: email + password only. Inline validation; error toasts.
- Login page shows default admin credentials for development.
- Tokens: access token in memory; refresh via HTTP-only cookie. No `localStorage`.

### 2. Dashboard

| Path         | Purpose                    | Access | APIs |
|--------------|----------------------------|--------|------|
| `/protected/dashboard` | Role-aware KPIs + charts + quick actions | All roles (UI varies by RBAC) | `GET /api/leave/history` (+ pending approvals for non-employee roles) |

- **UI**: KPI cards (leave pending/approved/rejected); pie chart (leave by status); Pending Approvals card (link to Leave); Quick Actions; Security note.
- **RBAC**: Pending approvals and Employees/Admin-only quick actions only for manager/admin/super_admin.

### 3. Employee Management

| Path                        | Purpose           | Access     | APIs |
|-----------------------------|-------------------|------------|------|
| `/protected/employee`       | List, search, pagination | Manager, Admin | `GET /api/employees?limit=&offset=` |
| `/protected/employee/new`   | Create employee   | Admin only | `POST /api/employees` |

- **Tables**: Code, Name, Email, Status. Client-side search; pagination (limit/offset).
- **Form (new)**: Zod validation (employee_code, email, first_name, last_name, phone E.164, position, department, join_date, status). Backend enforces tenant and uniqueness.

### 4. Leave Management

| Path                    | Purpose              | Access | APIs |
|-------------------------|----------------------|--------|------|
| `/protected/leave`      | History or pending approvals | All | `GET /api/leave/history`, `GET /api/leave/pending-approvals`, `POST /api/leave/:id/cancel`, `POST /api/leave/:id/approve`, `POST /api/leave/:id/reject` |
| `/protected/leave/new`  | Apply leave          | Employee | `POST /api/leave/apply` |

- **Employee**: Apply leave (Zod: leave_type, start_date, end_date, reason); my history; cancel pending.
- **Manager/Admin**: Pending approvals table; approve/reject with confirmation modal.
- **Validation**: End after start; start not in past. Backend enforces tenant and workflow.

### 5. Audit Logs

| Path                   | Purpose           | Access   | APIs |
|------------------------|-------------------|----------|------|
| `/protected/audit`| List, filters, verify chain | Admin only | `GET /api/audit-logs?from_date=&to_date=&user_id=&action=&entity_type=&limit=&cursor=&include_hash=`, `POST /api/audit-logs/verify` |

- **UI**: Filters (date range, user_id, action, entity_type, include_hash); Verify Hash Chain button and result (valid/broken, count); table with cursor “Load more”.
- **RBAC**: Non-admin sees “Access denied” and link back to Dashboard.

### 6. Security Alerts

| Path                        | Purpose        | Access   | APIs |
|-----------------------------|----------------|----------|------|
| `/protected/security`       | Same (alias)  | Admin only | Same |

- **UI**: Filters (severity, date range); table (time, severity, action, correlation, summary). CRITICAL rows highlighted.
- **RBAC**: Non-admin redirected or “Access denied”.

### 7. Settings

| Path                 | Purpose              | Access | APIs |
|----------------------|----------------------|--------|------|
| `/protected/settings`| Tenant/security info | All   | None (future) |

- **UI**: Read-only security toggles (rate limit, JWT refresh, tenant isolation); placeholder for tenant preferences and user management.

---

## Component Hierarchy

```
RootLayout
├── Login (standalone)
└── /protected/*
    └── ProtectedLayout (boot, role/tenant from JWT)
        └── ProtectedShell (ToastProvider, Sidebar, Navbar, Breadcrumbs, ToastHost)
            └── Page content (Dashboard, Employees, …)
```

### Shared UI

- **Card**, **Button**, **Badge**, **Table**, **Modal** (`src/components/ui/`)
- **Skeleton**, **TableRowSkeleton**, **CardSkeleton**, **EmptyState** (`src/components/ui/`)
- **ToastProvider**, **ToastHost**, **useToasts** (`src/components/feedback/`)
- **ProtectedShell**, **Sidebar**, **Navbar** (`src/components/app/`)

### Context & lib

- **ProtectedContext** / **useProtected()**: `tenant`, `role`, `loading`, `error` (after boot).
- **authUtils**: `decodeJwtPayload`, `getRoleFromToken` (UI only; backend is authoritative).
- **apiClient**: `apiRequest`, `apiLogout`; injects Bearer token only; retries on 401 with refresh.

---

## Validation & Security

- **Forms**: Inline validation with Zod where applicable (e.g. employee create, leave apply). Backend remains authoritative.
- **Tenant**: Never sent from form body or URL; derived from the signed JWT by the backend.
- **RBAC**: Backend returns 403 when role/ownership is insufficient; frontend hides actions for UX only.
- **Errors**: API errors surfaced via toasts or inline Badge; no sensitive details leaked.

---

## Navigation Diagram (high level)

```
/login
      ↓ (success, role-based)
/protected/dashboard
       ├── /protected/employee
       │       └── /protected/employee/new
       ├── /protected/leave
       │       └── /protected/leave/new
       ├── /protected/audit
       ├── /protected/security
       └── /protected/settings
```
