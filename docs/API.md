# API contracts

All browser requests use same-origin `/api/*`; Next.js proxies to the trusted `BACKEND_URL`. The Rust service is internal in production. Errors return `{ "error": "..." }`, a meaningful HTTP status and request ID. Responses are `no-store`, including private images. Mutating browser routes require an exact `Origin: SITE_URL`. The webhook uses its separate bearer key instead of cookies/origin.

## Content

`GET /api/entries` and `/api/keepsakes` return `{entries: [...], total}` or `{keepsakes: [...], total}` for published content only. Optional `q` (120 characters), category, limit (1–60, default 60), offset (0–100000). Backend search uses PostgreSQL English full-text search; the journal’s already-loaded filter matches all terms in title/excerpt/tags. They serve different scopes. `GET /api/entries/:slug` includes the Markdown body; list summaries omit it. `GET /api/keepsakes/:id` returns a published memory. Unpublished/absent records return 404.

Owner routes require a valid session:

| Route                                    | Behavior                                                                          |
| ---------------------------------------- | --------------------------------------------------------------------------------- |
| `POST /api/auth/login` `{key}`           | Origin checked; global 10 attempts/minute; hashed 12-hour session.                |
| `GET /api/auth/session`                  | 200 authenticated or 401.                                                         |
| `POST /api/auth/logout`                  | Revokes server session and expires cookie.                                        |
| `GET /api/admin/entries` / `keepsakes`   | Up to 1000 complete published and draft records per kind.                         |
| `POST /api/admin/:kind`                  | Validated new record, no revision; duplicate 409.                                 |
| `PUT /api/admin/:kind/:id`               | Requires current positive revision; stable address; conflict 409.                 |
| `DELETE /api/admin/:kind/:id?revision=N` | Revision-checked deletion; conflict 409.                                          |
| `GET /api/admin/export`                  | Version 1 additive import format, without computed fields.                        |
| `POST /api/admin/import`                 | Up to 1000 records; entire transaction rolls back on duplicates or invalid media. |
| `POST /api/admin/media`                  | Exactly one multipart file, JPEG/PNG/WebP, maximum 12 MiB.                        |

Entries require slug, title, excerpt, body, YYYY-MM-DD calendar date, category (`Thoughts`, `Life & memory`, `Making things`), tags (at most 12), art (`architecture`, `orbit`, `landscape`, `window`), status (`draft`/`published`), and optional boolean sample/featured plus uploaded image URL/null. Memories use id, title, subtitle, note, mark, room (0–2), category (`Objects`, `Words`, `Places`), art, status, sample and image URL. See the shared Zod schemas for exact text bounds. Text bounds use Unicode code points on both content validators; browser form maxlength can be stricter for emoji. NUL and unknown authoritative fields are rejected. Read models add revision, updatedAt and derived minutes. Studio strips read-only fields before saving.

Images decode at most 8192×8192 and 128 MiB allocation, with two processing slots. Orientation is applied, metadata removed through JPEG re-encoding; full image fits 2048 pixels, thumbnail 512 pixels. `GET /api/media/:uuid?thumb=true` selects thumbnail. The owner may preview any registered upload. Visitors can fetch only images referenced by at least one currently published item; otherwise 404. Unpublishing cannot revoke copies already downloaded by visitors. Unattached files are retained for reuse; database/upload backups preserve them.

Imports are additive, not overwrite/restore. Browser content imports are bounded at 900 KB and API JSON bodies at 1 MiB. Large complete collections use database+upload backups. Exports contain media paths, not binary image data. Reimporting into the same nonempty collection correctly conflicts. Browser-local workspace imports use a separate format/8 MB limit and replace only after review.

## Private integrations

`POST /api/integrations/events`, `Authorization: Bearer INTEGRATION_KEY`:

```json
{
  "source": "task-board",
  "externalId": "task-42-done",
  "title": "A finished task",
  "body": "A little progress.",
  "url": "https://example.com/task/42"
}
```

Source: 1–60 lowercase ASCII letters/digits/underscore/hyphen; externalId: 1–200 characters; title: 1–120; body: 1–4000; optional HTTPS URL without credentials, bounded after normalization. Missing configuration returns 503, invalid credential 401. New events return 201 with id, duplicate:false and notificationsQueued; a retry with the same source/externalId returns 200, duplicate:true and queues nothing. Idempotency is retained with the latest 1000 events, not forever. Queue backpressure returns 429 and rolls back the event; retry the same external ID later.

`GET /api/admin/integrations/events` returns enabled and latest 100 events (including readAt). `POST /api/admin/integrations/events/:id/read` marks read; `DELETE /api/admin/integrations/events/:id` dismisses. Both return 204. No public feed includes these events.

## Authentication and health

HTTPS uses `__Host-in-between` Secure/HttpOnly/SameSite=Strict/Path=/ cookies; localhost HTTP uses `in-between`. Raw session tokens are never stored. Changing ADMIN_KEY revokes all sessions, private-device consent and pending private jobs at startup; public subscriptions remain. Treat the shared owner key as a password and recovery credential. Named owner/editor/viewer accounts use the separate invited-account contracts described in [Collaboration](COLLABORATION.md). Password-reset email and OAuth are not implemented.

`GET /health/live` checks the process. `/health/ready` checks PostgreSQL and writable upload storage. The frontend exposes the latter as `/api/health`; errors report real backend failure rather than silently returning bundled samples. Seed samples run once on a fresh database (`SEED_CONTENT=false` disables this); deleting all records does not reseed them on restart.

## Content workbench

Resource definitions optionally set `lookup` to `none`, `film`, `music`, `image` or `problem`. This is a section setting, rather than a choice on each entry. A linked catalogue attachment must match the configured kind; disabling lookup preserves existing attachments. Changing to an incompatible catalogue is rejected while existing entries or drafts refer to another kind.

`GET /api/sites/{site}/resources/{resource}?record={uuid}` returns the ordinary resource response filtered to one entry, including the correctly filtered `total`. It retains the same source publication, membership and personal-scope checks. Missing entries or entries from another source return an empty list. Page-module settings pair `resourceId` with optional `recordId` for individual-entry embeds; a `recordId` without a source is invalid.

See [Content workbench](CONTENT-WORKBENCH.md) for permissions, bounds, publication semantics and the preview-to-live transfer contract. New resource-scoped APIs cover `/api/admin/sites/{site}/resources/{resource}/drafts` (GET/POST, item PUT/DELETE, item `/publish` POST), `/records/{id}/history` (GET) and `/restore` (POST); public-path record `/links` and `/watch`; `/api/explore`; `/api/admin/media-library`; resource `/palace` (GET/PUT, `/publish` POST); resource `/people` (GET/PUT, `/decision` and `/pair` POST); `/api/personal/reminders` and `/inbox`; personal device opt-in at `/api/notifications/devices/{id}/personal` (PUT, `/status` POST); owner content export `/api/admin/sites/{site}/content-package` and private-copy install `/api/admin/content-packages/install`. Mutations require same-origin checks and their applicable session/role/device capability. Resource definitions may choose `people: true` as a dedicated workspace/member application mode; generic record writes cannot bypass its privacy contracts.

## Website documents and merging

See [Document workflows](DOCUMENT-WORKFLOW.md) for the File menu, authoring stages, format graphs and deployment boundary. Website documents accept optional `page.formatLink` graph metadata, `page.frame.navigation` custom menus and stable component `settings.pageId` destinations. Rust rejects missing page destinations, invalid/cyclic format parents and aliased local component mappings. The client prepares reviewed materialised page snapshots; the API does not infer additional format changes from a raw save.

`POST /api/admin/sites/{id}/merge` requires an owner session, the configured Origin and `{revision, kit}`. `kit` has the existing site-kit shape: `{site, resources, links?, palaces?}`. Its definition must retain every existing destination page, template, collection and reusable section, and preserve the destination identity/theme. New resources are forced to workspace-private. After locking and checking the exact revision, the server attaches all sources/records/links/placements and saves a history revision in one transaction. Conflicts return 409 without partial writes. The published snapshot is unchanged. Structured merge bodies are capped at 4 MiB.

Private whole-document copies reuse owner content export and `/api/admin/content-packages/install`. Both clone and merge prepare fresh uploaded-media/resource/record identities. Memberships, conversations, personal activity, notification subscriptions and mailing audiences are excluded. Shared document limits are 200 pages, 100 documents per workspace and 900 KB of structured definition; normal module/source limits still apply.

## Spatial page organisation and annotation selectors

Website definitions optionally include `pagePalace: {layout, pages}`. `layout` uses the existing room/door/UUID-placement contract; `pages` maps object UUIDs to unique existing page IDs (up to 200). Both validators reject dangling mappings and unbound placements. It is saved, previewed and published atomically with the website. Renaming retains IDs; deletion cleans mappings; merge namespaces imported spatial identities.

Public website and authenticated draft-preview page routes accept `?presentation=1` to render the ordinary page-embed presentation instead of the full website shell. This does not change authorization: public routes use the published document and draft routes require the existing session. Palace previews use that renderer on demand, respecting link-only, summary, representative-component and whole-page preferences and the usual embed recursion budget.

Comments accept optional `anchor: {source: body|lyrics, start, exact, prefix, suffix}` alongside `quote`. Positions/context lengths count Unicode code points. Exact text must match `quote`, be at the claimed current offset and match its adjacent context; invalid/stale selections return 400 without writing. Read models return the saved selector. Removal clears it along with the body/quote. Old comments without selectors remain valid. Client resolution preserves original quotes and reports ambiguous/removed locations.

See [Spatial workflow](SPATIAL-WEBSITE-WORKFLOW.md) for UI use and remaining service boundaries. Migrations `0026` and `0027` require normal reviewed deployment/backup handling.

## Publication review and entry regions

`GET /api/admin/sites/{site}/publication-review` requires a workspace session and reads one repeatable-read database snapshot. It returns website `revision`/`publishedRevision` and `sections`: each has its existing `resource` contract, `liveEntries`, editable `pendingDrafts`, `inDraft`/`inPublished` reachability, `publicEligible` and optional `palace` state (`revision`, `hasPublished`, `changed`, `canPublish`). Counts respect own-record scope and draft edit rights. No draft text is returned. The UI uses the existing draft and source-palace APIs for deliberate publication; this endpoint performs no mutations or permission changes.

`settings.recordDesign` optionally accepts `composition: stack|split` and `regions: {part: lead|main|aside}`. Keys use the existing seven entry parts; omitted regions use shared sensible defaults. Ordering and visibility retain their existing contracts. Both TypeScript and Rust reject unknown layouts/regions. Migration `0028_entry_layout_regions.sql` marks the strict JSON-client compatibility boundary. These fields are portable through existing template/component packs.

**Copy to another format** creates a new private draft through the existing draft API. Title/writing and compatible fields are copied; the original, publication, discussions and history are preserved. Section setup is shared with normal task-based writing. New page connections use the existing exact-revision website save; connection failures preserve the saved draft and report that its page needs attention. See [Coherence review](COHERENCE-REVIEW.md).

## Mailing lists

See [Mailing lists](MAILING-LISTS.md) for setup, consent and delivery limits. All writes require the configured same-origin header. Owner operations require the existing owner session; editor sessions can read list identifiers/names for component configuration. Subscriber addresses are never in public site records or list metadata.

| Route                                                                       | Contract                                                                                                                    |
| --------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `GET /api/admin/sites/:site/mailing-lists`                                  | Member list metadata, `configured`, `canManage`; no addresses.                                                              |
| `POST /api/admin/sites/:site/mailing-lists`                                 | Owner creates `{name}`; returns `{id,name}`.                                                                                |
| `GET /api/admin/sites/:site/mailing-lists/:list?offset=0`                   | Owner counts, up to 100 subscribers, latest 20 campaign reports; bounded offset.                                            |
| `DELETE /api/admin/sites/:site/mailing-lists/:list/subscribers/:subscriber` | Owner removes a scoped subscription and associated jobs/tokens.                                                             |
| `POST /api/admin/sites/:site/mailing-lists/:list/campaigns`                 | Owner `{id: UUID,subject,body,recipients}`; exact reviewed confirmed count, stable idempotent ID; returns `{id,duplicate}`. |
| `GET /api/sites/:site/mailing-lists/:list`                                  | Published-list metadata; members can inspect draft bindings.                                                                |
| `POST /api/sites/:site/mailing-lists/:list`                                 | Published-list signup `{email,consent,company?}`; generic 202 `{accepted:true}`.                                            |
| `POST /api/mailing/confirm`                                                 | `{token}` capability; consumes pending confirmation, returns 204.                                                           |
| `POST /api/mailing/unsubscribe`                                             | `{token}` capability; idempotent 204 for well-formed tokens.                                                                |

List bindings are `settings.mailingListId` on `mailing-list` blocks and must belong to the containing site. Publication reachability follows nested/reusable component groups. All authoritative changes and delivery eligibility checks occur on the Rust backend.
