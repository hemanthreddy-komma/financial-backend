# Finance Data Processing and Access Control Backend

A backend API for a finance dashboard system with role-based access control, financial record management, and dashboard analytics. Built with **zero external dependencies** — uses only Node.js 22 built-ins.

---

## Tech Stack

| Layer        | Choice                              | Reason                                      |
|--------------|-------------------------------------|---------------------------------------------|
| Runtime      | Node.js 22                          | Built-in SQLite and `node:crypto` eliminate all external deps |
| HTTP         | `node:http` (hand-rolled router)    | Demonstrates routing logic; no Express needed |
| Database     | `node:sqlite` (SQLite, built-in)    | Zero-config, file-based, perfect for this scope |
| Auth         | HS256 JWT via `node:crypto`         | Hand-rolled to show understanding, not hide behind libraries |
| Passwords    | PBKDF2 via `node:crypto`            | Industry-standard key derivation, no bcrypt dependency |

---

## Project Structure

```
finance-backend/
├── src/
│   ├── server.js              # HTTP server, request parsing, routing dispatch
│   ├── router.js              # Lightweight router (method + :param matching)
│   ├── routes.js              # All route definitions (auth, users, records, dashboard)
│   ├── database.js            # SQLite connection + schema init
│   ├── crypto.js              # JWT sign/verify, PBKDF2 hash/verify, UUID
│   ├── seed.js                # Bootstrap users and sample data
│   ├── middleware/
│   │   ├── auth.js            # authenticate, requireRole, requireMinRole
│   │   └── validate.js        # Input validation guards
│   └── services/
│       ├── userService.js     # User CRUD, login
│       ├── recordService.js   # Financial record CRUD + filtering
│       └── dashboardService.js# Aggregated analytics queries
├── tests/
│   └── test.js                # 62-assertion in-process test suite
├── finance.db                 # SQLite database (created on first run)
└── package.json
```

---

## Setup & Running

**Requirements:** Node.js >= 22.0.0 (for `node:sqlite`)

```bash
# 1. Clone / unzip the project
cd finance-backend

# 2. Seed the database (creates users + 40 sample records)
node --experimental-sqlite src/seed.js

# 3. Start the server
node --experimental-sqlite src/server.js
# → Running on http://localhost:3000

# 4. Run tests
node --experimental-sqlite tests/test.js
```

> The `--experimental-sqlite` flag is required for Node 22. Node 23+ may not need it.

**Default port:** `3000` — override with `PORT=8080 node --experimental-sqlite src/server.js`

---

## Seed Credentials

| Email                  | Password   | Role     |
|------------------------|------------|----------|
| admin@finance.local    | admin123   | admin    |
| alice@finance.local    | alice123   | analyst  |
| bob@finance.local      | bob123     | viewer   |

---

## API Reference

All protected endpoints require:
```
Authorization: Bearer <token>
```

### Authentication

#### `POST /api/auth/login`
```json
{ "email": "admin@finance.local", "password": "admin123" }
```
Returns `{ token, user }`.

#### `POST /api/auth/register` _(admin only)_
```json
{ "name": "Jane", "email": "jane@co.com", "password": "secret1", "role": "analyst" }
```

#### `GET /api/auth/me`
Returns the currently authenticated user.

---

### Users _(admin only)_

| Method | Path            | Description              |
|--------|-----------------|--------------------------|
| GET    | /api/users      | List users (paginated)   |
| GET    | /api/users/:id  | Get a single user        |
| PATCH  | /api/users/:id  | Update name/role/status  |

**Query params for GET /api/users:** `page`, `limit`, `role`, `status`

---

### Financial Records

| Method | Path               | Min Role | Description                    |
|--------|--------------------|----------|--------------------------------|
| GET    | /api/records       | viewer   | List records (filtered/paged)  |
| GET    | /api/records/:id   | viewer   | Get a single record            |
| POST   | /api/records       | admin    | Create a record                |
| PATCH  | /api/records/:id   | admin    | Update a record                |
| DELETE | /api/records/:id   | admin    | Soft-delete a record           |

**Query params for GET /api/records:**
- `type` — `income` or `expense`
- `category` — partial match
- `dateFrom`, `dateTo` — ISO date strings (`YYYY-MM-DD`)
- `search` — searches category and notes
- `page`, `limit`

**POST body:**
```json
{
  "amount": 4500.00,
  "type": "income",
  "category": "Product Sales",
  "date": "2025-03-15",
  "notes": "Optional description"
}
```

---

### Dashboard _(analyst + admin)_

| Method | Path                      | Description                              |
|--------|---------------------------|------------------------------------------|
| GET    | /api/dashboard/summary    | Total income, expenses, net balance      |
| GET    | /api/dashboard/categories | Totals grouped by category and type      |
| GET    | /api/dashboard/monthly    | Monthly income/expense/net trends        |
| GET    | /api/dashboard/weekly     | Weekly trends for last N weeks           |
| GET    | /api/dashboard/recent     | Most recent activity feed                |

**Query params:**
- `/summary`: `dateFrom`, `dateTo`
- `/categories`: `type`, `dateFrom`, `dateTo`
- `/monthly`: `year` (default: current year)
- `/weekly`: `weeks` (default: 8)
- `/recent`: `limit` (default: 10)

---

## Access Control Matrix

| Action                        | Viewer | Analyst | Admin |
|-------------------------------|:------:|:-------:|:-----:|
| Login                         | ✅     | ✅      | ✅    |
| View own profile (`/me`)      | ✅     | ✅      | ✅    |
| List/view financial records   | ✅     | ✅      | ✅    |
| Access dashboard analytics    | ❌     | ✅      | ✅    |
| Create/edit/delete records    | ❌     | ❌      | ✅    |
| Manage users                  | ❌     | ❌      | ✅    |

Access control is enforced via middleware (`authenticate`, `requireRole`, `requireMinRole`) applied at the route level, not inside service functions. This keeps business logic separate from authorization logic.

---

## Data Model

### `users`
| Column        | Type | Notes                              |
|---------------|------|------------------------------------|
| id            | TEXT | UUID primary key                   |
| name          | TEXT |                                    |
| email         | TEXT | Unique, lowercased on write        |
| password_hash | TEXT | `salt:pbkdf2hash` format           |
| role          | TEXT | `viewer`, `analyst`, or `admin`    |
| status        | TEXT | `active` or `inactive`             |
| created_at    | TEXT | SQLite datetime                    |
| updated_at    | TEXT | SQLite datetime                    |

### `financial_records`
| Column     | Type | Notes                              |
|------------|------|------------------------------------|
| id         | TEXT | UUID primary key                   |
| amount     | REAL | Must be > 0                        |
| type       | TEXT | `income` or `expense`              |
| category   | TEXT |                                    |
| date       | TEXT | `YYYY-MM-DD`                       |
| notes      | TEXT | Optional                           |
| created_by | TEXT | FK → users.id                      |
| deleted_at | TEXT | NULL = not deleted (soft delete)   |
| created_at | TEXT |                                    |
| updated_at | TEXT |                                    |

---

## Design Decisions & Assumptions

### Zero dependencies
The assignment emphasises backend thinking over framework knowledge. Using only Node.js built-ins demonstrates understanding of how HTTP, routing, authentication, and persistence actually work underneath the abstractions. The tradeoff is more boilerplate, but every line of code is explainable.

### Soft deletes
Financial records are soft-deleted (`deleted_at` timestamp) rather than hard-deleted. In real finance systems, records represent real transactions and must be auditable. Soft delete preserves history while hiding deleted rows from normal queries.

### Role hierarchy
Three roles with a clear hierarchy: `viewer < analyst < admin`. The `requireMinRole` middleware checks against this hierarchy, so a single guard covers all roles above the threshold. The `requireRole` middleware is used for exact matches (e.g., admin-only actions).

### Analysts cannot create/edit records
The assignment is ambiguous here. I chose to restrict record writes to admins only, since financial data integrity is important — analysts should read and interpret, not modify source data. This can be easily changed by swapping `requireRole("admin")` for `requireMinRole("analyst")` on those routes.

### Password security
PBKDF2 with 100,000 iterations and a random 16-byte salt per password. This is the same underlying algorithm as bcrypt/argon2 and is NIST-approved. Each hash stores its own salt in `salt:hash` format so no separate column is needed.

### JWT implementation
HS256 JWT signed with HMAC-SHA256 via `node:crypto`. The implementation follows the JWT spec (base64url header + payload + signature). Tokens expire in 24 hours. In production, the secret should come from an environment variable.

### Pagination
All list endpoints support `page` + `limit` query parameters. The `limit` is capped at 100 to prevent abuse. Response always includes a `pagination` object with `total`, `page`, `limit`, and `pages`.

### Test strategy
62 assertions covering: crypto primitives, user CRUD, record CRUD, filtering, soft delete, all dashboard aggregations, input validation, and pagination. Tests run in-process against an isolated SQLite file that is deleted after the run.

---

## Error Response Format

All errors return JSON with an `error` field and an appropriate HTTP status code:

```json
{ "error": "Validation failed", "details": ["amount must be a positive number"] }
```

| Status | Meaning                          |
|--------|----------------------------------|
| 400    | Bad input / validation failure   |
| 401    | Missing or invalid auth token    |
| 403    | Authenticated but not authorized |
| 404    | Resource not found               |
| 409    | Conflict (duplicate email, etc.) |
| 500    | Unexpected server error          |
