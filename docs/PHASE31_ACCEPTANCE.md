# GoAdmin Kit — Phase 3.1 Dashboard Acceptance

Date: 2026-11-12
Recommendation: **GO for Phase 3.2 planning/implementation after Phase 3.1 review and acceptance**.
No Phase 3.2 work has been started.

## Delivered

- Replaced the `/admin` session-only home with a real, responsive dashboard while
  retaining the Phase 2.2 logout and logout-all controls.
- Displays total/active administrator counts, total/active role counts, total
  security events, safe readiness category, 7/30-day UTC event trends, paginated
  recent operation events, and quick links from the current user's effective
  navigation and permissions. No login outcome trend or fabricated business data.
- Added a Dashboard Handler -> Service -> Repository module, registered at Go
  bootstrap. All three GET endpoints revalidate the database-backed Session and
  current `dashboard:view` permission before any Dashboard data access.
- Extended the same-origin Next.js proxy with three exact GET paths only; no
  client-chosen upstream or new mutation route.
- Included loading, empty, error and retry behavior; used semantic regions,
  visible status text, an accessible daily-data fallback for the dependency-free
  chart, and mobile-first responsive cards/activity rows.

## Changed and Added Files

Added:

- `backend/internal/modules/dashboard/model.go`
- `backend/internal/modules/dashboard/repository.go`
- `backend/internal/modules/dashboard/service.go`
- `backend/internal/modules/dashboard/handler.go`
- `backend/internal/modules/dashboard/service_test.go`
- `backend/tests/dashboard_test.go`
- `frontend/services/dashboard.ts`
- `frontend/tests/e2e/dashboard.spec.ts`
- `docs/PHASE31_ACCEPTANCE.md`

Updated:

- `backend/internal/bootstrap/app.go`, `backend/api/openapi.json`
- `frontend/app/admin/page.tsx`, `frontend/components/admin-shell.tsx`
- `frontend/lib/backend.ts`, `frontend/tests/proxy.test.ts`, `frontend/tests/openapi.test.ts`
- `scripts/verify-phase21.mjs`, `Makefile`
- `docs/ARCHITECTURE.md`, `docs/DATABASE.md`, `docs/API.md`,
  `docs/PHASE3_ROADMAP.md`, `TASKS.md`

## API and Data Semantics

| GET endpoint | Response data | Rules |
| --- | --- | --- |
| `/api/v1/admin/dashboard/summary` | administrator/active administrator, role/active role, security event totals; `service` ready/unavailable | Scalar count subqueries read the current PostgreSQL tables; only a safe readiness category is returned. |
| `/api/v1/admin/dashboard/activity` | `items,total,page,page_size` | Existing `security_events`, newest by `(created_at DESC,id DESC)`; optional page 1–1000 and page_size 1–50, defaults 1/10. Actor username is joined for display; a missing user is shown as a generic former administrator. |
| `/api/v1/admin/dashboard/trends?range=7d\|30d` | `range,points[{date,count}]` | Half-open UTC date range ending after today's UTC date, zero-filled to exactly 7 or 30 daily buckets. Only recorded operation events are counted. |

The existing `code/message/data` envelope and non-cacheable response behavior
are retained. Missing/invalid Session returns 401; a valid administrator without
`dashboard:view` gets 403 on each endpoint. Invalid pagination/range gets 400.
Database errors return a fixed 503 message. No raw SQL error, hostname, credential,
cookie, Session token or environment setting is returned. Quick links are
filtered by effective permission and assigned menus, but API authorization is
always independently enforced by Go.

## Actual Verification

- `cd backend && go test ./...`: passed (Go unit tests including UTC boundary
  and sparse-bucket tests).
- `make integration`: passed against real PostgreSQL using a new randomly named
  test schema. Dashboard fixtures reconciled exactly: empty initial activity,
  1 total/1 active initial admin and 2 system roles; after two test users and
  three test events, 3 total/2 active admins, 2 roles, 3 events, two recent
  seven/30-day events, activity pagination and explicit UTC-day placement.
  All three routes returned 401 without a Session and 403 without permission;
  malformed/unbounded queries returned 400. Authentication, migration lifecycle,
  RBAC and menus integration regressions also passed.
- `PATH=/Users/king/.nvm/versions/node/v24.12.0/bin:$PATH npm run build` in
  `frontend`: passed. The default local Node 20 binary does not meet the
  project's Node `>=24 <25` engine requirement and failed the first build on an
  ESM dependency; no lockfile or dependency version was changed.
- `PATH=/Users/king/.nvm/versions/node/v24.12.0/bin:$PATH make e2e-phase31`:
  **14/14 passed** across Playwright desktop and mobile projects with a real Go
  API, real Next.js app and a dedicated random-name PostgreSQL database. Both
  Dashboard tests verified API/UI statistics, 7/30-day chart, activity, quick
  navigation and error→retry; existing auth/session, RBAC, Phase 2.4 menus,
  security and status tests passed. The harness removed only its own test DB and
  stopped only its own temporary processes. An intermediate E2E test failed
  because a locator also matched Next.js's route announcer; the locator was
  scoped to the Dashboard alert, and the full suite passed on rerun.
- `PATH=/Users/king/.nvm/versions/node/v24.12.0/bin:$PATH make check`:
  **passed** after correcting the OpenAPI test's expected path sort order.
  Includes Go race tests and `go vet`, frontend lint/typecheck/24 unit tests,
  production builds and read-only smoke probes of current services. The earlier
  failing check was not counted as a pass.
- `git diff --check`: passed after the final code and documentation updates.

## Environment Safety and Limitations

- No new migration was created. Released SQL migrations 1–5 were untouched.
  The final read-only persistent-database check reported
  `schema_migrations=1,dirty=false` and `app_metadata.schema_version=1`.
  This existing stack cannot serve the new dashboard until a **separately
  reviewed, backed-up and explicitly authorized** upgrade to the current
  embedded version and application deployment; the real Dashboard was verified
  against isolated PostgreSQL instead.
- No `make up`, container restart, replacement or persistent-schema migration
  was run. Existing local `backend/bin` binaries were backed up before
  `make check` and restored afterward.
  The restored `admin`, `api`, `healthcheck` and `migrate` binaries have the
  same SHA-256 hashes as their pre-check backups.
- Summary totals are exact at one SQL statement's snapshot; activity count and
  page are separate statements and can differ transiently under concurrent
  writes. The existing schema has no global `(created_at,id)` index for operation
  events; if event volume grows, measure query plans before proposing a future
  migration. No database migration was introduced for this phase.
- Readiness is a safe `ready`/`unavailable` category. Login success/failure
  events are not recorded in `security_events`; login trends await Phase 3.4.
- The current project contains many untracked top-level directories, so Git's
  tracked `diff --stat` alone cannot enumerate every workspace file. This report
  lists the Phase 3.1-specific changes rather than inferring completeness from
  `git diff --stat`.

## Decision

**GO**, subject to human review of this acceptance report, for Phase 3.2.
Phase 3.1 was verified with real data, live authorization, and desktop/mobile
browser tests. Do not start 3.2 or upgrade the existing persistent database
without separate approval.
