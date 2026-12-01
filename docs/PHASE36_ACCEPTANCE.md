# Phase 3.6 Articles Demo — Functional Verification

Status (2026-11-13): **FUNCTIONAL TESTS PASSED — AWAITING HUMAN ACCEPTANCE**.
Migration 9 received human SQL approval and was executed only in a new, temporary
PostgreSQL container. This report recommends functional GO for review, not a
persistent-database migration or production-deployment approval.

## Implemented so far

- Articles domain validation, slug normalization, draft/published transitions,
  category and article CRUD, bounded list/search/filter/pagination, and explicit
  publish/unpublish actions in the Handler → Service → Repository module.
- Session/live-RBAC enforcement, CSRF/Origin through existing middleware,
  transactionally coupled mutation/audit writes, fixed menu registry and nine
  article/category permission codes.
- Exact same-origin proxy routes, OpenAPI contract, responsive list/editor and
  category-management pages, plus isolated-database and browser test cases.
- Versioned Migration 9 Up/Down SQL for `article_categories`, `articles`, audit
  target types, fixed menu keys, permission catalog and seeded menu entries.

## Migration 9 and isolated database

The human-reviewed [Up](../backend/migrations/000009_articles_demo.up.sql) and
[Down](../backend/migrations/000009_articles_demo.down.sql) were run only on
`goadmin-phase36-isolated-20261113`, a new `postgres:17-alpine` container with
no shared data volume, bound to `127.0.0.1:65103`. After verification, this
temporary container was stopped and auto-removed; `docker ps` still listed the
three existing GoAdmin API, Frontend and PostgreSQL containers. Up adds UUID
keys and UTC timestamps,
canonical-slug unique/format checks, a category `ON DELETE RESTRICT` FK,
author FK, draft/published timestamp invariant and bounded-list indexes.
It inserts nine permissions and three system menu seeds; it grants no roles.
Down takes exclusive locks and refuses if article/category data, article audit
history, role grants, changed seeds or external menu references exist. It uses
neither CASCADE nor audit-history deletion. Both scripts update core schema
version in their own transaction. A repeat migrate was verified as a no-op.

Observed by read-only `docker exec ... psql -U postgres -d phase36` queries:
`schema_migrations.version=9`, `dirty=false`, `app_metadata.core.schema_version=9`,
both tables, eight expected indexes, named format/unique/FK/publication checks,
nine permission codes, three system menu seeds and their directory/page references.
The lifecycle test verified schema 1→9, repeat Up preserving existing rows,
clean Down 9→8, disappearance of both tables, all article seeds, restoration of
the original menu/audit CHECKs, and Up back to 9. Twenty-two independent
guarded-Down cases
passed in separate random schemas, including article/category/audit rows, grants,
external references, seed changes and missing/wrong core metadata. Failed Down
attempts were confined to their disposable schemas.

No Migration 1–8 file was modified. The persistent development database was
not connected or migrated. Existing containers were neither restarted nor
modified; isolated browser runs created and removed only random test databases
in the new temporary container.

## Changed/new files in this phase

- Backend: `backend/internal/modules/articles/{model,service,repository,handler}.go`,
  `backend/internal/bootstrap/app.go`, `backend/internal/modules/iam/model.go`,
  `backend/internal/modules/menus/model.go`, and `backend/api/openapi.json`.
- Migration: `backend/migrations/000009_articles_demo.{up,down}.sql`.
- Backend tests: `backend/internal/modules/articles/model_test.go`,
  `backend/internal/modules/iam/model_test.go`, `backend/migrations/migrate_test.go`,
  `backend/tests/{articles,database,media,settings,rbac}_test.go`. The latter
  three adjust preexisting version/count expectations for the v9 binary.
- Frontend: `frontend/services/articles.ts`, `frontend/lib/backend.ts`,
  `frontend/app/admin/menus/page.tsx`, `frontend/app/admin/articles/{page.tsx,new/page.tsx,[id]/page.tsx,categories/page.tsx}`,
  `frontend/components/article-editor.tsx`.
- Frontend tests/harness: `frontend/tests/{proxy,openapi}.test.ts`,
  `frontend/tests/e2e/articles.spec.ts`, `scripts/verify-phase21.mjs`, `Makefile`.
- State documents: this report, `docs/PHASE3_ROADMAP.md`, `TASKS.md`,
  `docs/COMPLETION_AUDIT.md`.

## Tests actually run (2026-11-13)

All database commands below used `POSTGRES_HOST=127.0.0.1`, `POSTGRES_PORT=65103`,
`POSTGRES_USER=postgres`, `POSTGRES_DB=phase36`, `APP_ENV=test`; integration
tests also used `RUN_DB_TESTS=1`. Browser harness used
`E2E_DB_CONTAINER=goadmin-phase36-isolated-20261113` and a random database
per invocation; it built and started its own API/Next processes on random ports.

| Command | Result |
| --- | --- |
| `go run ./cmd/migrate up` twice (isolated container) | PASS; version 9, second invocation no change |
| `go test -count=1 -run '^TestPostgreSQLArticlesDownGuards$' -v ./tests` (isolated) | PASS; 22 Down rejection cases |
| `RUN_DB_TESTS=1 go test -count=1 ./...` (isolated) | PASS; full backend suite, including Article CRUD, nine-permission matrix, pagination, uniqueness/races, audit rollback and migration lifecycle |
| `npm run lint` (frontend) | PASS |
| `npm run typecheck` (frontend, standalone) | PASS |
| `npm run build` (frontend, Node 24) | PASS |
| `npm test` (frontend, Node 24) | PASS; 4 files, 29 tests |
| `E2E_ARTICLES=1 node scripts/verify-phase21.mjs` (isolated) | PASS; desktop/mobile, 8 passed, 20 skipped |
| `E2E_RBAC=1 E2E_MENUS=1 E2E_DASHBOARD=1 E2E_SETTINGS=1 E2E_PROFILE=1 E2E_ARTICLES=1 node scripts/verify-phase21.mjs` (isolated) | PASS; desktop/mobile, 16 passed, 12 skipped |
| `E2E_AUTH=1 node scripts/verify-phase21.mjs` (isolated) | PASS; desktop/mobile, 8 passed, 20 skipped |
| `E2E_ARTICLES=1 E2E_LOGS=1 node scripts/verify-phase21.mjs` (isolated) | PASS; desktop/mobile, 10 passed, 18 skipped |
| `make check` (Node 24) | PASS; Go race/vet, frontend lint/typecheck/Vitest/build and read-only existing-stack smoke |
| `git diff --check`; `rg -n '[\t ]+$'` on touched files | PASS; tracked diff clean and no trailing whitespace in touched source/docs |

An initial sandboxed `npm test` failed with `listen EPERM 127.0.0.1`; the
authorized local-bind rerun passed. A combined all-stage E2E run failed four
mobile logins because shared test credentials accumulated intentional failed
attempts and triggered the real persistent login limiter. Splitting suites into
independent random databases passed. Two simultaneous E2E processes initially
collided on Playwright's shared output folder; the harness now gives every run
a unique output directory, and the affected Articles/Logs suite passed on rerun.
These failures are recorded, not counted as passing runs. The first added
9→8 lifecycle assertion exposed a test bug: `Down()` rolled through all
versions to zero. The test now uses `Steps(-1)`; targeted and full PostgreSQL
suite reruns passed. Final `make check` passed after that correction.

## Remaining work and limitations

1. Obtain human functional acceptance; this test report does not self-approve
   the phase or authorize a persistent schema upgrade.
2. The combined all-stage browser suite is not reliable with shared login
   credentials because the existing limiter correctly accumulates deliberate
   failures. Run destructive/security suites in separate random databases.
3. Production migration, operations/backup and deployment reviews remain
   separate gates. Phase 3.3 and 3.4 retain their own production NO-GO items.

Recommendation: **GO for Phase 3.6 functional acceptance review** based on the
isolated tests above; **NO-GO for production deployment**. The persistent DB and
running container baseline remains unchanged.
