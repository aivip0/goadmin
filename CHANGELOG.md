# Changelog

## [0.1.9] - 2026-12-09

- Upgrade the Articles body field to a lightweight rich-text HTML editor with
  headings, emphasis, lists, blockquotes, code and safe links.
- Sanitize article bodies in both the editor and Go service, preserve legacy
  plain-text records, and reject bodies that contain no visible text.
- Refresh the administrator shell with a focused dark navigation rail,
  permission-aware menu groups and a cleaner page hierarchy.
- Redesign the Dashboard with responsive Bento statistics, compact trends,
  permission-filtered shortcuts, clearer activity records and complete light
  and dark mode styling.
- Improve desktop and mobile usability with 44px controls, reduced visual
  clutter, compact mobile metric grids and no horizontal page overflow.
- Fix Dashboard remaining active on unrelated administrator routes.

## [0.1.8] - 2026-12-01

- Serve administrator login only under the configured `admin.path`, such as
  `/control-panel/login`; `/login`, `/admin` and `/admin/*` now return `404`
  when a non-default path is active instead of revealing it through redirects.
- Generate navigation, account, article, plugin, log and authentication-failure
  links from the active administrator prefix.
- Stop forwarding `/api/v1/public/config` through the browser-facing Next.js
  proxy. The route remains server-to-server configuration for the proxy and
  must be kept on the private API network.
- Preserve the internal App Router paths through a non-client-exposed rewrite
  token so custom prefixes work without reintroducing legacy entry routes.

## [0.1.7] - 2026-12-01

- Fix first-time MFA enrollment returning `401` after a valid Microsoft
  Authenticator code. Confirmation now reuses the encrypted TOTP secret stored
  during enrollment instead of encrypting it again with a different random nonce.
- Add a regression test that verifies enrollment confirmation cannot depend on
  ciphertext generated with a new AES-GCM nonce.
- Document replayed-code `40103` responses for MFA verification.

## [0.1.6] - 2026-12-01

- Show a Microsoft Authenticator-compatible QR code during first-time MFA
  enrollment, generated locally from the per-login `otpauth://` URI.
- Keep the manual secret, copy action and authenticator link available as a
  fallback when a device cannot scan the QR code.
- Extend first-time MFA enrollment challenges from five to fifteen minutes so
  users have time to install and configure an authenticator application.
- Return expired or exhausted MFA challenges to the password form with a clear
  message instead of leaving users on an unusable code input.
- Report reused TOTP codes explicitly and advise waiting for the next code.
- Add Microsoft Authenticator time-synchronization guidance.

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
