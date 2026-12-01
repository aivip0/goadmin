# Phase 2.2 acceptance — 2026-11-12

Phase: 2.2 administrator authentication and database Sessions.

完成的功能: Explicit one-time first-administrator CLI; Argon2id verification
with dummy check for nonexistent users; real login/me/logout/logout-all via the
existing CSRF-protected Gin router and Next same-origin proxy; hash-only database
Sessions, absolute and idle expiry, per-request user/status/version validation;
persistent account and trusted peer-IP login limits; accessible real login form
and session-checked `/admin` home. No user/role/menu management UI was added.

新增文件:

- `backend/cmd/admin/main.go`
- `backend/internal/modules/auth/{model,password,repository,service,handler,service_test}.go`
- `backend/migrations/000003_login_protection.{up,down}.sql`
- `backend/tests/auth_test.go`
- `frontend/services/auth.ts`, `frontend/app/login/page.tsx`, `frontend/app/admin/page.tsx`
- `frontend/tests/e2e/auth.spec.ts`
- `docs/PHASE22_ACCEPTANCE.md`

修改文件:

- `README.md`, `.env.example`, `Makefile`, `TASKS.md`, `docker-compose.yml`
- `backend/Makefile`, `backend/go.mod`, `backend/go.sum`, `backend/api/openapi.json`
- `backend/internal/bootstrap/app.go`, `backend/internal/core/config/config.go`, `backend/internal/core/security/security.go`
- `backend/migrations/migrate_test.go`, `backend/tests/database_test.go`
- `frontend/package.json`, `frontend/package-lock.json`, `frontend/lib/backend.ts`, `frontend/app/globals.css`
- `frontend/tests/{openapi,proxy}.test.ts`, `frontend/tests/e2e/security.spec.ts`
- `scripts/verify-phase21.mjs`, `deploy/docker/backend.Dockerfile`
- `docs/{ARCHITECTURE,DATABASE,API,DEVELOPMENT,DEPLOYMENT}.md`

数据库变更: Version 3 creates `auth_login_limits` (UUID ID; unique 32-byte
hash of namespaced account or peer IP; request window, counts, backoff, UTC
timestamps). Version 2 is unmodified. Administrator bootstrap inserts an
`auth_initialized` metadata marker, one admin, one singleton super-admin role
and membership in one transaction. Session raw tokens (32 CSPRNG bytes, base64url
in browser HttpOnly Cookie only) are SHA-256 digests in `admin_sessions`.
Absolute expiry defaults 12h, idle expiry defaults 30m; each valid request
updates last_seen_at. Logout writes revoked_at before clearing the Cookie;
logout-all revokes every session under a user lock. Disabled users, changed
auth_version, expired/idle/revoked Sessions immediately fail on next request.
No migration was applied to persistent public.

API 接口: POST `/api/v1/auth/login` accepts username/password JSON, CSRF header,
CSRF Cookie and allowed Origin; returns user ID/name/email/display name, sets
HttpOnly session Cookie, clears prior CSRF Cookie. GET `/api/v1/auth/me` verifies
the database Session. POST `/api/v1/auth/logout` idempotently revokes current
Session. POST `/api/v1/auth/logout-all` requires authentication and revokes every
Session. Mutations all pass existing CSRF guard. Credentials errors are the same
401/40101 for unknown, wrong or disabled users; 429/42900 has Retry-After.
No password, raw token, hash or CSRF token appears in logs or auth JSON.

管理员初始化: Back up and separately approve upgrading the selected DB to latest
version first. Provide `ADMIN_INIT_DATABASE` matching `POSTGRES_DB`, plus
`ADMIN_INIT_USERNAME`, `ADMIN_INIT_EMAIL`, `ADMIN_INIT_PASSWORD` and optional
`ADMIN_INIT_DISPLAY_NAME` via secure process environment; invoke
`make admin-create` / `cd backend && go run ./cmd/admin create`. The command
prints the host/port/database/user target, never the password, never runs a
migration, refuses stale schema and prevents repeated bootstrap. There is no
default account or password. Password policy is 15+ characters / <=128 bytes,
Argon2id v19 m=65536 KiB t=3 p=1 with random 16-byte salt and 32-byte output.

登录保护: PostgreSQL atomic buckets cap each normalized account at 20 attempts
per minute and each immediate peer IP at 120/minute. Five consecutive failures
cause exponential backoff (max 60 seconds); inactivity resets failures after
15 minutes, and a successful login clears account failures atomically with
Session creation. Four concurrent password hashes maximum per API process.
The Next proxy does not assert a browser IP, so all browser clients share its
peer-IP bucket until a controlled trusted-proxy design is deployed. The account
bucket remains reliable in the current topology. No arbitrary client XFF is trusted.

测试结果:

- `make check`: PASS. Go race tests, vet, frontend lint/typecheck, 23 Vitest
  tests (4 suites), Go/Next production builds, and running Phase 1 smoke.
- `make integration`: PASS. 3 real PostgreSQL integration tests using random
  schemas: 1 -> 2 -> 3 upgrade, repeated migration, dirty/mismatch, concurrent
  one-time bootstrap, Session hash/expiry/idle/revoke/status/version, concurrent
  login/logout and logout-all, forced transaction rollback, persistent failure
  backoff, failure-count reset, HTTP CSRF/health/OpenAPI regression.
- `make e2e-phase22`: PASS, 8 desktop/mobile tests using real Go API, Next and
  random isolated PostgreSQL DB. Login, wrong password, CSRF/Origin rejection,
  HttpOnly and JS-inaccessible Cookie, page refresh, real me, logout/replay and
  logout-all verified. Test-only credentials generated in memory; test DB removed.
- `make e2e-phase21`: PASS, 6 previous security/status browser tests, 2 new auth
  tests intentionally skipped without E2E_AUTH. `docker compose config --quiet`:
  PASS. Desktop/mobile screenshots visually inspected.

未完成事项: Users, Roles, Permissions, RBAC and Menus belong to Phase 2.3.
No full Dashboard, CRUD or general Auth management UI. Existing persistent
development DB has not been approved for upgrade and its running API/frontend
containers still serve their original Phase 1 binaries. Before deploying Phase
2.2 there, perform reviewed backup and migration 1 -> 3, then explicit admin
initialization and controlled service deployment; never use `make up` as a
substitute for this decision.

已知问题: Expired Sessions and old login-limit buckets are rejected but not yet
purged by a retention job; disk usage requires planned maintenance. Proxy-level
IP throttling is shared by all clients behind Next; a controlled edge is needed
for per-browser IP throttling. No account password recovery or RBAC enforcement
exists yet. Existing npm dependency audit reports seven moderate development
tooling advisories; no automatic major-version upgrade was performed.

验收结论: **GO for Phase 2.3 development**. Phase 2.2 code and its real isolated
end-to-end chain are verified. This is **not authorization to migrate/deploy to
the persistent development DB**. Before/after read-only checks: same three
container IDs; public `schema_migrations=1/false`, same core UUID and timestamps,
only `app_metadata` and `schema_migrations` in public. Phase 1 behavior and Phase
2.1 security/browser regression pass.
