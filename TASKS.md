# GoAdmin Kit Tasks

## Phase 1 implementation plan

- [x] Read DEVELOPMENT_SPEC.md fully; inspect the existing workspace (spec + IDE metadata only).
- [x] Create monorepo boundaries; reserve later module directories without implementing them.
- [x] Implement configuration validation, Gin bootstrap, structured logs and response envelope.
- [x] Connect PostgreSQL with GORM and add explicit, embedded golang-migrate SQL.
- [x] Create strict TypeScript Next.js foundation status page and server-only health proxy.
- [x] Configure Compose startup ordering, persistent PostgreSQL and non-root application images.
- [x] Add unit, integration, browser and outage-recovery verification.
- [x] Start the real stack and verify build, migrations, persistence and service health.
- [x] Complete documentation and the Phase 1 acceptance report with observed results.

Acceptance: 2026-11-12, Phase 1 passed. See docs/PHASE1_ACCEPTANCE.md for actual
commands, observed results and development-tool dependency advisories.

## Phase 2.1 implementation plan

- [x] Review specification, architecture and persistent database baseline.
- [x] Extend the same-origin proxy and document authentication contracts.
- [x] Implement Cookie policy, CSRF verification and explicit trusted proxies.
- [x] Detect latest embedded migration and design version 2 authorization tables.
- [x] Verify unit, PostgreSQL integration and isolated-stack browser tests.
- [x] Update architecture, API, database and acceptance documentation.

Acceptance: 2026-11-12, Phase 2.1 passed. See docs/PHASE21_ACCEPTANCE.md.
Persistent development DB remains version 1 / clean; original containers are
unchanged. Version 2 was verified only in isolated schemas/databases. GO for
Phase 2.2 development, not an authorization to migrate the persistent database.

## Phase 2.2 implementation plan

- [x] Read specification, Phase 2.1 acceptance and actual security/proxy/schema code; record persistent DB baseline.
- [x] Implement Argon2id, one-time administrator initialization and transactional database Sessions.
- [x] Add persistent login protection in Migration 3 without changing Migration 2.
- [x] Register CSRF-protected authentication APIs and real login/protected frontend routes.
- [x] Verify unit, isolated PostgreSQL integration and real-stack browser tests.
- [x] Update documentation, acceptance report and verify existing containers/data remain unchanged.

Acceptance: 2026-11-12, Phase 2.2 passed in isolated real-stack verification.
See docs/PHASE22_ACCEPTANCE.md. Persistent Schema 1 and original containers are
unchanged; GO for Phase 2.3 development, not approval to migrate/deploy public.

## Phase 2.3 implementation plan

- [x] Read DEVELOPMENT_SPEC, Phase 2.1/2.2 acceptance and current migrations/auth/security/API code.
- [x] Add versioned RBAC catalog/system-role metadata and append-only security events (Migration 4).
- [x] Implement user/role/permission APIs, live database authorization and shared last-super-admin transaction guard.
- [x] Add user, role and permission management views using real APIs and same-origin CSRF requests.
- [x] Verify Go/unit, PostgreSQL integration, browser E2E, production build and Phase 1-2.2 regressions.
- [x] Record measured Phase 2.3 acceptance results and persistent DB/container comparison.

Acceptance: 2026-11-12, Phase 2.3 passed isolated real PostgreSQL and browser verification.
See `docs/PHASE23_ACCEPTANCE.md`. Persistent development database remains Schema 1;
do not run `make migrate`, `make up` or restart its containers as part of this phase.

## Phase 2.4 implementation plan

- [x] Inspect the existing menu schema, auth/RBAC services, same-origin proxy and UI before implementation.
- [x] Add versioned Migration 5 for fixed-component menu metadata and menu permissions.
- [x] Implement menu CRUD, validation, tree construction, ordering, role assignments and current-user navigation.
- [x] Register live-RBAC protected menu APIs and extend the exact Next.js proxy allowlist.
- [x] Add menu administration UI and permission-filtered responsive dynamic navigation.
- [x] Verify unit tests, PostgreSQL migration/menu integration, desktop/mobile Playwright E2E and Phase 1-2.3 regressions.
- [x] Record actual results and confirm persistent database and containers remain unchanged.

Acceptance: 2026-11-12, Phase 2.4 passed; see `docs/PHASE24_ACCEPTANCE.md`.
Phase 3 is GO to begin development. This does not authorize applying Migration 5
to the persistent development database or changing the running containers.

## Phase 3 roadmap and status

- [x] Review Phase 2.4 acceptance, current architecture/schema/API, and the generic starter requirements.
- [x] Draft `docs/PHASE3_ROADMAP.md` with scope, schema, APIs, pages, permissions, dependencies, tests and acceptance criteria for each subphase.
- [x] Update architecture and database documentation to distinguish planned Phase 3 features from implemented Phase 2.4 behavior.
- [x] Review and approve the Phase 3 roadmap before starting Phase 3.1.
- [x] 3.1 Dashboard: real operational cards/trends/activity/quick navigation and responsive tests.
- [x] 3.2 System Settings: allowlisted safe settings API, branding/localization and security tests; see `docs/PHASE32_ACCEPTANCE.md`.
- [x] 3.3 Media Library: accepted and frozen; production deployment remains NO-GO pending its separate checklist.
- [x] 3.4 Audit/Login Logs: durable classified events, bounded protected reads, dynamic navigation and dashboard aggregates; isolated verification and formal functional acceptance GO (2026-11-13).
- [x] 3.5 Profile: self-service details, transactional password change, per-session revocation, isolated PostgreSQL and desktop/mobile E2E; see `docs/PHASE35_ACCEPTANCE.md`.
- [ ] 3.6 Articles demo: removable example module with CRUD/categories/publication/RBAC/menu/audit E2E.

The original specification schedules the Articles reuse demo in Phase 5; this
roadmap proposes it as Phase 3.6 per the current request. Phase 3.1–3.5 are
functionally accepted; this checklist authorizes no deployment or persistent
database upgrade. Phase 3.6 implementation and isolated verification are
complete after human Migration 9 SQL review; formal acceptance remains pending.

## Deferred

Phase 4 generic components and remaining framework improvements are deferred.
The Articles demo is implemented and awaits human functional acceptance in 3.6,
superseding the original Phase 5 schedule.
Reserved directories are not implemented features.

## Phase 3.1 Dashboard — implementation

- [x] Inspect Phase 2.4 dashboard stub, live permission catalog and isolated test harness.
- [x] Add three read-only Dashboard APIs with Session and live `dashboard:view` checks.
- [x] Show real administrator/role/event counts, UTC 7/30-day trends and paginated activity.
- [x] Add permission-filtered quick links, safe readiness category, responsive layout and loading/empty/error/retry states.
- [x] Verify Go unit tests, real isolated PostgreSQL aggregates/403 and desktop/mobile browser regressions.
- [x] Record `docs/PHASE31_ACCEPTANCE.md` with actual final check and safety results.

Phase 3.2–3.4 were independently approved and implemented in isolated environments. Phase 3.1 acceptance does not authorize
migration of the persistent development database or changes to running containers.

## Phase 3.2 System Settings — implementation

- [x] Add Migration 6 with typed public JSONB, reserved encrypted secret storage, audit target and controlled permissions/menu component.
- [x] Add Session/RBAC-protected settings GET/PUT, transactionally rechecked writes and audit events.
- [x] Add same-origin proxy path and responsive settings editor with validation and unsaved-change handling.
- [x] Verify Go unit, isolated PostgreSQL upgrade/rollback, desktop/mobile browser and Phase 1–3.1 regression.
- [x] Record `docs/PHASE32_ACCEPTANCE.md` with test evidence and safety limitations.

Phase 3.3 is accepted and frozen; its production deployment remains NO-GO. No migration was applied to the persistent development schema by Phase 3.4.

## Phase 3.4 Logs — implementation

- [x] Add additive Migration 8 and protect history on down.
- [x] Persist classified login outcomes with transactional Session/failure accounting.
- [x] Enrich existing IAM/Menu/Settings operation events with safe request context.
- [x] Add live-RBAC list/detail APIs, fixed proxy routes, navigation and responsive views.
- [x] Add real login aggregates to Dashboard; verify UTC buckets in PostgreSQL.
- [x] Verify Go tests, isolated PostgreSQL, desktop/mobile Playwright and `make check`.

Closure (2026-11-13): Phase 3.4 functional acceptance GO. All listed Phase 3.4
implementation and verification tasks are complete; see
`docs/PHASE34_ACCEPTANCE.md` for commands and evidence. Migration 8 is retained
but has not been applied to the persistent development database. Phase 3.3 and
Phase 3.4 production deployment each remain NO-GO under separate conditions;
Phase 3.5 was subsequently approved and is functionally accepted; see below.

## Phase 3.5 Profile — implementation

- [x] Reuse existing Auth Session, Argon2id, audit events and schema v8; add no migration or permission catalog entries.
- [x] Add authenticated self-service profile read/update with unique-email conflict handling and audit events.
- [x] Add current-password verification, persistent per-user reauthentication throttling and atomic password/auth_version/session revocation.
- [x] Add bounded own-session listing, selected-session revocation and revoke-others, with immediate next-request invalidation.
- [x] Extend the exact Next.js same-origin proxy allowlist and OpenAPI contract; add responsive `/admin/profile` UI with no browser credential storage.
- [x] Verify Go unit tests, real PostgreSQL v1-to-v8 integration, real API/Next desktop/mobile E2E, lint, TypeScript, production build and `make check`.
- [x] Record `docs/PHASE35_ACCEPTANCE.md` and confirm persistent DB and existing containers were not changed.

Closure (2026-11-13): Phase 3.5 functional acceptance GO. No Migration 9 was
created or applied during Phase 3.5. The persistent development database and
existing containers remain unchanged. Production deployment remains separately
gated; Phase 3.6 was subsequently approved and verified in isolation.

Phase 3 closeout (2026-11-13): five of six subphases have completed functional
acceptance. Phase 3.3 and Phase 3.4 production deployment restrictions remain
independent NO-GO gates. Phase 3.5's GO is functional acceptance only and does
not authorize production deployment or a persistent database upgrade. Phase 3.6
Articles Demo passed isolated functional tests but awaits human acceptance; see
`docs/PHASE36_ACCEPTANCE.md` for current evidence and review gates.

## Phase 3.6 Articles Demo — verification complete, awaiting human acceptance

- [x] Add the Articles module, fixed proxy routes, permission catalog, menu registry and responsive article/category pages.
- [x] Write Migration 9 Up/Down for the two tables, constraints, permission/menu seeds and protected rollback.
- [x] Add domain, PostgreSQL integration and browser E2E tests; run non-database Go, frontend unit, lint, typecheck and build checks.
- [x] Obtain human review of Migration 9 SQL before isolated execution.
- [x] Run Migration 1→9, repeat/Down checks and CRUD/security/audit integration tests in isolated PostgreSQL.
- [x] Run real desktop/mobile Playwright against an isolated PostgreSQL-backed stack.
- [x] Run Phase 2–3.5 regression, `make check` and `git diff --check`; record actual evidence.
- [ ] Obtain human functional acceptance; production/persistent-database approval is separate.

Migration 9 ran only in a newly created temporary PostgreSQL container and
random test databases. This does not authorize upgrading the persistent
development database or deploying to production.

## Starter Template — functional acceptance complete (2026-11-13)

Fresh disposable PostgreSQL initialized from Migration 1 through 12; repeating
the migration left the core timestamp, schema and seed counts unchanged.
Second initial-administrator creation was refused, and system-menu
initialization was idempotent. Separate fresh test databases and independent
Go/Next services passed 13 desktop and 13 mobile browser tests covering Auth,
RBAC, Menus, Dashboard, Settings, Media, Logs, Profile, Articles, Notifications,
API Keys and Jobs. Full isolated PostgreSQL Go integration and `make check`
passed. **Starter Template functional acceptance: COMPLETE.** Stop expanding
generic features unless explicitly approved; production deployment and the
persistent development database upgrade remain separate, unapproved decisions.

## Local Plugin System — FUNCTIONALLY ACCEPTED — GO (2026-11-15)

- [x] Add Migration 13 registry/configuration/migration/event tables, dedicated RBAC permissions and system menu with protected Down behavior.
- [x] Implement signed local package verification, declarative manifests, trusted build-time extension interfaces and transactional plugin migrations/lifecycle.
- [x] Add per-plugin menu/permission registration, secret configuration encryption bound to plugin ID/config key, and append-only lifecycle events.
- [x] Register live-Session/RBAC protected APIs and exact same-origin proxy routes; add bilingual responsive plugin management and safe declared-route UI.
- [x] Verify Go unit tests, full isolated PostgreSQL suite, plugin package lifecycle/config integration, desktop/mobile Playwright, lint, typecheck, production build and `git diff --check`.
- [x] Complete final `make check`: race-enabled Go tests, `go vet`, frontend lint/typecheck, 30 Vitest tests, backend/frontend production builds and real isolated-service smoke checks (2026-11-15).
- [x] Close Plugin System functional acceptance and stop expanding GoAdmin Kit generic functionality. Future WhatsBazi business code must use plugin interfaces, not core modules.

Migration 13 and plugin package migrations were applied only to the disposable
tmpfs-backed PostgreSQL test container. The persistent development database,
production, and pre-existing containers were not migrated, modified or
restarted. Capabilities are limited to trusted local Ed25519-signed packages and
build-time registered Providers/hooks; there is no online marketplace or arbitrary
uploaded-code execution. Signed publisher SQL is trusted input, not a database
sandbox. This acceptance does not approve persistent migrations or production
deployment. See `docs/COMPLETION_AUDIT.md` for the final check evidence.

## Admin path and global MFA - implemented

- [x] Add Migration 14 with pending/active TOTP storage, hash-only MFA login challenges and protected rollback.
- [x] Add global TOTP enrollment and login verification through the existing Auth Session, Origin and CSRF boundaries.
- [x] Encrypt TOTP secrets with `SETTINGS_ENCRYPTION_KEY`; persist accepted TOTP steps to reject replay.
- [x] Add `admin.path` and `security.mfa_enabled` to allowlisted Settings, with a non-cacheable public path bootstrap.
- [x] Add Next.js Proxy rewrite for the configured admin prefix and legacy `/admin` compatibility redirects.
- [x] Add password to enrollment/verification to Session login UI without browser storage of challenge or Session tokens.
- [x] Add TOTP, encryption, Settings validation, proxy allowlist and auth-client tests.

Migration 14 has not been applied to the persistent development database.
