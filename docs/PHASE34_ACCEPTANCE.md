# Phase 3.4 — Audit and Login Logs Acceptance

Date: 2026-11-13. Scope: Phase 3.4 only. Phase 3.3 Media behavior is frozen;
production deployment remains NO-GO under its independent acceptance gate.

## Delivered and dependencies

1. Versioned Migration 8 follows the accepted v7 schema. It extends operation
   events without rewriting old rows, creates classified login history and
   bounded search indexes, adds two permissions and registered menu keys.
2. Auth records success with Session creation, failure with failure accounting,
   and rate limiting with the persistent request bucket. Unknown usernames are
   not stored. IAM/Menu/Settings success events retain their business transaction
   and gain safe request context. No Media implementation code was changed.
3. `logs` Handler -> Service -> Repository exposes two paginated lists and two
   UUID details. Each route independently checks a live Session and the
   corresponding `audit:view` or `login_logs:view` grant; invalid filters are
   rejected, DB errors become a generic response. The proxy only admits exact
   GET paths. System navigation seeds are idempotent.
4. Desktop/mobile pages have UTC date/user/action or outcome filters, bounded
   pagination, details, loading/empty/error/retry states. Dashboard additionally
   counts login successes/failures and zero-fills 7/30-day UTC login buckets
   from real `login_events`. No Profile or Articles code was added.

Dependencies, in order: v8 schema -> Auth writes and transactional audit context
-> protected reads -> route/menu registration and same-origin proxy -> UI and
dashboard aggregates -> isolated integration and browser tests.

## Files

Added: `backend/migrations/000008_logs.{up,down}.sql`,
`backend/internal/core/audit/{context,context_test}.go`,
`backend/internal/modules/logs/{model,repository,service,handler,service_test}.go`,
`backend/tests/logs_test.go`, `frontend/services/logs.ts`,
`frontend/components/log-view.tsx`, `frontend/app/admin/{audit-logs,login-logs}/page.tsx`,
`frontend/tests/e2e/logs.spec.ts`, this report.

Changed: `backend/internal/modules/auth/{model,repository,service,handler,service_test}.go`,
`backend/internal/modules/{iam,menus,settings}/{handler,repository}.go` where
applicable, `backend/internal/modules/menus/model.go`, `backend/internal/bootstrap/app.go`,
`backend/internal/modules/dashboard/{model,repository,service}.go`,
`backend/migrations/migrate_test.go`, `backend/tests/{database,rbac,dashboard,settings,media}_test.go`,
`backend/api/openapi.json`, `frontend/{lib/backend.ts,components/admin-nav.tsx,app/admin/page.tsx,services/dashboard.ts,tests/openapi.test.ts,tests/proxy.test.ts}`,
`scripts/verify-phase21.mjs`, `Makefile`, `TASKS.md`,
`docs/{ARCHITECTURE,DATABASE,API,PHASE3_ROADMAP}.md`.
The Media test assertion was updated solely to account for a new latest
migration; `backend/internal/modules/media/` and released migrations 1–7
were not edited. Most project files are already untracked in this workspace,
so `git diff --stat` is not a complete changed-file inventory.

## Database and API

`security_events` gains nullable `request_method`, route-template
`request_path`, `client_ip INET`, allowlisted browser-family `user_agent` and
`outcome`. Existing events read as successful without invented HTTP context.
`login_events` has UUID ID, nullable admin user FK, known/unknown account
classification, success/failure/rate_limited outcome, optional parsed client IP,
browser family and UTC timestamp. There is no raw username, password, token,
Cookie, CSRF value or full user agent. Events are append-only via application
APIs. Down 8 refuses any log history, enriched operation event, grant or menu.

| API | Live grant | Filter/result |
| --- | --- | --- |
| `GET /api/v1/admin/audit-logs` | `audit:view` | UTC inclusive dates, user UUID, exact action, page |
| `GET /api/v1/admin/audit-logs/:id` | `audit:view` | Redacted event detail |
| `GET /api/v1/admin/login-logs` | `login_logs:view` | UTC inclusive dates, user UUID, classified outcome, page |
| `GET /api/v1/admin/login-logs/:id` | `login_logs:view` | Redacted event detail |

Default 30-day UTC window, at most 366 days, page 1–1000, page size 1–50
(default 20), stable `(created_at DESC,id DESC)` ordering. There is no export,
write or automatic retention endpoint. Dashboard's existing three GET routes
remain `dashboard:view` protected and add backward-compatible login fields.

## Actual verification

All DB test targets were random schemas/databases in a newly created tmpfs
`postgres:16-alpine` container named `goadmin-phase34-pg` on
`127.0.0.1:15434`; no existing development database or container was a test
target. Test credentials were isolated and not production configuration.
After verification, `docker stop goadmin-phase34-pg` stopped and auto-removed
only the disposable tmpfs test container; no persistent volume was attached.

| Command | Result |
| --- | --- |
| `RUN_DB_TESTS=1 POSTGRES_HOST=127.0.0.1 POSTGRES_PORT=15434 POSTGRES_USER=phase34 POSTGRES_DB=phase34 go test ./... -count=1` in `backend/` with isolated password in environment | PASS: all packages, real v1->v8 upgrade/repeat/readiness, Auth/IAM/Menu/Settings/Media regression, transactional log writes, concurrent login inserts, 401/403, filters, pagination, down protection, UTC dashboard fixtures. |
| `PATH=<Node 24.12.0 bin> E2E_AUTH=1 E2E_RBAC=1 E2E_MENUS=1 E2E_DASHBOARD=1 E2E_SETTINGS=1 E2E_LOGS=1 E2E_DB_CONTAINER=goadmin-phase34-pg ... node scripts/verify-phase21.mjs` | PASS: 18 desktop/mobile real Go + Next + PostgreSQL tests; 6 Media-specific tests intentionally skipped because this run did not enable Media storage. Includes login outcomes, filters, detail, navigation, 401/403 and prior Auth/RBAC/Menu/Dashboard/Settings regressions. Random E2E database was removed. |
| `PATH=<Node 24.12.0 bin> make check` | PASS: Go race and vet, frontend lint/typecheck, 27 Vitest tests including exact log proxy allowlist, Go/Next production builds and read-only existing-stack smoke. The smoke checks the existing running stack, not v8 deployment. |
| `git diff --check` | PASS for tracked changes; most repository files are untracked and outside Git's check scope. |

The first E2E run failed only because its test assumed a historic event appeared
on the first page after prior tests wrote newer events. It was corrected to
filter by exact action and the full run passed. An initial `make check` failure
was an outdated OpenAPI path-list assertion; the assertion now includes all
four log routes and the full check passed. A build invoked under shell-selected
Node 20 failed on an ESM dependency; explicit project-required Node 24 passed.

## Risks and deployment boundary

- Invalid-format login requests, network failures and denied non-mutation reads
  are not business events; there is no guarantee of recording DB outages.
  Rate-limited events intentionally omit the entered account identifier.
- Existing legacy operation events have no HTTP context. Only successful
  IAM/Menu/Settings writes use enriched audit context; Media remains frozen.
  The shared Next peer-IP limit and explicitly trusted proxy chain remain as
  documented in Architecture; never treat client-supplied forwarding headers
  as an authoritative browser IP.
- No retention/archival policy or tamper-proof external sink exists. Decide
  operational retention, backup, access review and storage growth before
  production; never silently erase history. Counts and pages are separate
  statements, so concurrent inserts can shift page boundaries across calls.
- A v8 binary requires v8 migration readiness. The persistent development DB
  was not migrated, and existing containers were not restarted or replaced.
  A future upgrade requires explicit approval, target verification, restorable
  DB plus Media-volume backup, v1->v8 migration review and rollback plan.
  With any login history, v8 Down refuses destructive rollback.
- Phase 3.3 production deployment is independently **NO-GO** pending the
  storage/backup/reverse-proxy conditions recorded in its completion report.

**Phase 3.4 functional acceptance: GO in isolated environments. Production
deployment: NO-GO. Phase 3.5: do not start without its separate approval.**
