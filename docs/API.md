# Dokumentasi API HRIS (sesuai implementasi backend)

Dokumen ini menggambarkan endpoint HTTP yang benar-benar terpasang di Express (`backend/src/app.js`, `backend/src/routes/index.js`) beserta autentikasi, RBAC, validasi, dan bentuk respons/error yang dipakai di kode.

**Base path API:** `/api`  
**Health (di luar `/api`):** `GET /health`

**Stack:** Node.js, Express 5, PostgreSQL, JWT access token + refresh token di cookie `httpOnly`.

---

## 1. Ringkasan proses bisnis (domain)

- **Karyawan:** CRUD karyawan (soft delete), pembuatan akun login sekaligus password sementara, reset password admin, nonaktifkan akun, profil sesi (`/employees/me`).
- **Divisi:** Master data divisi; digunakan saat membuat/mengubah karyawan dan konfigurasi persetujuan cuti per divisi.
- **Cuti:** Pengajuan (JSON atau `multipart` dengan lampiran), pembatalan oleh pemohon, persetujuan/penolakan oleh approver sesuai **alur approval per divisi** (langkah berurutan, satu approver per langkah).
- **RBAC:** Izin disimpan di database; setiap request terproteksi memuat daftar permission role; menu dinamis mengikuti mapping role ↔ menu.
- **Audit & keamanan:** Log audit append-only (dengan verifikasi rantai hash); alert keamanan dari pola aktivitas mencurigakan.

**Tidak ada modul absensi** di sistem saat ini.

---

## 2. Konvensi umum

### 2.1 Header

| Header | Keterangan |
|--------|------------|
| `Authorization` | `Bearer <access_token>` untuk endpoint terproteksi |
| `Content-Type` | `application/json` untuk body JSON |
| `Cookie` | Browser/client mengirim cookie `refresh_token` pada `POST /api/auth/refresh` dan `POST /api/auth/logout` (`credentials: 'include'`) |
| `x-request-id` | Opsional; ID permintaan untuk logging |

CORS mengizinkan header: `Content-Type`, `Authorization`, `x-request-id`, dengan `credentials: true`.

### 2.2 Body JSON

Ukuran maksimal body JSON: **1 MB** (`express.json({ limit: "1mb" })`).

### 2.3 Respons sukses

```json
{
  "success": true,
  "message": "string",
  "data": {}
}
```

`data` boleh tidak ada (misalnya logout).

### 2.4 Respons error (AppError / error handler)

```json
{
  "success": false,
  "message": "string",
  "error_code": "STRING_SNAKE",
  "details": {}
}
```

Contoh kode umum: `INVALID_BODY`, `INVALID_PARAMS`, `INVALID_CREDENTIALS`, `ACCESS_DENIED`, `NOT_FOUND`, `RATE_LIMITED`, `INTERNAL_ERROR`.

### 2.5 Rate limiting

Dikonfigurasi lewat env (lihat `backend/src/config/env.js`):

- **Login:** `RATE_LIMIT_LOGIN_MAX` per `RATE_LIMIT_WINDOW_MS` (default 5 / 60_000 ms), per user atau IP.
- **Refresh:** `RATE_LIMIT_REFRESH_MAX` per window (default 20).
- **POST/PUT/PATCH/DELETE:** `RATE_LIMIT_WRITE_MAX` per window (default 30).
- **GET sensitif** (audit logs, security alerts): `RATE_LIMIT_SENSITIVE_GET_MAX` per window (default 60).

Respons limit: **429** dengan `error_code`: `RATE_LIMITED`.

### 2.6 Alur autentikasi terproteksi

Untuk hampir semua route di bawah `/api` (kecuali auth publik):

1. `authenticateAccessToken` — wajib `Authorization: Bearer ...`, JWT harus berisi `sub`/`userId` dan `roleId`/`role_id`.
2. `enforcePasswordChange` — jika JWT menandai `must_change_password: true`, request ditolak **403** `PASSWORD_CHANGE_REQUIRED` (kecuali user memanggil `POST /api/auth/change-password` yang tidak memakai middleware ini).
3. `loadRolePermissions` — mengisi `req.permissions` (array nama permission). Role tidak aktif → **403** `ROLE_NOT_ALLOWED`. Kegagalan load permission → akses ditolak lewat middleware authorize (**403** `ACCESS_DENIED`).

Permission khusus: **`*`** = semua izin.

### 2.7 Cookie refresh token

- Nama: `refresh_token`
- `httpOnly`, `path: /api/auth`
- `secure` dan `sameSite` mengikuti `NODE_ENV` (production: `secure: true`, `sameSite: strict`)

Setelah **ganti password berhasil**, cookie refresh dibersihkan dan user harus login lagi.

---

## 3. Endpoint

### 3.1 Health

| Method | Path | Auth | Deskripsi |
|--------|------|------|-----------|
| GET | `/health` | Tidak | Cek hidup server |

**Respons:** `{ "success": true, "message": "healthy" }`

---

### 3.2 Auth — `/api/auth`

| Method | Path | Auth | Rate limit | Deskripsi |
|--------|------|------|------------|-----------|
| POST | `/api/auth/login` | Tidak | login | Login; set cookie refresh; respons berisi access token |
| POST | `/api/auth/refresh` | Cookie refresh | refresh | Rotasi refresh; respons berisi access token baru |
| POST | `/api/auth/logout` | Tidak (opsional) | write | Revoke + hapus cookie refresh |
| POST | `/api/auth/change-password` | Bearer | write | Ganti password; clear cookie refresh |

**Body login**

```json
{
  "email": "user@example.com",
  "password": "min 8 karakter"
}
```

**Body change-password**

```json
{
  "old_password": "string",
  "new_password": "min 8 karakter"
}
```

**Respons sukses login / refresh**

```json
{
  "success": true,
  "message": "Logged in | Refreshed",
  "data": { "accessToken": "jwt..." }
}
```

**Respons sukses logout / change-password:** `success`, `message`; tanpa `data` (atau pesan meminta login ulang setelah ganti password).

> **Catatan:** `register` ada di `authController` tetapi **tidak** dipasang di `authRoutes`; tidak ada endpoint publik register di router saat ini.

---

### 3.3 Menu & permission UI — `/api/menu`

| Method | Path | Middleware | Deskripsi |
|--------|------|------------|-----------|
| GET | `/api/menu` | `authenticateAccessToken`, `enforcePasswordChange`, `loadRolePermissions` | Menu untuk role + daftar nama permission user |

**Respons data**

```json
{
  "menu": [ { "path": "...", "...": "..." } ],
  "permissions": ["employee.read", "..."]
}
```

Item menu dengan `path` `/protected/users` difilter di server (legacy).

---

### 3.4 RBAC admin — `/api/rbac`

Semua route membutuhkan Bearer + enforce password + load permissions + **`rbac.manage`**.

| Method | Path | Rate limit | Deskripsi |
|--------|------|------------|-----------|
| GET | `/api/rbac/meta` | — | Role (dengan `permission_ids`, `menu_ids`), daftar permissions, daftar menus |
| POST | `/api/rbac/roles` | write | Buat role |
| PATCH | `/api/rbac/roles/:id` | write | Update role (`:id` = UUID role) |
| PUT | `/api/rbac/roles/:id/permissions` | write | Ganti penuh permission role |
| PUT | `/api/rbac/roles/:id/menus` | write | Ganti penuh menu role |

**POST `/roles` body (validasi manual di controller)**

- `name` (string, wajib, akan di-`trim().toLowerCase()`)
- `description` (opsional)
- `is_active` (opsional boolean; default perilaku create: aktif)

**PATCH `/roles/:id` body (parsial)**

- `name`, `description`, `is_active`
- Role sistem dengan permission `*` tidak boleh dinonaktifkan → **403** `SYSTEM_ROLE_PROTECTED`

**PUT permissions body**

```json
{ "permission_ids": ["uuid", "..."] }
```

**PUT menus body**

```json
{ "menu_ids": ["uuid", "..."] }
```

---

### 3.5 Daftar role (pilihan form) — `/api/roles`

| Method | Path | Permission (salah satu) | Deskripsi |
|--------|------|-------------------------|-----------|
| GET | `/api/roles` | `rbac.manage` **atau** `employee.create` **atau** `employee.update` | Role aktif untuk dropdown |

**Respons:** `data.roles`

---

### 3.6 Karyawan — `/api/employees`

Middleware umum: `authenticateAccessToken`, `enforcePasswordChange`, `loadRolePermissions`.

| Method | Path | Permission / catatan | Rate limit |
|--------|------|------------------------|------------|
| GET | `/api/employees/me` | Semua user terautentikasi | — |
| PATCH | `/api/employees/me` | Semua user terautentikasi | write |
| GET | `/api/employees` | `employee.read` | — |
| GET | `/api/employees/:id` | `employee.read` **atau** `employee.read.self` + **hanya data diri** | — |
| POST | `/api/employees` | `employee.create` | write |
| PATCH | `/api/employees/:id` | `employee.update` | write |
| PUT | `/api/employees/:id` | Alias PATCH | write |
| DELETE | `/api/employees/:id` | `employee.delete` | write |
| POST | `/api/employees/:id/reset-password` | `rbac.manage` | write |
| POST | `/api/employees/:id/deactivate` | `rbac.manage` | write |

**Query list:** `limit` (1–100, default 25), `offset` (≥ 0, default 0).

**POST create body**

| Field | Tipe | Keterangan |
|-------|------|------------|
| `email` | email | |
| `employee_code` | string 1–50 | |
| `first_name`, `last_name` | string 1–100 | |
| `phone` | string | E.164 normalisasi di server |
| `position`, `department` | string 1–100 | |
| `division_id` | UUID | Divisi harus ada |
| `join_date` | date | Tidak boleh di masa depan (date-only) |
| `status` | enum | `active` \| `inactive` \| `terminated` (default `active`) |
| `role_id` | UUID | |

**Respons create:** `data.employee` (objek karyawan ter-map) dan `data.credentials`: `{ "email", "temporary_password" }`.

**PATCH/PUT update:** body sama seperti create tetapi **semua field opsional** (parsial).

**Objek karyawan (API)** termasuk antara lain: `id`, `employee_code`, `email`, `first_name`, `last_name`, `phone`, `position`, `department`, `division_id`, `join_date`, `status`, `auth_user_id`, `user_is_active`, `role_id`, `role_name`.

**PATCH `/me` body:** `email`, `first_name`, `last_name`.

**POST `/:id/reset-password` body (opsional)**

- Kosong / tanpa `new_password` → server **generate** password kuat + `must_change_password` untuk user target; respons menyertakan `temporary_password`.
- Jika `new_password` diisi → harus memenuhi kebijakan kuat (huruf besar/kecil/angka, min 8).

**POST `/:id/deactivate`:** tidak memerlukan body; tidak boleh menonaktifkan user dengan permission `*`.

---

### 3.7 Divisi — `/api/divisions`

| Method | Path | Permission |
|--------|------|------------|
| GET | `/api/divisions` | `employee.create` **atau** `employee.update` **atau** `rbac.manage` |
| POST | `/api/divisions` | `rbac.manage` |
| PATCH | `/api/divisions/:id` | `rbac.manage` |
| DELETE | `/api/divisions/:id` | `rbac.manage` |

**Body create/update:** `{ "name": "string 1–100" }`

**Respons:** `data.divisions` / `data.division` / `data` hasil delete sesuai controller.

---

### 3.8 Cuti — `/api/leave`

Middleware umum untuk route terproteksi: auth + enforce password + load permissions (kecuali disebut lain).

**Jenis cuti (`leave_type`):** `vacation` | `sick` | `unpaid` | `personal`  
**Tanggal:** string `YYYY-MM-DD`; `end_date` ≥ `start_date`; `start_date` tidak boleh di masa lalu (validasi Zod).

| Method | Path | Permission | Catatan |
|--------|------|------------|---------|
| POST | `/api/leave` | `leave.create` | Sama dengan `/apply` |
| POST | `/api/leave/apply` | `leave.create` | |
| POST | `/api/leave/:id/cancel` | `leave.create` | Pemohon/pemilik |
| POST | `/api/leave/:id/approve` | `leave.approve` | |
| POST | `/api/leave/:id/reject` | `leave.approve` | |
| GET | `/api/leave/approver-options` | `leave.create` | Opsi approver |
| GET | `/api/leave/approval-configs/meta` | `rbac.manage` | Meta konfigurasi |
| GET | `/api/leave/approval-configs/:divisionId` | `rbac.manage` | |
| PUT | `/api/leave/approval-configs/:divisionId` | `rbac.manage` | Upsert |
| GET | `/api/leave/history` | `leave.read` | Riwayat untuk user login |
| GET | `/api/leave/pending-approvals` | `leave.approve` | Antrian persetujuan |
| GET | `/api/leave/non-pending-history` | `leave.approve` | Riwayat non-pending (scoped service) |
| GET | `/api/leave/attachments/:attachmentId/file` | `leave.read` | **File biner** (bukan JSON envelope) |
| GET | `/api/leave/dashboard-summary` | `leave.read` | Ringkasan cuti dashboard |

**Body apply (JSON atau multipart field teks)**

```json
{
  "leave_type": "vacation",
  "start_date": "2025-03-22",
  "end_date": "2025-03-24",
  "reason": "opsional, max 1000"
}
```

**Multipart:** `Content-Type: multipart/form-data`; field file: **`attachments`** (array), maks **5** file, **5 MB** per file, MIME: `image/jpeg`, `image/png`, `image/webp`, `application/pdf`.

**Query `history` / `non-pending-history`:** `limit` (1–100, default 30).

**PUT approval-config body**

```json
{
  "name": "string 1–200",
  "steps": [
    { "step_order": 1, "approver_user_id": "uuid" }
  ]
}
```

Aturan: `step_order` berurutan dari 1; tidak ada duplikat `approver_user_id`.

**Error bisnis cuti (contoh):** `LEAVE_OVERLAP` (409), `LEAVE_DUPLICATE` (409), `INVALID_APPROVAL_CONFIG`, `DIVISION_REQUIRED`, `INVALID_APPROVER_SELECTION`, `ACCESS_DENIED` untuk approver/skip langkah, dll. (lihat `leaveService.mapDbErrorToSafeAppError`).

**GET attachment:** respons file dengan `Cache-Control: no-store`, `Content-Disposition: inline`.

---

### 3.9 Dashboard — `/api/dashboard`

Semua route: auth + enforce password + **`leave.read`**.

| Method | Path | Query (validasi) |
|--------|------|------------------|
| GET | `/api/dashboard/summary` | `month?` (1–12), `year?` (2000–2100), `page?`, `limit?` |
| GET | `/api/dashboard/leave-list` | sama |
| GET | `/api/dashboard/leave-stats` | sama |
| GET | `/api/dashboard/divisions` | — |
| GET | `/api/dashboard/calendar` | `month?`, `year?`, `page?`, `limit?` |

Default query: `page=1`, `limit=10` (max 100).

Bentuk `data` bergantung pada service (summary, list, stats, dll.).

---

### 3.10 Audit logs — `/api/audit-logs`

Middleware: auth + enforce password + **`audit.read`**.

| Method | Path | Rate limit | Deskripsi |
|--------|------|------------|-----------|
| GET | `/api/audit-logs` | sensitive GET | Daftar log (cursor pagination) |
| POST | `/api/audit-logs/verify` | write | Verifikasi rantai hash (batch internal `pageSize: 500`) |

**Query GET**

| Parameter | Keterangan |
|-----------|------------|
| `from_date`, `to_date` | `YYYY-MM-DD` (opsional) |
| `user_id` | UUID (opsional) |
| `action` | string max 200 (opsional) |
| `entity_type` | string max 100 (opsional) |
| `limit` | 1–100, default 25 |
| `cursor` | string (opsional) |
| `include_hash` | boolean (opsional, default false) |

**Respons:** `data.records` (tiap record: `id`, `user_id`, `action`, `entity_type`, `entity_id`, `metadata`, `created_at`, opsional `hash`), `data.nextCursor`.

**POST verify respons:** `data.valid`, `data.checked`, dan jika tidak valid `data.issueType`. Jika tidak valid, server dapat menulis security alert `CRITICAL`.

---

### 3.11 Security alerts — `/api/security`

Middleware: auth + enforce password + **`security.read`**.

| Method | Path | Rate limit |
|--------|------|------------|
| GET | `/api/security/alerts` | sensitive GET |

**Query**

| Parameter | Keterangan |
|-----------|------------|
| `severity` | `LOW` \| `MEDIUM` \| `HIGH` \| `CRITICAL` |
| `from_date`, `to_date` | `YYYY-MM-DD` |
| `pattern` | string max 200 |
| `limit` | 1–100, default 25 |
| `cursor` | opsional |

**Respons:** `data.records` (berisi `id`, `action`, `severity`, `pattern`, `correlation_id`, `metadata`, `created_at`), `data.nextCursor`.

---

## 4. Permission yang dipakai router (referensi cepat)

| Permission | Digunakan di antara lain |
|------------|---------------------------|
| `employee.read` | List semua karyawan, akses penuh GET by id |
| `employee.read.self` | GET karyawan by id hanya untuk diri sendiri |
| `employee.create` | Buat karyawan; akses GET divisions; GET `/api/roles` |
| `employee.update` | Update karyawan; GET divisions; GET `/api/roles` |
| `employee.delete` | Hapus karyawan |
| `leave.create` | Ajukan/batal cuti; approver options |
| `leave.read` | Riwayat cuti, lampiran, dashboard leave, dashboard API |
| `leave.approve` | Approve/reject, pending approvals, non-pending history |
| `rbac.manage` | Divisi CRUD, reset password, deactivate, RBAC meta/roles, approval config cuti |
| `audit.read` | Audit logs + verify chain |
| `security.read` | Security alerts |

---

## 5. Referensi kode

- Mount router: `backend/src/routes/index.js`
- Aplikasi & prefix `/api`: `backend/src/app.js`
- Validasi request: `backend/src/modules/*/validations/*.js`
- Envelope sukses: `backend/src/utils/response.js`
- Error: `backend/src/middlewares/errorHandler.js`, `backend/src/utils/errors.js`

Jika perilaku runtime tidak sesuai dokumen ini, **implementasi di repositori ini yang menjadi sumber kebenaran**.
