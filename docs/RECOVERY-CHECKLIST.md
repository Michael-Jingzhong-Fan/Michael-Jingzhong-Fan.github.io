# Conversation recovery inventory

The restored checkout contained only the old portfolio (`bfe56d4`). Git refs/objects, workspace files, archives and Docker storage did not contain the former application. Surviving cloud setup instructions described it but did not embed its source. This inventory separates requirements implemented again from actions that still require a real hosting account. It covers website work; the intervening insect-bite questions have no application feature to restore.

Every implementation below is recreated source. “Restored” means the behavior is implemented again; it does not mean the unavailable old source or visual layout was recovered byte for byte. The exact previous personal copy/assets and any unsaved user data cannot be reconstructed from requirements. Included content is clearly marked sample material.

## Framework and experience

| Conversation request / previously added behavior                             | Restored source                                                                  | Verification                                           |
| ---------------------------------------------------------------------------- | -------------------------------------------------------------------------------- | ------------------------------------------------------ |
| Scrap portfolio framework; general personal writing/record/keepsake site     | `app/`, `components/`, `backend/`; old framework removed, domain CNAME preserved | Public route browser checks and production build       |
| Conventional extensible frontend; final choice Next.js with React/TypeScript | `package.json`, Next App Router, standalone Docker output                        | Type checking, build and container smoke               |
| Rust backend instead of Java/C++; frontend/backend connected                 | `backend/src/`, `lib/server.ts`, same-origin API proxy                           | Actual PostgreSQL API tests; browser edits use Rust    |
| Black/rose gold, dynamic animation without excessive cost, mobile support    | `app/globals.css`, local fonts, CSS artwork, mobile menu; reduced-motion styles  | Mobile width checks, screenshots, accessibility scan   |
| Homepage, featured/latest writing, about and navigation                      | `app/page.tsx`, `app/about`, `components/shell.tsx`                              | Route and menu/browser tests                           |
| Journal filters/search, categories, list/grid and complete article routes    | `components/content.tsx`, `app/journal`, PostgreSQL full-text API                | Browser filter/search/layout checks and API search     |
| Markdown display/preview, safe rendering, sharing                            | `react-markdown`, Studio preview, CopyLink                                       | Markdown end-to-end checks; no raw-HTML plugin         |
| Keepsake categories, dialogs, permanent memory routes and sample labels      | `app/collections`, `app/memories`, MemoryDialog                                  | Filtering, Escape, image/dialog/page browser flows     |
| Bookmarks, reading activity, shelf export and explicit reset                 | `components/reading.tsx`, `dashboard.tsx`                                        | Persistence/export/reset UI tests and storage fallback |
| Activity statistics, category bars, progress and unread suggestions          | `components/dashboard.tsx`                                                       | Dashboard browser flow and responsive checks           |
| Daily memory rediscovery                                                     | `app/observatory/page.tsx`                                                       | Server-derived daily selection and real memory link    |
| Search shortcut/dialog, mobile menu, error/404/empty states                  | `components/shell.tsx`, app error/not-found, per-domain empty states             | Keyboard, failure, empty/missing and mobile tests      |
| RSS, sitemap, robots, social card, legacy Programming URL                    | `app/feed.xml`, sitemap/robots/opengraph-image, next.config                      | HTTP browser checks and build                          |

## Owner content and privacy

| Behavior                                                                    | Restored source                                 | Verification                                           |
| --------------------------------------------------------------------------- | ----------------------------------------------- | ------------------------------------------------------ |
| Publishing-key sign-in; hashed 12-hour cookies, HTTPS Secure prefix, logout | `backend/src/lib.rs`, Studio                    | Real login/logout/session and CSRF tests               |
| Rate-limited login and key rotation revoking sessions/private consent       | Shared auth/startup reconciliation              | Rust auth/key-rotation tests                           |
| Journal and memory create/edit/draft/publish/delete                         | Studio forms and content domain routes          | Real UI publishing and PostgreSQL CRUD/privacy checks  |
| Revision conflicts and stable addresses                                     | Shared input/read schemas; revision-checked SQL | Stale UI save and API update/delete conflicts          |
| Unsaved edit warnings, typed selectors, Markdown preview, item filters      | `components/studio.tsx`                         | Editor browser flow; strict TypeScript/ESLint          |
| JPEG/PNG/WebP uploads, orientation/metadata handling, bounded processing    | `backend/src/media.rs`                          | Actual encoded-image upload, full/thumbnail dimensions |
| Draft/unreferenced images private; publication controls visibility          | Media publication-reference authorization       | Anonymous 404→200→404 and UI gallery photo checks      |
| Versioned content export and atomic additive import                         | Content domain and Studio                       | Export→empty-DB import, duplicate-batch rollback       |
| Real backend errors; no misleading bundled-data fallback                    | API/server helpers, health probes, app errors   | API failure/search checks; readiness smoke             |

## Memory palace

| Behavior                                                                             | Restored source                                                    | Verification                                                      |
| ------------------------------------------------------------------------------------ | ------------------------------------------------------------------ | ----------------------------------------------------------------- |
| Optional lazy 3D loading, React Three Fiber/Three.js, three rooms                    | `components/palace.tsx`, `palace-scene.tsx`                        | No Canvas before entry; real Chromium WebGL rendering             |
| Photo previews projected on 2D planes within 3D                                      | Per-image 512px textures and plane meshes                          | Real upload/thumbnail request and rendered scene                  |
| Mouse/touch orbit/zoom, keyboard controls, reset and accessible object list          | OrbitControls, CameraKeys, HTML inspection buttons                 | Room/control/dialog browser flow; mobile layout                   |
| Bounded eight-object pages, explicit animation, hidden-tab pause, capped pixel ratio | Palace pagination and Canvas demand mode                           | Real >8-object paging and canvas persistence checks               |
| Dialog keeps scene/camera alive; GPU resource cleanup and fallback                   | Dialog outside Canvas; disposed per-photo textures; error boundary | Canvas identity survives inspection; accessible standalone routes |

The previous foundation did not establish a first-person game, multiplayer, a world editor, real-time account sync or server GPU rendering. Those are extension directions, not silently omitted recovered features.

## Workshop and connected tools

| Behavior                                                                         | Restored source                               | Verification                                              |
| -------------------------------------------------------------------------------- | --------------------------------------------- | --------------------------------------------------------- |
| Private local tasks/notes/time capsules                                          | `lib/workspace.ts`, `components/workshop.tsx` | Capture/reload/completion/sealed-text browser flows       |
| Deadline-based focus, history, today minutes, completion inbox and deduplication | settleFocus and workshop effect               | Deadline/import/reload tests and Node contract test       |
| Safe tool shortcuts with explicit account-connection limits                      | safeUrl schema and workshop                   | Unsafe URL tests and actual link/form browser test        |
| Bounded local state, cross-tab refresh, memory fallback and export warning       | `lib/local-store.ts`, reading store           | Schema limits and simulated storage-full browser test     |
| Export/validated import/review/replace, bounded Unicode round trips              | Workspace schema/import helpers               | 500-note Unicode round trip; browser import/export        |
| Separate secret-authenticated private integration webhook                        | `backend/src/integrations.rs`                 | Real ingestion authentication and owner-only reads        |
| Idempotent retry, bounded retention, transactional notification enqueue          | Event transaction plus outbox                 | Duplicate event/no extra jobs; queue-full rollback/retry  |
| Studio inbox source/text/unread filters, refresh, read/dismiss and instructions  | `components/integration-inbox.tsx`            | Actual webhook→Studio filtering/read/dismiss browser flow |

## Notifications

| Behavior                                                                                   | Restored source                                | Verification                                                                |
| ------------------------------------------------------------------------------------------ | ---------------------------------------------- | --------------------------------------------------------------------------- |
| Standard explicit opt-in browser notifications, Chrome/Firefox target                      | `components/notifications.tsx`, `public/sw.js` | Permission only after click; real worker registration; Firefox shared UI    |
| Local focus-only reminders independent of VAPID                                            | Local notification helper and workspace        | Opt-in UI + focus completion contract checks                                |
| Stable optional VAPID generation and configuration                                         | `scripts/push-keys.mjs`, Push config           | Key validation, actual VAPID/encrypted-message round trip                   |
| Capability-protected subscriptions/refresh/test/delete and quotas                          | Notifications routes + PostgreSQL              | Real capability rejection, test cooldown, capacity tests                    |
| Reviewed owner broadcast with bounded internal destinations                                | AnnouncementComposer and broadcast route       | Review-before-send UI test and API destination rejection                    |
| Separate owner-private device opt-in, generic alerts, rotation/opt-out revocation          | OwnerNotifications, owner routes/queue         | Private toggle UI; payload privacy/rotation/queue cancellation tests        |
| Persistent at-least-once outbox, leases/concurrency/retries/cleanup                        | Worker and indexed tables                      | Concurrent exclusive bounded claims, lease recovery, cleanup while disabled |
| Restricted provider destinations, DNS/HTTP deadlines, pinned public IP, no redirects/proxy | Endpoint/public-IP validation and delivery     | SSRF/unsafe navigation tests and implementation review                      |
| Worker click destinations confined to this site, no private caching                        | `public/sw.js`                                 | Executed worker-event tests and no-fetch-handler assertion                  |

A real external Chrome/Firefox push delivery remains a deployment acceptance check: no notification was sent to an external user during recovery. Headless Firefox cannot grant the notification permission through this test setup; that test is explicitly skipped, not represented as a pass.

## Cloud, hosting, preservation and deployment

| Request / behavior                                              | Restored result                                                   | Verification / remaining external step                                                        |
| --------------------------------------------------------------- | ----------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| Cloud setup and full local development                          | `npm run dev:full`, pinned toolchains/locks, env examples, README | Native API/Next build and browser testing; no environment publication                         |
| Production application, database and HTTPS containers           | Dockerfiles, Compose, Caddy                                       | Production images/health smoke; real TLS issuance needs your server/DNS                       |
| Minimal configuration and stable private credentials            | configure/push helpers; env examples and ignores                  | Local configuration and permission checks                                                     |
| Economical hosting vs AWS/CV and Linux guidance                 | `docs/HOSTING.md`                                                 | Dated prior research preserved with official sources; no provider purchased                   |
| Domain michaelfan.dev and existing GitHub hosting migration     | CNAME retained; DNS/runbook                                       | No DNS change; live server account/IP still required                                          |
| Automatic repository updates                                    | Validation CI + optional gated GHCR/SSH deployment                | Workflow/source checks; enable only after configuring server and secrets                      |
| Matching DB/upload backup, off-host guidance and tested restore | backup/restore scripts                                            | Local isolated Compose recovery exercise                                                      |
| User-facing cloud preview investigation                         | Honest documented platform limitation                             | No portal/preview URL was available; local browser tests are not a public preview             |
| Prevent another loss                                            | Checkpoint commits, final source ZIP/Git bundle                   | Save to external storage or push reviewed recovery branch; local workspace alone is temporary |

Final observed results and untested live-environment boundaries are recorded in [VALIDATION.md](VALIDATION.md). The hosting and notification runbooks describe the remaining account/domain configuration; reconstruction does not imply that those services have been deployed publicly.
