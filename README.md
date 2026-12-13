# The In-Between

Michael Fan’s personal space for writing, keepsakes, a browser-local productivity workshop and a navigable memory gallery. Responsive black and rose gold design; local fonts, restrained CSS animation and optional, demand-rendered WebGL.

**Start in Documents** at `/`. Create a blank note or choose **Personal homepage** under **Start with a template** for an editable journal, keepsakes collection and palace. Pages, Layout and Content save automatically. Choose **Share** to invite a signed-in account as a Viewer or Editor, or explicitly enable viewing by anyone with the link. New documents start restricted. Open **Themes** to build a reusable design.

[Documents, sharing and themes](docs/AUTOSAVE-SHARING-AND-THEMES.md) describes this workflow, recovery and preview persistence. Earlier design reviews below describe past releases. Update the release worker before staging a new preview to continue the latest saved development workspace.

[Selection and version history](docs/HIERARCHY-AND-VERSION-HISTORY.md) describes hierarchy-based hover, direct text editing, responsive column removal and automatically grouped versions with preview-before-restore.

[Scoped insertion and boxes](docs/SCOPED-BOX-EDITOR.md) describes choosing an editing scope, inferred boxes and stable canvas docks.

This is the reconstruction of the application lost from the earlier cloud workspace. [Recovery inventory](docs/RECOVERY-CHECKLIST.md) maps the conversation’s requirements to source and checks. Exact former source, wording and pixels were unavailable; example writing and memories are explicitly labelled samples. Source is saved on `recovery/in-between`; publishing the cloud environment does **not** publish Git commits or back up application data.

The [authoring UX guide](docs/AUTHORING-UX.md) covers the redesigned editing dialogs, navigation, two-stage drag ranking and mixed blog with shared entry embeds.

The [Documents library](docs/DOCUMENT-LIBRARY-UX.md) at `/` and `/studio` provides search, recent files, stars, folders and contextual file actions, with one document per editor and saving independent of workflow navigation. Its [generated palace view and unified properties dock](docs/EDITOR-PROPERTIES-AND-LIBRARY-PALACE.md) add nested document/page doors, on-demand 3D navigation and content/style editing without changing stages. See [Workspace flows](docs/WORKSPACE-FLOWS.md) for contextual page/section navigation and mobile inspector review.

The [workflow follow-up](docs/WORKFLOW-CONTEXT-UX.md) adds return-to-file context, protected browser Back/Forward, named page creation, on-demand mobile component tools and the saved preview. Page address changes update linked designs without mutating their saved versions.

The [self-hosting guide](docs/SELF-HOSTING.md) explains how the public website and core builder interface are composed from the same editable component documents. Owners can design, privately try and activate the builder's own interface at `/studio/interface`, with independent recovery at `/studio/recovery`.

The [guided builder workflow](docs/BUILDER-GUIDANCE.md) separates Pages, Layout and Content, with a quiet structure view and clearer task landmarks. [Document workflows](docs/DOCUMENT-WORKFLOW.md) add private notes, File → Copy/Merge, stable page links and reviewed shared page formats.

[Spatial website organisation](docs/SPATIAL-WEBSITE-WORKFLOW.md) adds interchangeable hierarchy/palace views of the same page pool, shared page-embed presentation and on-demand interactive previews, application dock presets and context-anchored inline annotations.

[The authoring coherence review](docs/COHERENCE-REVIEW.md) connects creation, reuse, private draft conversion, visual entry regions and the previous publication review. Fresh v4 examples demonstrate split review layouts and a navigable page-palace arrangement.

[Delivery telemetry](docs/TELEMETRY.md) adds a private world → region → CDN explorer, customer-distribution filters, issue evidence and revisioned aggregate ingestion. Try **Delivery observatory** in the v5 filled examples or create it from the Workspaces templates.

The [editor workspace review](docs/EDITOR-WORKSPACE-UX.md) documents persistent commands, contextual properties, direct page-text editing, drag-only navigation guides and the Pages → Layout → Content workflow.

The [workspace usability audit](docs/WORKSPACE-USABILITY-AUDIT.md) covers compact pinned commands, visible task changes, direct shared-template editing, current-entry management, consistent workspace names and keyboard-accessible file tools. Existing entries can be reopened in **Entries → Current entries**; changes remain private drafts until reviewed.

## Run locally

Install Node 24, Rust 1.100 (rustfmt and Clippy), Docker Engine and Compose v2. No paid services or external account credentials are needed for local use.

```sh
npm ci
npm run configure -- http://127.0.0.1:3000
npm run dev:full
```

Open `http://127.0.0.1:3000`. `/studio` uses the `ADMIN_KEY` in the private `.env.deploy` file. The native API runs on loopback port 8090, PostgreSQL on loopback port 5433. Keep the terminal open; Ctrl+C stops the app processes, while the database volume persists. `npm run dev` alone runs only the frontend. For a production-style local container deployment:

```sh
docker compose --env-file .env.deploy up -d --build --wait db api web
```

Do not run native and container frontends on the same port simultaneously. GitHub Pages serves static files and cannot run this Next.js server, Rust API or PostgreSQL. No frontend API keys are required.

## What is included

The [content workbench](docs/CONTENT-WORKBENCH.md) adds task-based writing, private record drafts/history/scheduling, linked entries, shared photographs, reminders/push, editable palace rooms, opt-in profiles/matching and reviewed content transfer. Its authoring and management tools are reusable builder components.

The builder also supports [connected blog templates](docs/BLOG-TEMPLATES.md), [playable strategy/RPG templates and reusable page embeddings](docs/GAMES-AND-EMBEDS.md).

Open **Documents → Explore template examples** for an isolated personal-site playground, including writing/publishing, people/matching and an editor embedded in a page. See the [component review](docs/COMPONENT-REVIEW.md) and [editor workspace guide](docs/EDITOR-WORKSPACES.md).

- Journal, category/text filters, grid/list views, Markdown article pages, reading bookmarks, eight-visible-second reading tracking, activity charts and exports.
- Keepsake categories, dialogs and permanent pages; owner photo uploads; daily memory rediscovery.
- An owner editor for drafts, publishing, revision-checked edits/deletion, Markdown preview and atomic additive JSON imports/exports. Drafts and unreferenced uploads stay private.
- Lazy React Three Fiber/Three.js memory palaces: editable keepsake galleries, document halls and [generated page buildings](docs/SPATIAL-WEBSITE-WORKFLOW.md) with stable rooms, reciprocal doors, corridors/stairs and representative page projections. Walking, orbit and keyboard-accessible floor plans share the same page relationships; arbitrary architectural modelling is outside this feature.
- Browser-local tasks, notes, time capsules, tool shortcuts, deadline-based focus sessions and completion inbox; validated export/review/replace import. No account sync. Capsules hide text in the view, not cryptographically. Focus completion is checked while open or on return, not scheduled after closing the site.
- Explicit opt-in standard Web Push and a persistent, bounded PostgreSQL outbox. Local focus reminders work without VAPID. The workspace has a reviewed public announcement composer and separate opt-in owner alerts for generic private-inbox updates.
- A private webhook inbox for tool/build/calendar automations, authenticated by a separate integration key, with idempotent ingestion, filtering, read state and dismissal. This is a generic adapter endpoint, not native OAuth integrations with those services.
- RSS, sitemap, robots rules, social image, local fonts, error/empty states, legacy `/Programming.html` redirect, mobile navigation and global keyboard search.
- Non-root application containers, PostgreSQL, automatic HTTPS via Caddy, health checks, matching database/upload backup and restore scripts, validation CI and optional GitHub-to-server container releases.

The reusable [Mailing list component](docs/MAILING-LISTS.md) supports confirmed subscriptions, owner-only subscriber management, reviewed email updates, durable delivery and unsubscribe. Delivery uses optional server-side Resend credentials; previews pause delivery and isolate audiences.

## Private access and release previews

Production HTTPS now passes through a cookie-authenticated gateway. [Enable it on the existing VPS](docs/PRIVATE-RELEASES.md) to hide the entire unfinished site, remember sign-in for 30 days, build isolated previews from Git commits and publish or roll back code through developer controls. Preview data is disposable; publication preserves live content. Git pushes create development code, while publication is a separate reviewed action.

## Architecture and contracts

```mermaid
flowchart LR
  Browser[React / optional Three.js] --> Gate[Private cookie gate and release router]
  Gate --> Next[Next.js pages and same-origin API proxy]
  Next --> Rust[Rust / Axum]
  Rust --> PG[(PostgreSQL)]
  Rust --> Images[Private upload volume]
  Rust --> Push[Allowlisted browser push services]
  Tools[External automations] -->|separate bearer key| Rust
```

`lib/contracts.ts` validates data at the browser/server boundary; `backend/src/content.rs` validates all authoritative writes. Read models contain revision/update metadata and computed reading time; write models exclude computed fields. Uploaded image URLs are server-generated UUID paths. `lib/server.ts` handles server-only reads, `lib/api.ts` browser requests, `lib/local-store.ts` private browser persistence. Domain routes share authentication, origin checks and JSON errors from `backend/src/lib.rs`. API and privacy details: [contracts](docs/API.md).

The Rust worker uses leased outbox records, bounded concurrency, retry limits and delivery-time owner consent checks. The webhook event and its owner jobs commit together. Delivery is at least once; a crash after delivery can cause a duplicate. Chrome/Firefox use the standard Push API; actual background display depends on provider access, browser/OS settings and a real HTTPS deployment. [Notification setup and limits](docs/NOTIFICATIONS.md).

## Deploy and preserve

Follow [the hosting runbook](docs/HOSTING.md) for `michaelfan.dev`, Ubuntu, Docker/Caddy, DNS, credentials, backups and optional GitHub Actions deployment. A modest Linux VPS is sufficient; AWS is optional. No hosting account, DNS change, public deployment or paid resource is created by this reconstruction.

Save source to GitHub or download the recovery bundle. Back up PostgreSQL **and** uploaded files together. Browser-local records require their own exports; server backups cannot include them. The reconstructed migration is a fresh schema; do not apply it blindly to an unknown older deployment database.

## Verify

See [Testing](docs/TESTING.md) for coverage ownership and the policy for avoiding redundant tests.

```sh
npm run lint
npm run format:check
npm test
npm run build
npm run typecheck
cargo fmt --manifest-path backend/Cargo.toml --check
npm run backend:check
```

Rust tests require a disposable PostgreSQL server with database-creation permission. Set both `DATABASE_URL` and `TEST_DATABASE_URL` to its URL; tests create isolated databases and never send real push requests. With the normal API running, set `E2E_ADMIN_KEY` and `INTEGRATION_KEY` to the API’s local test values, then:

```sh
npm run backend:test
npx playwright install --with-deps chromium firefox
npm run test:e2e
npm run test:e2e:firefox
```

Do not run browser tests against a personal production database: they create and delete test content. The Chromium suite includes WebGL and automated accessibility checks; Firefox exercises the shared functional routes, with the headless notification-permission limitation recorded explicitly. Current reconstruction results are in [validation](docs/VALIDATION.md). CI repeats the checks against fresh PostgreSQL.

### Pages, templates and complete websites

Open `/studio/sites` to build pages, reusable template presets, custom blog sections with typed fields, navigation and themes without editing source. Separate websites live at `/sites/<id>/`. The document link shows saved updates to its permitted audience. Restoring a previous version updates that same link. The main website uses the same document renderer and reusable journal/dashboard/3D feature blocks. See [the site workshop guide](docs/SITE-WORKSHOP.md) and [architecture review](docs/ARCHITECTURE-REVIEW.md). This update includes a database migration; deploy through the normal reviewed code-release workflow.

The optional [Puck visual canvas](docs/VISUAL-SYSTEM.md) supports nested responsive layouts and real modules for uploaded video, spreadsheets, meeting rooms and hosted checkout. Templates can change menu position, links and page composition; navigation can also be placed as a module anywhere in a page. Portable template packs provide a sharing format without requiring authors to write React/CSS. [Keyboard editing and undo](docs/KEYBOARD-EDITING.md) explains shortcut scope, native text history, local document/form/layout history, clipboard fallback and saving.

Visual page composition and functional modules: [VISUAL-SYSTEM.md](docs/VISUAL-SYSTEM.md). Named accounts, invitations, shared draft editing and template sharing: [COLLABORATION.md](docs/COLLABORATION.md).

The [layout-first designer](docs/DESIGN-WORKFLOW.md) starts with ready-made page frames, categorized drag-and-drop components, navigation edge snapping, context actions and reusable sections. The accepted baseline is on `main`; new development previews continue from `recovery/in-between` through the reviewed VPS release panel.

The [competitor and source review](docs/COMPETITOR-REVIEW.md) evaluates the visual-builder product claims and records practices worth adopting from nine public repositories, with a proposed implementation order. Research recommendations are separate from the implemented feature inventory.

The [general builder guide](docs/BUILDER-CAPABILITIES.md) covers structured content, Notion-inspired page layouts, linked component versions, dependency-aware library sharing, presentation presets, local actions, and direct canvas saving/recovery. Live operational data is covered by the application builder below.

The [application builder](docs/APPLICATION-BUILDER.md) assesses TierListMaker, Gmail, Meet, SoundCloud, Instagram, Twitter/X, WhatsApp, Pinterest, Hinge, Tinder, BeReal and Letterboxd, and adds live typed records, forms, application views, media players and reviewed source ingestion.

The [community recipes guide](docs/COMMUNITY-RECIPES.md) assesses eighteen further services and documents personal tracking, discussions/annotations, voting, accepted answers, event responses and server-side filtering/sorting. It distinguishes these native capabilities from the remaining commerce, membership and conferencing systems.

The [blog templates guide](docs/BLOG-TEMPLATES.md) covers atomic mixed/specialised site creation, relative film/tier ratings, recipe cooking tools, timestamped music/lyric comments, private diaries and ordered art stages.

The [application capability review](docs/APPLICATION-COVERAGE.md) covers every requested product reference, connected starter templates, private conversations, on-demand media/problem lookup, cropping and optional OpenAI dictation. The same guide is available at `/studio/capabilities`.
