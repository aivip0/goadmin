# GoAdmin Kit — Phase 3 Roadmap

Status (2026-11-13): Phase 3.1–3.5 functionally accepted and formally closed;
5 of 6 Phase 3 subphases have completed acceptance. Phase 3.6 Articles Demo
implementation and isolated functional verification are complete, pending
human acceptance. Migration 9 passed human SQL review and ran only in an
isolated temporary PostgreSQL container.
Baseline: Phase 2.4 accepted on 2026-11-12. The persistent development database
remains at schema version 1 / clean; the running containers must remain untouched.
Decisions (2026-11-13): Phase 3.4 and Phase 3.5 functional acceptance GO and
formally closed. Media remains frozen. Phase 3.3 and Phase 3.4 production
deployment each remain NO-GO under their separate conditions; neither conclusion
authorizes migrating the persistent development database or changing running
containers. Phase 3.5 reuses schema v8 and adds no migration. Evidence:
`docs/PHASE33_COMPLETION_REPORT.md`, `docs/PHASE34_ACCEPTANCE.md` and
`docs/PHASE35_ACCEPTANCE.md`.

## Goals and Guardrails

Phase 3 turns the current authentication/RBAC/menu foundation into a reusable
admin starter. It remains a generic framework for SaaS, content, SEO tooling and
commerce applications. Articles is an explicitly labeled sample extension, not
a domain feature in the core. Preserve Go/Gin/GORM/PostgreSQL, Next.js App Router,
TypeScript, Tailwind and existing shadcn-compatible components. Keep the current
Handler -> Service -> Repository boundaries, bootstrap registration, same-origin
proxy, CSRF checks, live RBAC checks and versioned SQL migrations.

Execute one subphase at a time, in the order below. At each boundary, review the
schema/API design, implement only that subphase, run its unit, isolated PostgreSQL
integration and relevant Playwright tests, update acceptance documentation, and
wait for review before continuing. No phase applies migrations to the persistent
database or restarts existing containers. Use isolated schemas for integration
tests and isolated databases for browser E2E. Do not add Redis, Kafka, workers,
microservices or storage services without a separately approved requirement.

Current reusable infrastructure: authenticated database Sessions, Argon2id,
login request/failure throttling, live RBAC, fixed-registry dynamic menus, a
same-origin API proxy, CSRF/Origin validation, PostgreSQL transaction/audit
events in `security_events`, and embedded golang-migrate migrations through v8
(verified in isolated PostgreSQL; the persistent development database remains
at v1). Phase 3.1 added the operational dashboard with no migration. Subsequent
subphases should extend these deliberately, not create parallel auth/RBAC/menu
systems.

## Phase 3.1 — Dashboard

**Functional scope**

- Build the admin home layout with summary statistics, one or more useful trend
  charts, recent operation activity, quick navigation, and responsive desktop/
  mobile behavior.
- Use operationally meaningful counts from existing administrators, roles and
  `security_events`; label time windows and empty states. Keep the dashboard
  generic and avoid fake or hard-coded business metrics.
- Show safe service/readiness status only. Do not expose environment variables,
  database hostnames, credentials, raw errors or infrastructure details.
- “Recent activities” and event trend refer to existing security events. Recent
  login outcomes can be added only after Phase 3.4 introduces login events.

**Database changes**: None planned. Use bounded aggregate/read queries against
existing tables; add indexes only if query plans and isolated-data measurements
show a need, with a reviewed versioned migration.

**Backend APIs**: `GET /api/v1/admin/dashboard/summary`, `/activity`, and
`/trends?range=7d|30d` (final naming to follow existing API conventions). Require
an authenticated Session and `dashboard:view`; cap range and result size, use
UTC bucket boundaries, and return the standard envelope.

**Frontend pages**: `/admin` dashboard with statistic tiles, trend chart,
activity list, quick links filtered by current effective permissions, loading/
error/empty states and mobile layout. Charts must use a dependency already
present or a small accessible implementation; do not add a charting library
without checking bundle and accessibility impact.

**Permissions**: Reuse Migration 5's `dashboard:view`. APIs still authorize
server-side; filtered links are not access control.

**Dependencies**: Phase 2.2 authentication and Phase 2.3 RBAC; Phase 2.4 menus.
No dependency on later Phase 3 modules. Login trend is explicitly deferred to 3.4.

**Tests**: Unit tests for bucket/range/aggregate DTO logic and authorization
mapping; PostgreSQL integration for counts, UTC boundaries, empty data and
permission denial; Playwright for real dashboard data, navigation, loading/error
states and desktop/mobile rendering.

**Acceptance**: No demo numbers; values reconcile to the isolated DB fixtures;
unauthorized users receive 403; chart/activity date ranges and limits are
bounded; page is usable at desktop and mobile sizes; Phase 2.4 navigation and
health endpoints continue to pass regression tests.

## Phase 3.2 — System Settings

**Functional scope**

- Manage site name, description, branding/logo reference, timezone, language and
  an explicit allowlist of general settings.
- Display defaults and validation in the UI; timezone affects presentation only
  and does not change PostgreSQL's UTC storage convention.
- Keep mail/storage credentials reserved until their owning modules exist. Any
  future secret setting is write-only/masked and encrypted at rest; never return
  the plaintext secret to the browser or logs.
- Until Media Library is delivered, the logo may use a built-in asset or a
  validated same-origin reference. Selecting an uploaded media object is a
  follow-on integration in 3.3, not arbitrary URL fetching.

**Database changes**: Planned Migration 6 creates `system_settings` with UUID
primary key, unique namespaced key, typed/validated value representation,
`is_sensitive`, optional ciphertext/key-version metadata, and UTC
`created_at`/`updated_at`. Sensitive values are encrypted with an explicit
deployment key (not a hard-coded key); missing/invalid key fails closed for
secret writes/reads. Agree on cipher/key rotation and backup recovery before
implementation. Keep a registry of allowed keys and types in code; do not allow
arbitrary setting creation through the API. No secret plaintext in DB fixtures.
Extend the existing `security_events.target_type` CHECK to permit `setting`
before recording setting changes; do not weaken or remove the constraint.

**Backend APIs**: `GET /api/v1/admin/settings` returns allowed values with
sensitive values redacted/presence flags; `PUT /api/v1/admin/settings` validates
and atomically updates only approved keys. Mutations use CSRF, live permission
checks, and audit events. Consider a separate write-only secret endpoint if it
keeps request/response behavior clearer.

**Frontend pages**: `/admin/settings` with General, Branding, Localization and
explicitly disabled/future sections only where meaningful. Use controlled forms,
validation errors, unsaved-change handling and safe redacted secret fields.

**Permissions**: Add `settings:view` and `settings:update` to the controlled
catalog in Migration 6; do not assume menu visibility is authorization.

**Dependencies**: Dashboard not required. Uses existing permission catalog,
security event write mechanism and menu integration. Media selection depends on
3.3 and is not required for the initial 3.2 acceptance.

**Tests**: Unit tests for setting registry/type/range validation and redaction;
PostgreSQL integration for migration, upsert, rollback, key-unavailable behavior,
secret ciphertext-only persistence and concurrent updates; Playwright for read,
edit, validation, permission denial and secret masking.

**Acceptance**: Only registered keys can be read/written; ordinary GET responses
never include secret plaintext; invalid timezone/language/value is rejected;
updates are audited and transactionally consistent; database remains UTC; UI
reflects persisted values after reload.

## Phase 3.3 — Media Library

**Functional scope**

- Upload, list/search/filter, preview/download and delete images/files, with
  explicit validation, size limits and user-facing errors.
- Define a storage-provider interface and implement local development storage.
  Keep the object-key contract provider-neutral for future S3-compatible storage;
  do not implement or require S3/R2 in this phase.
- Store metadata in PostgreSQL and bytes outside the database. Files are not
  executable or served from an unsafe path. Prefer authenticated preview/download
  endpoints so private files do not become public by accident.
- Extend the same-origin Next proxy with only explicit media routes and bounded
  streaming multipart support; keep the existing JSON request limit and route
  rules intact. Phase 3.3 fixes the upload caps at 26 MiB multipart, 10 MiB
  images and 25 MiB documents, enforced at browser proxy, Go and storage.

**Database changes**: Migration 7 is implemented and tested only against isolated PostgreSQL. It creates `media_files`: UUID, stable
opaque storage key, original display name, normalized extension, detected MIME,
byte size, checksum, optional dimensions, uploader UUID, visibility/status,
and UTC timestamps. Add unique storage key, bounded list/filter indexes, and
appropriate uploader FK semantics. Do not store raw file bytes or trust client
MIME/filename. Define delete behavior and filesystem/database failure recovery
before implementation; avoid orphan leaks and accidental cross-user deletion.
Extend the audit target-type CHECK to include `media` when implementing media
operation events.

**Backend APIs**: Explicit multipart `POST /api/v1/admin/media`; paginated
`GET /api/v1/admin/media` with validated filters; `GET /:id` metadata;
authenticated `GET /:id/content` preview/download; `DELETE /:id`. Upload streams
to a generated key, probes actual content, enforces per-type and total limits,
then commits metadata with cleanup/compensation on failure. No client-controlled
filesystem path or storage URL.

**Frontend pages**: `/admin/media` searchable paginated list/grid, type filters,
browser-to-proxy upload progress, inline image-only preview, PDF/TXT attachment download,
confirmation before deletion and responsive behavior. The settings logo picker
may be integrated here using a media ID rather than an arbitrary URL.

**Permissions**: Add `media:view`, `media:upload`, `media:delete` (and a separate
download permission only if visibility policy requires it) to Migration 7.

**Dependencies**: Settings 3.2 for the logo picker integration; existing auth,
CSRF, RBAC and same-origin proxy. Local storage root must be configured outside
the executable/web source tree and protected from direct public serving.

**Tests**: Unit tests for MIME sniffing, extension policy, safe names, limits,
storage key generation and provider contract; PostgreSQL integration for metadata,
authorization, pagination and failure compensation; filesystem integration in a
temporary directory; Playwright for upload, search, preview/download, delete,
invalid type/oversize handling and mobile layout.

**Acceptance**: Real bytes upload and persist across process restart in local
storage; returned metadata matches probed bytes; traversal and executable or
disallowed content is rejected; unauthorized reads/writes fail; deletion removes
the object while retaining a tombstone; test artifacts remain isolated and are
cleaned by the test harness only.

Implementation verification and outstanding recovery/timeout tests are tracked
in `docs/PHASE33_COMPLETION_REPORT.md`; implementing an endpoint is not by itself
acceptance of the entire deployment and backup/restore contract.

## Phase 3.4 — Audit Logs and Login Logs (functionally accepted)

Acceptance (2026-11-13): GO for isolated functional verification and formal
Phase 3.4 closure. Migration 8, protected log APIs/views and dashboard login
aggregates are implemented; test evidence and deployment limitations are in
`docs/PHASE34_ACCEPTANCE.md`. Production deployment remains independently
NO-GO. The scope below records the approved contract, not permission to deploy.

**Functional scope**

- Search/filter/page through administrator operation records and authentication
  successes/failures; provide safe event detail.
- Reuse current transactionally written `security_events` for IAM/menu operations
  and extend it with request context where available, rather than creating a
  duplicate operation-log stream. Add an independent durable login-event stream.
- Capture login success/failure classification in Auth without recording
  passwords, hashes, Session tokens, cookies, CSRF values or arbitrary request
  bodies. Keep usernames as entered only if policy review accepts that retention;
  otherwise store a normalized identifier or privacy-preserving digest plus a
  safe display field for known users.
- Redact query strings and sensitive headers. IP attribution follows trusted
  proxy configuration; document that the current Next proxy does not assert
  client IP and therefore may expose only the Next peer address.

**Database changes**: Embedded Migration 8 extends `security_events` with nullable
request method/path, client IP, user-agent and outcome metadata while preserving
existing rows. Create `login_events` with UUID, nullable user FK (retain failed
unknown-user attempts), account identifier policy result, success/failure
classification, trusted peer IP, user-agent and UTC event time. Add indexes for
time, user, outcome and safe search dimensions. Establish retention/cleanup
policy as a separate explicit admin/operational decision; do not silently delete
logs. Event rows are append-only through application APIs.

**Backend APIs**: `GET /api/v1/admin/audit-logs` and `/login-logs` with bounded
pagination, allowlisted filters and stable sort; `GET /:id` returns a redacted
detail. Auth writes login events as part of reliable persistence around login
outcome handling; operation records continue to be written in the same business
transaction where possible. Never expose raw SQL/database errors.

**Frontend pages**: `/admin/audit-logs` and `/admin/login-logs`, separate views
with date range, actor/user, action/outcome filters, paginated tables and a
redacted detail drawer/page. No unbounded data export in this phase.

**Permissions**: Migration 8 adds `audit:view` and `login_logs:view`. Writes
are not exposed. Enforce permissions on every list/detail endpoint.

**Dependencies**: Existing security event writes (Phase 2.3/2.4), authentication
and trusted proxy contract. Dashboard may consume login aggregates only after
these durable events are available; update its cards/trend in this subphase.

**Tests**: Unit tests for redaction, filter validation and stable pagination;
PostgreSQL integration for append-only behavior, concurrent event insertion,
indexes/query filters, successful and failed logins, unknown account handling,
and no sensitive values; Playwright for filters, detail, page boundaries and
permission denial. Include regression coverage proving log failures do not
accidentally create authenticated sessions or leak credentials.

**Acceptance**: Login outcomes and privileged operations are queryable with
correct UTC time/order and bounded pagination; filters cannot inject SQL or
unbounded scans; secrets are absent in stored rows, responses and logs; access is
RBAC-protected; retention behavior is documented and never implicit.

## Phase 3.5 — Profile (functionally accepted)

**Functional scope**

- Let an administrator view/update their own display name and email, change their
  password, inspect active sessions and revoke selected sessions or all other
  sessions. Include security-related settings only when backed by real behavior.
- Reuse the existing database Session and Argon2id password hashing. A password
  change verifies the current password, increments `auth_version`, revokes every
  session in the same transaction, expires the current cookie, and requires a
  new login. Never expose a session token or hash.
- Session list shows safe created/last-seen/expiry and optionally user-agent/IP
  summaries only if Migration 8/9 has them; do not infer device identity.

**Database changes**: None. Reuse `admin_users`, `admin_sessions`,
`auth_login_limits` and `security_events`; no Migration 9, session metadata or
second session table was added.

**Backend APIs**: Authenticated self-service endpoints such as
`GET /api/v1/admin/profile`, `PUT /api/v1/admin/profile`,
`PUT /api/v1/admin/profile/password`, `GET /api/v1/admin/profile/sessions`,
`DELETE /api/v1/admin/profile/sessions/{id}`, and
`POST /api/v1/admin/profile/sessions/revoke-others`.
Use CSRF on every mutation, revalidate password/session state transactionally,
and make self-service ownership implicit from the Session rather than accepting
arbitrary user IDs.

**Frontend pages**: `/admin/profile` with profile form, password change form,
session table and revoke confirmations; show current-session status and clear
success/error messages. Do not store password or session data in browser storage.

**Permissions**: Authenticated self-service scoped exclusively to the current
actor; no new permission or migration. Never reuse `users:update` to permit
editing another administrator from Profile.

**Dependencies**: Auth Session APIs and permission catalog; audit/login-log
capability for recording sensitive profile/security changes. No dashboard or
media dependency.

**Tests**: Unit tests for password policy and self-service validation; PostgreSQL
integration for concurrent password change/session validation, revocation and
ownership isolation; Playwright for profile update, invalid/current password,
session list/revoke, immediate revoked-session rejection and mobile behavior.

**Acceptance (GO, 2026-11-13)**: Only the signed-in user's profile/sessions can be accessed;
password change invalidates all sessions immediately; revoked
sessions fail on the next request; no raw credential or token is returned or
persisted client-side; changes produce appropriate audit events.

## Phase 3.6 — Articles Demo Module

**Functional scope**

- Add an explicitly sample-only Articles module demonstrating CRUD, categories,
  draft/published state, search, pagination, RBAC, menu integration and audit
  events. It must be removable/omittable without weakening core auth or RBAC.
- Keep article/category types, tables, routes, permissions and UI under the demo
  module boundary. Do not add SEO, ecommerce, subscription, payment or
  WhatsBazi-specific fields/features.
- Define publication transitions and safe slug uniqueness; use UTC timestamps.

**Database changes**: Migration 9 passed human SQL review and was tested in
isolated PostgreSQL only. After the accepted schema v8 it creates `article_categories` and
`articles`, with UUID keys, unique normalized slugs, status checks, category and
author FKs, timestamps and indexes for status/category/publication time and
search. Decide delete/soft-delete behavior and category-in-use handling before
coding. Use SQL migration only; no AutoMigrate.
Extend the audit target-type CHECK to include `article` and `article_category`
before recording demo-module events.

**Backend APIs**: `GET/POST /api/v1/admin/articles` for list/create,
`GET/PUT/DELETE /api/v1/admin/articles/:id` for detail/edit/delete, explicit
publish/unpublish actions, and category list/create/update/delete.
Search and pagination are bounded. All handlers follow existing module
registration and Handler -> Service -> Repository conventions. Add a dedicated
fixed menu component/page registry entry; do not allow arbitrary frontend
component names from database data.

**Frontend pages**: `/admin/articles`, `/admin/articles/new`,
`/admin/articles/:id` and category management. Provide draft/publish state,
search, pagination, validation and a responsive editor/list appropriate to the
existing UI without introducing a heavyweight rich-text editor unless approved.

**Permissions**: Add `articles:view/create/update/delete/publish` and
`article_categories:view/create/update/delete` as catalog entries in that same
article migration. Enforce them in Go handlers and use the existing menu role
assignment path.

**Dependencies**: Phases 3.1–3.5 are planned first; at minimum auth/RBAC/menu and
audit event APIs must be complete. Media integration (cover image) may use the
Media Library but must be optional, not a required coupling. If article work
starts before all 3.1–3.5 are accepted, revise the dependency and acceptance plan
explicitly rather than silently skipping prerequisites.

**Tests**: Unit tests for slug normalization, state transitions and validation;
PostgreSQL integration for CRUD, category constraints, pagination/search,
publication, permission checks and audit transaction behavior; Playwright for
create/edit/search/draft/publish/category/menu access and forbidden operations.

**Acceptance**: The demo module works end-to-end against isolated PostgreSQL,
all mutations are permission-checked and audited, its menu is role-filtered, and
disabling/removing the demo does not alter core auth/RBAC/settings/media behavior.

## Migration and Delivery Sequence

| Subphase | Planned schema | New permissions (subject to design review) |
| --- | --- | --- |
| 3.1 Dashboard | None | Reuse `dashboard:view` |
| 3.2 Settings | v6 `system_settings` and setting audit target | `settings:view`, `settings:update` |
| 3.3 Media | v7 `media_files` and media audit target | `media:view`, `media:upload`, `media:delete` |
| 3.4 Logs | v8 extend `security_events`; create `login_events` | `audit:view`, `login_logs:view` |
| 3.5 Profile | None by default; reviewed v9 only if needed | Authenticated actor-scoped self-service by default |
| 3.6 Articles demo | v9 reviewed and tested only in isolated PostgreSQL; article audit targets | `articles:*`, `article_categories:*` |

Migrations 6–8 have now been implemented for Settings, Media and Logs;
v9 is reviewed and verified through isolated PostgreSQL Up/Down tests. Each actual migration must be additive,
backward-compatible where practical, tested from the current baseline in an
isolated PostgreSQL database, and accompanied by reviewed down behavior. Never
edit released migrations 1–5. Before any future persistent-database upgrade,
confirm target/schema/version, take and validate a restorable backup, review the
exact migration set, and obtain explicit approval.

The original `DEVELOPMENT_SPEC.md` places Articles in Phase 5 as a reuse demo.
The approved Phase 3 scope moves that same generic demo to 3.6; it does not add
business-specific features to core.

## Phase 3.5 Closure and Phase 3.6 Readiness

Phase 3.5 Profile has a **GO** functional acceptance recorded in
`docs/PHASE35_ACCEPTANCE.md`. This is a functional-test conclusion only; it is
not production deployment approval and does not authorize a persistent database
migration. Phase 3.3 Media and Phase 3.4 Audit/Login Logs retain their
independent production **NO-GO** conditions.

The current Phase 3 count is **5 of 6 subphases accepted**: Dashboard,
Settings, Media, Audit/Login Logs, and Profile. Articles Demo has passed isolated
functional tests and is awaiting human acceptance; see `docs/PHASE36_ACCEPTANCE.md`.

## Phase Gates

1. Phase 3.1–3.5 have functional acceptance. Phase 3.3 and 3.4 retain
   independent production NO-GO conditions. Phase 3.6 implementation is
   approved; v9 isolated testing has passed, while functional acceptance awaits
   human review and persistent migration remains separately prohibited.
2. Complete and accept each subphase before starting the next; record actual
   changed files, schema/API, test results, regression result and known risks in
   a phase acceptance report.
3. Keep `DEVELOPMENT_SPEC.md` as the source requirements. Update this roadmap if
   scope or schema decisions change; do not treat planning proposals as applied
   migrations or implemented APIs.
4. After Phase 3.6, assess Phase 4 framework improvements and the starter-template
   reuse criteria separately.
