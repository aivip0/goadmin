# Phase 2.4 Acceptance Report

Date: 2026-11-12
Result: **GO for Phase 3 development**

Phase 2.4 implements menu management and permission-filtered dynamic navigation
on the existing Go/Gin, PostgreSQL, and Next.js architecture. No Phase 3 business
module was implemented in this phase.

## Delivered

- Added embedded Migration 5: typed menu definitions (`directory`, `page`,
  `external`), fixed component keys, system-menu marker, visibility/status index,
  menu audit target, dashboard permission, and the `menus:*` permission catalog.
- Implemented menu Handler -> Service -> Repository APIs for list/tree/detail,
  create/update/delete, ordering, role assignment, catalogs, and the current
  administrator's effective navigation tree.
- Added validation for parent directories, cycles, fixed route/component/
  permission pairings, HTTPS external URLs, icon allowlist, status, and role IDs.
  Writes use the existing metadata-row transaction lock and audit mechanism.
- Added an idempotent system-menu initializer that preserves existing menu edits.
- Extended the same-origin Next.js proxy using exact menu path/method rules.
- Added menu administration UI and nested responsive navigation driven by real
  `/menus/my`, current-user, and effective-permission API responses.
- Kept menu visibility separate from access control: Go checks current RBAC on
  every protected request; page-level permission checks remain in the frontend
  presentation layer and do not replace API authorization.

## Phase-Specific Files

New implementation and migration files:

- `backend/internal/modules/menus/model.go`
- `backend/internal/modules/menus/model_test.go`
- `backend/internal/modules/menus/repository.go`
- `backend/internal/modules/menus/service.go`
- `backend/internal/modules/menus/handler.go`
- `backend/migrations/000005_menus.up.sql`
- `backend/migrations/000005_menus.down.sql`
- `frontend/app/admin/menus/page.tsx`
- `frontend/components/admin-nav.tsx`
- `frontend/tests/e2e/menus.spec.ts`

Integration points and verification were updated in `backend/internal/bootstrap/app.go`,
`backend/internal/modules/iam/`, `backend/tests/`, `backend/migrations/migrate_test.go`,
`frontend/lib/backend.ts`, `frontend/services/admin.ts`, `frontend/components/admin-shell.tsx`,
`frontend/app/admin/page.tsx`, `frontend/tests/`, `scripts/verify-phase21.mjs`, and `Makefile`.
Project guidance is recorded in `docs/ARCHITECTURE.md`, `docs/DATABASE.md`,
`docs/API.md`, and `TASKS.md`. `DEVELOPMENT_SPEC.md` remains the unchanged source
of acceptance requirements.

## Database and API

Migration 5 extends the `menus` table introduced in Migration 2; no new table is
required because role assignments use `role_menus`. Existing Migration 2–4 files
were not edited. Internal pages use a server-controlled registry, and external
links are restricted to HTTPS. The navigation endpoint includes only active,
visible pages that match role-menu assignment and effective permission, plus
eligible ancestor directories. It omits empty directories; super-admins receive
all active, visible definitions.

Menu endpoints are documented in `docs/API.md`. Management APIs require a valid
database-backed Session and their specific `menus:view`, `menus:create`,
`menus:update`, `menus:delete`, or `menus:assign_roles` permission. Writes also
require the existing Origin and CSRF checks. The proxy does not accept arbitrary
upstream URLs or arbitrary nested paths.

## Verification

- `cd backend && go test ./...`: passed.
- `cd frontend && npm run lint`: passed.
- `cd frontend && npm run typecheck`: passed.
- `cd frontend && npm test`: 24 tests passed across 4 files.
- `npm run build`: passed; Next.js production build includes `/admin/menus`.
- `make integration`: passed against real PostgreSQL in randomly named isolated
  schemas. Verified migration 1 to latest (5), repeated up/data preservation,
  dirty/missing/behind/ahead readiness states, and menu CRUD/tree/authorization,
  role assignment, revocation, visibility, validation, auditing, and concurrent
  reorder behavior.
- `make e2e-phase24`: passed, 12 Playwright tests across desktop and mobile
  projects. Verified real login/API, menu CRUD, role assignment, filtered nested
  navigation, direct unauthorized page/API denial, immediate navigation removal
  after grant revocation, disabled-menu filtering, health/OpenAPI, and responsive
  admin shell behavior.
- `make check`: passed. This included Go race tests, `go vet`, frontend lint,
  TypeScript check, 24 frontend unit tests, backend/frontend production builds,
  and the read-only smoke checks against the existing services.
- `git diff --check`: passed.

## Safety and Regression

The persistent development database was not migrated or otherwise modified by
Phase 2.4. A final read-only query confirmed `schema_migrations=1, dirty=false`
and `app_metadata.schema_version=1`. PostgreSQL integration tests used isolated temporary schemas; browser
E2E used a cryptographically random, dedicated temporary database and removed
only that test database after stopping its own processes. No `make up` was run.
Existing containers were not restarted or replaced. Phase 1 health/OpenAPI and
Phase 2.1–2.3 authentication/RBAC regression checks passed as part of the
integration and browser suites.

## Remaining Risks

- The proxy intentionally does not supply a browser-derived client IP to Go.
  For production IP-based rate limiting, deploy a controlled gateway that strips
  and rebuilds forwarding headers, then explicitly configure its trusted CIDRs.
- Migration 5 down SQL removes system menu and permission seed data; rollback is
  destructive and should only be considered after a reviewed backup and explicit
  operational approval. It was tested only in isolated databases.
- Applying Migration 5 to the persistent development database remains a separate
  reviewed operation and is not authorized by this acceptance.

## Phase 3 Decision

**GO** to begin Phase 3 development. Phase 2.4 scope is complete, its real
PostgreSQL and browser acceptance paths passed, and no blocking issue was found.
This GO authorizes development only; it does not authorize upgrading the
persistent database, changing running containers, or deploying to production.
