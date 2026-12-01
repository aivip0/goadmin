# GoAdmin Kit — Phase 3.2 System Settings Acceptance

Date: 2026-11-13
Recommendation: **CONDITIONAL GO** for Phase 3.3 planning/review, not for a persistent database upgrade or deployment.

## Delivered

- Versioned Migration 6 creates `system_settings` (UUID primary key, unique key,
  public JSONB or sensitive BYTEA ciphertext with key version, UTC timestamps and
  a mutually exclusive storage CHECK); extends audit target to `setting`, menu
  component registry to `settings`, and inserts `settings:view/update` permissions.
  Migrations 1–5 were not modified. Down migration was exercised only in an
  isolated schema; it deletes settings data, grants, menu entry and setting events.
- Go Settings Handler → Service → Repository uses the existing pool, Session,
  live RBAC and CSRF/Origin middleware. GET and PUT are the only settings routes.
  Writes lock the core metadata row, recheck `settings:update` inside the
  transaction, upsert only validated keys and write matching `security_events`
  atomically. GET requires `settings:view`; values and defaults use the standard
  no-store `code/message/data` envelope. Invalid values/keys return 422; no raw
  SQL, host, secret, Cookie or configuration error is sent to clients.
- Exact-path Next.js proxy rule for GET/PUT, fixed system menu registration and
  `/admin/settings` with responsive General, Branding, Localization and preference
  sections; loading/error/retry, save, reset and unsaved-change warning. Hidden
  navigation never replaces Go authorization.
- Registered public keys: `site.name`, `site.description`,
  `branding.logo_path`, `localization.timezone`, `localization.language`,
  `general.default_page_size`. Defaults do not insert rows. Logo references must
  be literal same-origin absolute paths. There is no secret-valued production
  setting in this phase; the reserved encryption path was verified with a
  test-only key. AES-256-GCM uses a random nonce, 32-byte deployment key supplied
  as base64 through `SETTINGS_ENCRYPTION_KEY`, and key version 1. Missing keys
  fail closed; secret GET values are omitted and only presence is returned.

## Changed and Added Files

Added: `backend/migrations/000006_system_settings.{up,down}.sql`,
`backend/internal/modules/settings/{service,repository,handler,service_test,integration_test}.go`,
`backend/tests/settings_test.go`, `frontend/app/admin/settings/page.tsx`,
`frontend/tests/e2e/settings.spec.ts`, and this report.

Updated: `backend/internal/bootstrap/app.go`, `backend/internal/core/config/config.go`,
`backend/internal/modules/iam/{model,model_test}.go`,
`backend/internal/modules/menus/{model,repository}.go`,
`backend/tests/{database,rbac}_test.go`, `backend/migrations/migrate_test.go`,
`backend/api/openapi.json`, `frontend/lib/backend.ts`,
`frontend/components/admin-nav.tsx`, `frontend/app/admin/{page,menus/page}.tsx`,
`frontend/tests/{proxy,openapi}.test.ts`, `scripts/verify-phase21.mjs`,
`Makefile`, `.env.example`, `docs/{ARCHITECTURE,DATABASE,API,PHASE3_ROADMAP}.md`,
and `TASKS.md`.

## Actual Verification

- `cd backend && go test ./...`: passed, including allowlist, type/range,
  timezone, same-origin logo, redaction and missing-key unit checks.
- `GOCACHE=/private/tmp/goadmin-phase32-go-cache RUN_DB_TESTS=1 go test -count=1 ./tests`
  (with local PostgreSQL access): passed. Real isolated PostgreSQL verified
  v1→v6, repeated migration preserving sentinel/data, dirty/behind/ahead
  readiness, isolated v6 rollback/reapply, settings upsert and audit, 401/403/
  422/200 responses, concurrent writers, denied writer and audit-trigger failure
  rolling back the setting update. Existing Auth/RBAC/Menus/Dashboard integration
  tests passed too.
- `GOCACHE=/private/tmp/goadmin-phase32-go-cache RUN_DB_TESTS=1 go test -count=1 -run TestPostgreSQLSecretStorage -v ./internal/modules/settings`: passed.
  A test-only sensitive key was persisted as ciphertext only (null JSONB,
  version 1); GET omitted plaintext; absent encryption key failed closed.
- `PATH=/Users/king/.nvm/versions/node/v24.12.0/bin:$PATH make e2e-phase32`
  (with an isolated random-name PostgreSQL database, real Go API and Next.js):
  **16/16 passed**, desktop and mobile. Included settings persistence on reload,
  unauthorized/invalid/CSRF behavior, navigation, error/retry and existing
  login, RBAC, menus, dashboard, status regressions. The runner removed its own
  database and stopped only its own API/Next processes. Two earlier runs failed
  on a broad locator, then a missing test Origin, then a one-shot fault-injection
  race; tests were corrected and the entire suite rerun to green.
- `PATH=/Users/king/.nvm/versions/node/v24.12.0/bin:$PATH GOCACHE=/private/tmp/goadmin-phase32-go-cache make check`: passed. Go race tests, vet, frontend lint/typecheck and 24 Vitest tests, Go/Next production builds, and the existing service smoke all passed. A later isolated frontend `npm test` run failed only because the sandbox prohibited binding its test HTTP listener; escalation rerun passed 4 files/24 tests. A new proxy allowlist assertion was added after `make check` and passed in the escalated unit rerun.
- `git diff --check`: passed on tracked changes; the repository still contains many preexisting untracked project files, which Git does not include in the tracked diff.
- Read-only persistent PostgreSQL query returned `schema_migrations=1,dirty=false`.
  No `make up`, container restart/replacement, or persistent schema migration
  was performed. The `make check` build did refresh local `backend/bin` binaries;
  it did **not** restart running services or write database schema/data.

## Limits and Decision

- The existing persistent development database is v1 and therefore cannot run
  the new v6 Settings API without a separately reviewed, backed-up and
  explicitly authorized migration/deployment. Verify the target and restorable
  backup, review SQL 2–6, then migrate under a maintenance plan; this phase did
  not do that work.
- Locale and default page size are persisted preferences but do not retroactively
  change legacy pages. The logo field stores a validated path; upload/media
  selection waits for Phase 3.3. Future real secret setting registration also
  needs reviewed key custody, backup recovery and rotation. No password,
  mail/storage credential or arbitrary key is exposed in this release.

**CONDITIONAL GO**: the isolated implementation and regression suite are green,
so Phase 3.3 may be planned/reviewed separately. No GO for migrating or deploying
the persistent stack; no Phase 3.3 implementation is authorized by this report.
