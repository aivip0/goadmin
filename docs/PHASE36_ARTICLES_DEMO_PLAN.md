# GoAdmin Kit — Phase 3.6 Articles Demo Implementation Plan

Status: **PLAN ONLY — WAITING FOR SEPARATE IMPLEMENTATION APPROVAL**
Date: 2026-11-13

## 1. Scope and objective

Phase 3.6 is a small, removable Articles Demo module. Its purpose is to prove
that GoAdmin Kit can support a complete business module on top of the existing
authentication, RBAC, menu, audit, API proxy and admin-shell foundations. It is
not a CMS, publishing platform, media workflow, SEO system or product-specific
feature.

The minimum scope is:

- article category CRUD;
- article CRUD with title, slug, summary, body and optional category;
- draft and published states with explicit publish/unpublish actions;
- bounded search and pagination;
- live RBAC enforcement for every API mutation and read;
- role-filtered menu integration;
- audit events for article and category mutations;
- responsive list, editor and category views.

Out of scope: revisions, workflow approval, comments, tags, scheduling,
full-text search infrastructure, rich-text editor replacement, public article
pages, SEO metadata, media processing, multi-tenancy, import/export and
Phase 3.7 or later work.

## 2. Current code foundation

Read-only inspection found no existing Articles module, article route, article
model, article table or article-specific frontend page. The current module
layout is already suitable for a new bounded module:

```text
Next.js App Router page
        │ same-origin allowlisted proxy
        ▼
Gin Handler → Articles Service → Articles Repository → PostgreSQL
        │             │                  │
        │             ├─ live IAM checks  ├─ SQL transactions
        │             └─ domain validation└─ audit event write
        ▼
Existing Auth Session, CSRF/Origin guard, response envelope, menus and logs
```

Reusable capabilities already present:

- `auth.Service` validates the current database Session and user status on
  every request.
- `iam.Service` resolves effective permissions and is used by existing
  Handler → Service authorization paths.
- Menu registration has a fixed server-side component registry, role
  assignment, visible ancestor calculation and a dynamic `/api/v1/admin/menus/my`
  response. Articles must add fixed registry entries rather than accepting
  arbitrary component names from database data.
- The audit layer writes classified `security_events` transactionally. The
  existing audit target-type constraint must be extended for `article` and
  `article_category` in the Articles migration before those events are written.
- The Next.js backend proxy uses explicit method/path allowlists. Articles must
  add exact collection, UUID detail and action paths; it must not become an
  arbitrary proxy.
- `AdminShell`, existing table/form/button components, loading/error states and
  responsive Tailwind conventions can be reused.
- Media is available for a future optional cover reference, but the demo must
  not require Media to create or publish an article.

There is no current Articles implementation to preserve or refactor. Migration
1–8, existing Media, Settings, Auth, RBAC, menus and Profile are treated as
released dependencies and must not be edited for convenience.

## 3. Proposed database design

The current embedded schema is v8 and Phase 3.5 added no migration. Articles
therefore requires a new additive **Migration 9** if implementation is
approved. It must be created and tested separately; this planning task does
not create or execute it.

### 3.1 `article_categories`

Migration 9 creates:

- `id UUID PRIMARY KEY DEFAULT gen_random_uuid()`;
- `name VARCHAR(120) NOT NULL`;
- `slug VARCHAR(120) NOT NULL`, constrained by
  `article_categories_slug_format_check` and the
  `article_categories_slug_key UNIQUE(slug)` constraint;
- `description TEXT NOT NULL DEFAULT ''`;
- `status VARCHAR(16) NOT NULL DEFAULT 'active'` with an active/disabled check;
- `created_at`, `updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP`.

There is no soft delete in the demo. Deletion is a transactionally audited hard
delete only for an unreferenced category. `articles.category_id` uses a named
foreign key with `ON DELETE RESTRICT` (not `CASCADE` or `SET NULL`); a concurrent
article insert cannot race the database constraint. An in-use category returns
HTTP 409 and is left intact with its articles. No failed delete writes a
success audit event.

### 3.2 `articles`

Migration 9 creates:

- `id UUID PRIMARY KEY DEFAULT gen_random_uuid()`;
- `category_id UUID NULL` with
  `articles_category_id_fkey REFERENCES article_categories(id) ON DELETE RESTRICT`;
- `author_user_id UUID NOT NULL REFERENCES admin_users(id) ON DELETE RESTRICT`;
- `title VARCHAR(200) NOT NULL`;
- `slug VARCHAR(220) NOT NULL`, constrained by
  `articles_slug_format_check` and the `articles_slug_key UNIQUE(slug)`
  constraint;
- `summary VARCHAR(500) NOT NULL DEFAULT ''`;
- `body TEXT NOT NULL`;
- `status VARCHAR(16) NOT NULL DEFAULT 'draft'` with a check allowing only
  `draft` and `published`;
- `published_at TIMESTAMPTZ NULL`;
- a named check requiring `published_at IS NULL` exactly when status is
  `draft`, and `published_at IS NOT NULL` exactly when status is `published`;
- `created_at`, `updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP`.

No cover-media foreign key is part of this minimal Migration 9. Any cover
integration requires a separate scoped decision; the demo does not depend on
Media availability.

### 3.3 Slug and publication contract

For both tables, trim leading/trailing ASCII whitespace, lowercase ASCII
`A`–`Z`, then require the entire result to match
`^[a-z0-9]+(-[a-z0-9]+)*$` and the column length limit. Do not transliterate
Unicode, silently replace punctuation, collapse internal whitespace, or derive
slugs from titles. Clients may send mixed ASCII case, but the stored and
returned slug is always lowercase; `News` and `news` are the same slug. The
database repeats the canonical-format check and enforces uniqueness with its
named `UNIQUE(slug)` constraints, not a preflight `SELECT` alone. Uniqueness is
per table, globally across categories for category slugs and globally across
articles for article slugs, regardless of status. Concurrent creates or updates
that collide return the standard envelope with HTTP 409/40900 and a generic
"Slug already exists" message; translate SQLSTATE `23505` only for
`article_categories_slug_key` and `articles_slug_key`. Invalid slug
syntax/length returns 400/40000. Other
database errors remain generic and do not disclose SQL or internal paths.

New articles are always `draft` with `published_at=NULL`. Create and update
payloads cannot set `status` or `published_at`; only the explicit actions may
change them. Under a row lock in one transaction:

| Current | Action | Result | Response |
| --- | --- | --- | --- |
| draft | publish | published; set `published_at=clock_timestamp()` (UTC instant) | 200 |
| published | unpublish | draft; clear `published_at=NULL` | 200 |
| published | publish | no change | 422/42200 invalid transition |
| draft | unpublish | no change | 422/42200 invalid transition |
| missing | either action | no change | 404/40400 |

Validation failures (for example empty title/body) return 400/40000; an
invalid status transition returns 422/42200. A failed action rolls back without
a success audit event. Concurrent actions serialize on the article row; the
second action is evaluated against the committed state, so it cannot overwrite
the first publication timestamp by accident. `TIMESTAMPTZ` stores the instant;
API timestamps are emitted in UTC.

Indexes should cover `(status, published_at DESC)`, `category_id`,
`author_user_id`, and `(updated_at DESC, id DESC)` for deterministic listing.
Use bounded `ILIKE` search for title/slug with an escaped input and page/size
limits; no external search engine or special search infrastructure is justified.

### 3.4 Migration 9 Up and Down

Up runs in one transaction, consistent with migrations 1–8. It creates both
tables with their UUID keys, `TIMESTAMPTZ`, named checks, unique constraints,
foreign keys and indexes above. It also:

1. extends `security_events_target_type_check` to include `article` and
   `article_category` while retaining every currently allowed value;
2. extends `menus_component_key_check` with fixed `articles` and
   `article_categories` keys; the service registry must map them to
   `/admin/articles`/`articles:view` and
   `/admin/articles/categories`/`article_categories:view`;
3. inserts the nine named permissions in Section 4 idempotently: a pre-existing
   code must be checked for matching semantics and any incompatible collision
   must abort Up; `ON CONFLICT(code) DO NOTHING` alone is insufficient;
4. seeds system-owned menu rows by stable unique codes
   `demo_articles_directory`, `demo_articles_page`,
   `demo_article_categories_page`: directory is parent of the two pages;
   directory has no route/component/permission, pages use the fixed
   route/component/permission pairs, with active/visible state and explicit
   order. Seed idempotently, but fail on collision with a non-system or
   incompatible row; do not overwrite user-managed menus or auto-grant
   `role_menus`/`role_permissions`;
5. updates `app_metadata.schema_version` from 8 to 9 in the same transaction.

Down is a separate reviewed, transactional operation, never an automatic
deployment rollback. Acquire appropriate table locks before checking for
rows so concurrent writers cannot invalidate the checks. Refuse (raise an
error and leave schema v9 intact) if **any** article or category row exists,
including drafts, or **any** `security_events` row has either article target
type, including events for already-deleted records. Also refuse if any
Articles role permission/menu assignment exists, if any of the three Articles
seed rows is missing, altered or replaced, or if an Articles permission is used
by another menu.
Only when all checks pass may Down remove the exact unmodified system seed
menus and their unused permissions, restore the v8 menu/audit CHECK lists,
drop the empty article tables, and set metadata version back to 8. Never
delete audit rows or use `CASCADE` to force a rollback. An operator must
explicitly review and approve any exceptional recovery involving business
history; ordinary Down cannot discard it.

No GORM `AutoMigrate` is permitted. Before any persistent upgrade, the exact
Migration 9 SQL, backup, rollback and operational window require separate
approval.

## 4. Permissions and menu design

The minimum catalog additions are:

- `articles:view`
- `articles:create`
- `articles:update`
- `articles:delete`
- `articles:publish`
- `article_categories:view`
- `article_categories:create`
- `article_categories:update`
- `article_categories:delete`

Fixed Migration 9 menu seeds (with matching backend registry entries):

- Articles directory: no route; visible only when an authorized descendant is
  present;
- Articles page: `/admin/articles`, `articles:view`;
- Categories page: `/admin/articles/categories`,
  `article_categories:view`.

The menu database may contain only fixed `component_key` values registered by
the backend. The UI may hide controls based on effective permissions, but each
API handler must independently enforce the permission. Super-admin behavior
continues to come from existing IAM rules.

## 5. Backend boundaries and API contract

Implement a new `backend/internal/modules/articles` package with `model.go`,
`service.go`, `repository.go`, `handler.go` and tests. Keep responsibilities
strict:

- Handler: decode bounded JSON, parse UUID/query parameters, map domain errors
  to the standard envelope and attach request-aware audit context.
- Service: validate title/slug/body/category references, normalize slugs,
  enforce draft/published transitions, pagination bounds and permission-aware
  operation selection.
- Repository: SQL queries and transactions only; perform the business write
  and `audit.Insert` for its target ID in the same transaction and commit only
  after both succeed. Roll back on validation, database, authorization, audit
  insert failure; never expose raw SQL errors. A commit error is not proof that
  nothing committed: return an unavailable outcome and reconcile the state
  before any retry. Database atomicity prevents a committed mutation without
  its audit event. For a delete, audit the deleted row's ID inside the delete
  transaction. Reads create no events.
- Bootstrap: register the module and fixed menu component metadata without
  changing unrelated modules.

Proposed endpoints:

| Method | Path | Permission | Purpose |
|---|---|---|---|
| GET | `/api/v1/admin/articles` | `articles:view` | Search/list with `page`, `page_size`, `q`, `status`, `category_id` |
| POST | `/api/v1/admin/articles` | `articles:create` | Create draft article |
| GET | `/api/v1/admin/articles/:id` | `articles:view` | Read one article |
| PUT | `/api/v1/admin/articles/:id` | `articles:update` | Update editable fields |
| DELETE | `/api/v1/admin/articles/:id` | `articles:delete` | Delete a draft; published articles must be unpublished first |
| POST | `/api/v1/admin/articles/:id/publish` | `articles:publish` | Publish a valid draft |
| POST | `/api/v1/admin/articles/:id/unpublish` | `articles:publish` | Return to draft |
| GET | `/api/v1/admin/article-categories` | `article_categories:view` | List categories |
| POST | `/api/v1/admin/article-categories` | `article_categories:create` | Create category |
| PUT | `/api/v1/admin/article-categories/:id` | `article_categories:update` | Update category |
| DELETE | `/api/v1/admin/article-categories/:id` | `article_categories:delete` | Delete unused category |

All writes require the existing CSRF and same-origin checks. Responses use the
existing `code/message/data` envelope and `Cache-Control: no-store` for admin
data. Expected errors are `400` validation, `401` Session, `403` permission or
CSRF, `404` missing record, `409` duplicate slug/category-in-use,
`422` invalid publication transition and `503` unavailable. Named slug unique
violations (`23505`) and the named category-in-use foreign-key violation
(`23503` on category deletion) map to HTTP 409/40900 without SQL details,
including under concurrent writes. An article create/update referencing a
category that has already been deleted returns 422/42200; the database FK
still prevents an orphan record.

Delete policy for this demo: delete drafts only; a published article must be
unpublished first (otherwise 422/42200). Never cascade-delete articles from a
category operation or remove audit history.

## 6. Frontend scope

Add only the following pages using existing AdminShell and components:

- `/admin/articles`: searchable, paginated table with status/category and
  permission-filtered actions;
- `/admin/articles/new`: create-draft form;
- `/admin/articles/[id]`: edit form plus publish/unpublish/delete actions;
- `/admin/articles/categories`: category list and small create/edit form.

The editor uses plain title, slug, summary, category and body fields; status
changes are separate publish/unpublish actions.
Use a textarea for body initially; do not add a heavyweight rich-text editor.
The UI must implement loading, empty, error/retry and validation states and
must not treat hidden controls as authorization.

The proxy allowlist must cover only the exact paths above and their allowed
methods, including UUID validation for detail/action routes. No token or
article body is stored in browser storage.

## 7. Test and acceptance matrix

### Unit

- slug normalization, mixed-case collisions, invalid syntax and length;
- title/body/category validation and bounded query parsing;
- draft → published timestamp, published → draft timestamp clearing, invalid
  repeats and concurrent transition behavior;
- category-in-use deletion rejection;
- permission/error mapping and fixed menu component validation.

### Isolated PostgreSQL integration

- Migration 1→9 upgrade, empty safe Down, and Down refusal with any
  article/category/audit row, altered seed or role grants;
- article/category CRUD and unique constraints;
- concurrent create/update slug collisions return 409; concurrent category
  delete versus article insert respects the RESTRICT foreign key: if the
  insert wins, delete returns 409; if delete wins, an article referencing the
  removed category returns 422. Neither outcome cascades or creates an orphan;
- search, status/category filters and deterministic pagination;
- publish/unpublish timestamps and invalid transition handling;
- audit insert failure rolls back the matching article/category mutation;
  failed validation/unique/FK/transition cases produce no success audit row;
- every permission denial returns `403` and does not mutate data;
- audit rows are written for every successful mutation;
- disabling/removing the Articles module does not affect core tables.

### Browser E2E

Against real Go API, Next proxy and isolated PostgreSQL on desktop and mobile:

1. permitted user sees the Articles menu;
2. unpermitted user does not receive the menu and receives API `403`;
3. create draft, edit, search and paginate;
4. publish and unpublish with status reflected after reload;
5. category create/edit and category-in-use delete failure;
6. duplicate slug and invalid input errors are visible;
7. CSRF failure is rejected;
8. refresh preserves authenticated access without browser token storage;
9. existing Phase 2–3.5 Auth/RBAC/Menu/Settings/Media/Profile tests pass.

Acceptance requires actual commands and evidence in a future
`docs/PHASE36_ACCEPTANCE.md`, including `make check`, isolated PostgreSQL
integration, proxy tests, desktop/mobile Playwright, `git diff --check`, and
confirmation that persistent database and running containers were untouched.

## 8. Recommended implementation order

1. Obtain separate implementation approval of this fixed minimal scope.
2. Add and review Migration 9 in isolation; do not touch the persistent DB.
3. Add permission catalog and fixed menu registry/seed entries.
4. Implement repository transactions and audit events.
5. Implement service validation and state transitions.
6. Implement handlers, OpenAPI and exact Next proxy paths.
7. Add frontend list/editor/category pages.
8. Run unit and integration tests, then desktop/mobile E2E.
9. Run complete regression checks and write the acceptance report.

## 9. Risks and gates

- Migration 9 changes both business tables and shared permission/audit seed
  data; it must be additive, isolated-tested and reviewed before any deployment.
- Category RESTRICT and draft-only delete must be verified in concurrent tests
  before acceptance; no automatic Down may remove article/audit history.
- A body textarea intentionally provides no rich-text sanitization contract;
  if HTML authoring is later introduced, that is a separate security review.
- Media covers are excluded from Migration 9 and this minimal demo; future
  integration requires a separately reviewed scope.
- The module must remain removable and generic; no SEO, e-commerce,
  WhatsBazi-specific or public-site behavior belongs here.

Current recommendation: **CONDITIONAL GO for planning only; NO IMPLEMENTATION
AUTHORIZATION in this document.** Phase 3.6 may start only after separate
human approval of this revised plan. Migration 9 SQL must be separately
reviewed after it is written and before it is ever executed; this document
neither creates it nor approves execution.

## 10. Explicit non-actions in this preparation

This preparation did not create Articles code, create Migration 9, execute any
migration, modify the persistent development database, restart or replace any
container, or alter the accepted Phase 3.3–3.5 functionality.
