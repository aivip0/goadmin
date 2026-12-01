# Changelog

## [0.1.5] - 2026-12-01

- Add a global Sign out button to the administrator header so logout is
  available from every management page on desktop and mobile.
- Keep Sign out all sessions on the Dashboard while avoiding duplicate Sign out
  controls.
- Surface logout failures in the administrator shell and refresh the route after
  the database Session has been revoked.

## [0.1.4] - 2026-12-01

- Add a configurable administrator path through Settings. Next.js rewrites the
  configured prefix while legacy `/admin` links redirect to it for compatibility.
- Add optional global TOTP MFA with enrollment, confirmation and login
  verification before a database Session is created.
- Encrypt active and pending TOTP secrets with `SETTINGS_ENCRYPTION_KEY`, store
  only hashed login challenges, reject TOTP step replay and cap challenge attempts.
- Add Migration 14 for MFA tables and the `admin.path` / `security.mfa_enabled`
  settings defaults, with protected rollback behavior.
- Add settings capability metadata so MFA cannot be enabled without a valid
  32-byte encryption key.
- Update authentication UI, API documentation, OpenAPI, deployment guidance and
  tests for the new security flow.

## [0.1.3] - 2026-11-16

- Add `go-admin upgrade` to preview and apply conflict-aware updates to generated
  projects using a three-way comparison against the recorded template release.
- Preserve `.env`, local edits and deletions; retain upstream-removed files;
  refuse conflicts and do not run database migrations or install dependencies.
- Add upgrade safety and idempotency tests and document the update workflow.

## [0.1.2] - 2026-11-16

- Resolve the latest stable template through GitHub's stable-release redirect,
  avoiding dependence on the unauthenticated GitHub API rate limit.
- Validate that the redirect ends at this repository's stable semantic-version tag.

## [0.1.1] - 2026-11-16

- Accept GitHub release tarballs containing a PAX global metadata header while
  continuing to reject links, special files and unsafe archive paths.
- Validate the generator against the actual GitHub release archive.

## [0.1.0] - 2026-11-16

- Initial public GoAdmin Kit starter baseline.
- Added Go + Gin backend, PostgreSQL migrations 1–13 and Next.js App Router frontend.
- Included authentication, sessions, RBAC, dynamic menus, settings, media,
  audit/login logs, profile, articles demo, notifications, API keys, jobs and
  the trusted local plugin system.
- Added the `go-admin` project generator and environment doctor.

The initial release does not include an online plugin marketplace, arbitrary
code execution, or a production deployment approval.
