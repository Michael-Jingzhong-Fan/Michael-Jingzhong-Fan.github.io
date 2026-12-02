# Content workbench, relationships and personal applications

The workbench closes the gap between designing a website and using it daily. Open **Studio → Write & publish** at `/studio/write`. It keeps task-based writing separate from layout work, while using the same generated record forms and source contracts as the canvas.

## Try the features

1. Build the latest **private development preview** from `/_releases`, select **Preview in this browser**, then open `/studio`. Publishing code remains a separate release review; none of these changes automatically publishes a code release or a website.
2. Open **Write, find & publish**. Choose a website and a task: a thought, keepsake, film/music review, recipe, diary or coding note. Existing compatible preset sections are reused. Missing sources get a draft page and menu entry using the ordinary site document API. Review that page in Site workshop before publishing its layout.
3. Save an entry to a private draft, open **Preview formatted entry**, then **Publish now** or **Schedule publication**. Public-source Add/Edit forms also stage drafts. Changing a source’s display to a chat layout preserves draft publication controls; presentation does not change its editorial contract. Existing private application forms keep their direct-save behavior; writing through the workbench always stages a draft.
4. In an entry card, open **Entry history** to restore an older revision into a draft, or **Connections** to add labelled relationships and discover backlinks. Examples include a problem linked to a convention, a review linked to another entry, or a diary linked to a memory. Select **Notify me about replies and publication changes** for personal activity notices.
5. Use **Find connections**, or the header’s **Search all websites…**, to find visible pages and live records across sites. Direct entry links use stable IDs. Search does not disclose unpublished entry drafts. Editors’ page results open the private site preview.
6. Use **Media library** to label and find uploaded photographs, or **Reuse an uploaded image** inside an entry form. Existing image upload/crop/authorization helpers are reused.
7. Use **Reminders & notifications** to create dated reminders, read private activity and opt this browser into personal background alerts. Owners can expand **Connected tool notifications** to use the existing tool/build/calendar inbox and its separate owner-alert preference in the same workspace. First enable browser notifications in the Observatory. Reminders are processed by the Rust service even when no page is open. Chrome/Firefox still require HTTPS, OS/browser permission and configured VAPID keys. Background push is generic and contains no reminder titles, notes or watched-entry content. Changing accounts requires reconnecting the shared browser; password changes revoke account device consent. Sent alerts cannot be recalled.
8. Open `/studio/examples` and **Create filled examples**. Existing older playgrounds are retained; a fresh v2 playground adds **Writing & publishing**, **People & matching**, and **Builder within a page** alongside the original blog/music/film/recipe/coding/game/editor examples.

Code-release previews deliberately omit live push credentials and subscriptions. Test reminders/inbox there; actual background delivery needs configured push on the published installation.

## Draft and publication contract

`content_drafts` holds one separate editorial draft per entry ID. A new draft has no live `app_records` row; revising an entry preserves its live document until publication. Draft access follows source write permissions and own-record scope. Live game/project/conversation/people state is deliberately excluded. Uploaded draft media follows the existing private asset rules.

Publication locks the source then the draft and live record. The draft revision and its base live revision must match. Concurrent edits return a conflict and preserve the draft; they never silently replace newer live writing. Saving a scheduled draft cancels its schedule. The worker checks the publisher’s current active account and source permission at execution time. Failures clear the schedule, retain the draft and expose an error. Times are entered in browser local time and sent/stored as UTC. Due work is checked every 15 seconds; this is not a precise-to-the-second scheduler.

A database trigger retains the latest 30 live document revisions. Restoring stages a draft; it does not restore comments, ranking positions, personal states or deleted entries. Existing explicit record-write APIs remain live APIs for integrations and application state. Source read permissions and website-layout publication remain distinct from entry publication.

## Relationships and discovery

`record_links` stores bounded, labelled same-site relationships between existing live records. Both ends must be individually readable, and creating/deleting a link requires edit rights on the originating record. Backlinks filter the other end through the same permission checks. This is a useful lightweight relationship model; it is not a generic foreign-key field/formula/rollup engine.

Search returns up to 50 visible records and 50 pages per request, examines a bounded candidate window, and follows the current published/draft page permissions. Own-scoped data stays private to its author except the existing owner administrative access. Media listing applies asset and workspace authorization. The library currently organizes photographs by labels; audio/video still use the shared attachment fields. Usage counts cover live record references, not all draft/page references, and no destructive asset cleanup was added.

## Palace layout and navigation

A palace connected to a normal keepsake source supports up to 12 rooms, 24 undirected doorways and 500 saved placements. Room name, style, width/depth, memory position and facing have typed Rust/TypeScript contracts. The 2D plan supports drag placement, half-metre snapping, touch selection and sliders. Placements must stay inside their room. Saved layouts have revision checks and a separate published snapshot. Shared source layouts are editable by editors/owners; personal source layouts belong to each account.

The lazy Three.js view uses saved placement, room dimensions and doorway navigation. **Walk through rooms** adds focus-scoped WASD/arrow controls, drag-to-look and mobile hold buttons. Idle rendering remains demand-driven; optional animation is explicit. The existing accessible memory list and WebGL fallback remain. This is still a bounded room/gallery model, not arbitrary architecture modelling, collision physics or a multiplayer world. The legacy fixed palace remains available; use a source-connected palace or the filled example to edit layouts.

## Opt-in people and following feeds

The **People** source is a complete application mode, not a collection of loose record fields. The People and Social space kits compose it with normal feeds/conversations. Named invited accounts can publish a photo/bio profile, follow people, browse one profile at a time, like/pass, mutually match into participant-private rooms, block contact, and opt into an expiring random partner queue. Profile discovery and matching are separate opt-ins. Calls still require an explicit provider join; no camera/microphone starts through matching.

A normal feed’s **Filter and sort entries → Show posts from** selects a people directory in that website. Follow edges filter by record author principal. Blocking removes pairwise discovery decisions and prevents new messages in the directory’s matching rooms; message history is retained. Existing private room permissions continue to exclude nonparticipating administrators. This is an invited workspace feature, not anonymous public dating/chat. Per-site membership roles, public registration, reports and public anti-abuse operations remain future work.

## Reviewed preview-to-live content transfer

**Move preview content** exports design and source definitions, optionally live entries (only the exporter’s entries for personal sources), internal connections, palace layouts and referenced uploads. Original media referenced inside Markdown is included. Limits are 100 entries/source, 30 sources, 100 uploads, 8 MiB of upload bytes and a 14 MiB package. Large installations should use the existing database/upload backup and restore tools.

Download from a preview, switch to the published environment, review the package and choose a new website ID. Import uploads fresh assets, rewrites source/entry/asset identities, and creates one new private site in a transaction. Existing live sites and records are preserved. Imported sources start with workspace read access. Messages, account identities/settings, game progress, personal state, activity/history and private entry drafts do not move. Failed structured installation rolls back; any uploads already prepared remain private. This is deliberate additive transfer, not an automatic content merge or live-site overwrite.

## Builder components and boundaries

**Data & applications** now includes five atomic modules: Writing workspace, Website builder, Collection search, Media library and Personal notifications. They reuse the same components as their Studio routes. On the canvas they display a configuration placeholder; the saved preview opens the functional tool. This prevents recursively mounting a live editor inside itself during editing. Permissions still come from the API; placing a management module on a public page grants no edit access.

Migrations 0018–0022 add the storage. The existing API container runs publication/reminder and notification workers; no extra service or frontend framework is required. No new dependency or competitor source was imported. Provider-backed email, paid order/subscription/ticket lifecycles, public community moderation, formulas/rollups and native media infrastructure are not implied by these additions. See the executable coverage assessment in `/studio/capabilities` for remaining systems.

The workspace home now lists your websites. **Write here** selects the right website; section selection is retained in the URL, and **Configure this section** opens that same source in the builder. See [Workspace flows](WORKSPACE-FLOWS.md).
