# Phase 2.3 Acceptance Report

Date: 2026-11-12

## Result

GO for Phase 2.4 (Menus). The existing Phase 1 persistent database and running
Compose services were not migrated, rebuilt, restarted or replaced.

## Delivered

- Migration 4 adds `roles.is_system`, a system-managed but unprivileged
  `administrator` role, the controlled 12-code permission catalog, and
  append-only `security_events`. Migrations 2 and 3 were not edited.
- `internal/modules/iam` implements user, role and permission handlers, services
  and PostgreSQL repositories. Registered routes require a live session and
  current database-derived permission; revocations are visible on the next API
  request, with no permission cache.
- IAM mutations share a transaction lock on the core metadata row, re-check the
  actor's current authority, audit successful changes in the transaction and
  enforce that at least one active super-administrator remains. Sensitive user
  lifecycle changes revoke sessions transactionally.
- The Next.js same-origin proxy explicitly allows only the implemented admin
  routes. Admin pages use the live API for users, roles and permissions; UI
  visibility is not treated as authorization.

## Verification

- `make check`: PASS. Go race tests, `go vet`, frontend ESLint, TypeScript,
  Vitest (24 tests), Go build, Next.js production build and existing-service
  smoke checks all passed.
- `make integration`: PASS against isolated PostgreSQL schemas. Authentication
  and migration lifecycle tests passed, including full 1->4 upgrade, repeat up,
  data preservation, dirty/missing/behind/ahead readiness cases, and down/up in
  the isolated schema. RBAC HTTP/service tests and concurrent last-super-admin
  mutation tests passed.
- `make e2e-phase23`: PASS, 10/10 Playwright tests across desktop and mobile.
  Covered real login/session refresh/logout regression, RBAC user and role
  creation/assignment, permission denial and immediate revocation, disabled
  session invalidation, CSRF/security behavior, responsive pages and the
  last-super-admin conflict. Tests used a temporary API, Next.js server and
  isolated database; the runner removed that database afterward.
- Existing Compose services remained running and healthy with their original
  container identities. A read-only query returned `app_metadata.schema_version=1`,
  `schema_migrations.version=1`, `dirty=false`.
- `backend/bin/{api,migrate,healthcheck,admin}` were backed up before `make check`
  and restored afterward; existing build artifacts were preserved.

## Scope and Remaining Work

Phase 2.4 menu management is not implemented. Dashboard, settings, media and
other later modules remain deferred. Migration 4 is embedded but has not been
applied to the persistent development database. A future database upgrade still
requires explicit approval, a verified restorable backup and a planned migration
window; see `docs/DATABASE.md`.
