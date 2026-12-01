# Building applications from reusable parts

For the current per-product capability assessment and newer shared authoring features, see [Application coverage](APPLICATION-COVERAGE.md). The historical remaining-work tables below predate participant-private conversations and catalogue/dictation adapters.

For the newer game templates and cross-page presentation interface, see [Games and embeds](GAMES-AND-EMBEDS.md).

The examples in this request test more than page appearance. They need different combinations of content, records, permissions, media, communication and external services. This extension adds a reusable application-data layer and several working views. It does not turn a layout preset into an entire commercial service.

## Assessment of the requested examples

| Example       | What can be constructed with this extension                                                                                                                                        | Further systems needed for a full equivalent                                                                                                                                                                   |
| ------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| TierListMaker | A persistent board with horizontal tier rows or columns, named tiers, image cards, drag-to-move, keyboard/touch move selectors, generated entry forms and shared or personal data. | Free placement/reordering within a tier, rendered image export and public remix/discovery.                                                                                                                     |
| Gmail         | An inbox-shaped page with side navigation, personal records, labels as choice fields, search and entry editing.                                                                    | OAuth/IMAP mailbox connections, sending/receiving email, threads, attachments, spam handling and provider synchronization. An inbox record is not an email.                                                    |
| Google Meet   | A meeting page composed with the existing explicit join/leave Jitsi capability.                                                                                                    | Provider administration or an owned conferencing deployment with signalling, TURN and an SFU; recording/moderation and Google account integration. The Google Meet REST API is not a replacement media server. |
| SoundCloud    | Uploaded audio with seekable playback, a music catalogue, cover art and explicitly loaded SoundCloud/Spotify players.                                                              | Waveforms, audio transcoding, continuous/background playlists, licensing and provider-account synchronization.                                                                                                 |
| Instagram     | A photo/video feed or image gallery with member-authored entries and uploads.                                                                                                      | Follow graphs, reactions/comments, recommendations, stories/reels processing, moderation and a broader registration model.                                                                                     |
| Twitter/X     | A shared text/media feed, author attribution, search and a workspace conversation.                                                                                                 | Follows, replies/threads, mentions, reactions, reposts, ranking and moderation.                                                                                                                                |
| WhatsApp      | A persistent conversation shared with the invited workspace members allowed to read its source; five-second refresh while visible.                                                 | Participant-scoped direct/group rooms, delivery/read receipts, attachment messages, end-to-end encryption and calling. This workspace conversation must not be presented as a confidential direct message.     |
| Pinterest     | Masonry image boards, categories, source links, uploads and reviewed public metadata/CSV ingestion.                                                                                | Per-user boards/saves, recommendations, visual search and authenticated Pinterest API integration. Metadata inspection does not copy Pinterest's image catalogue.                                              |
| Hinge         | Profile directories/decks, photos, interests and configurable profile fields.                                                                                                      | Profile ownership/visibility beyond current resource policies, discovery preferences, prompts, likes, matching, reports and participant-private messaging.                                                     |
| Tinder        | Sequential profile browsing with reusable profile data and mobile layouts.                                                                                                         | Swipe decisions, mutual matches, location-aware discovery, moderation and private conversations. “Next profile” is browsing, not matching.                                                                     |
| BeReal        | A shared moment diary with photos, writing, dates and notifications already available elsewhere in the application.                                                                | Scheduled capture windows, dual-camera capture, friend policies and the posting/reveal rules. A normal feed does not enforce these rules.                                                                      |
| Letterboxd    | A film diary with ratings, watched dates, reviews, posters, source links, reviewed Letterboxd CSV imports and public RSS/Atom inspection. Rewatches remain distinct.               | Licensed film catalogue enrichment, richer list/diary statistics, account synchronization and the social graph.                                                                                                |

These are composable starting points. The remaining columns are deliberately explicit: similar screens do not establish equivalent behavior, infrastructure, privacy or scalability.

## The normal authoring workflow

1. Open **Site workshop → Data & apps → Create data source**. Choose a starting point: notebook, film diary, image board, community feed, music catalogue, profiles, project/ranking board, conversation or personal inbox.
2. Give it a name. **Fields and access** is optional; it contains typed fields and access choices without requiring code.
3. Use **Add entry** and the generated form, or import reviewed entries. Uploads can be attached to image/audio/video fields. A permitted member can upload through that source; the normal site upload endpoints retain their editor restrictions.
4. In the canvas, add **Data & applications → Live application**. Configure its **Data source** and **Show as** choices. You can also create and connect a source directly in Configure.
5. Save the page draft, preview it, then publish the page deliberately. Multiple modules can select the same source and show it as a table, cards, feed, masonry board, reviews, profiles, board, calendar, conversation or inbox.

New application layout presets put these pieces into a frame. Inserting a preset does not silently provision a database or make it public: choose/create its source in Configure. A board needs a choice field for lanes; a calendar needs a date field. Tables and other views use bounded server pagination (50 entries per UI page), with counts and explicit next/previous controls. Board/calendar/profile views display the current result page; they are not an unbounded download of the whole resource. Search matches titles, writing and field values. Views choose image/audio/video, choice and date fields automatically, plus the numeric `rating` field. Optional explicit bindings can override those choices without changing the data.

The project/ranking board supports both pointer dragging and a Move selector. In Configure, **Presentation → Tier rows / list** selects horizontal ranking tiers; **Columns / cards** gives a column board. The Data & apps browser has the same **Board layout** choice. The unassigned pool comes after the named lanes. Conflicting changes fail with a visible error and can be retried after refresh. A profile deck offers previous/next browsing; it does not invent a dating decision or mutual match.

## Data, permissions and lifecycle

Page documents contain a source UUID and presentation choice. Rows live separately in PostgreSQL. Saving, publishing or restoring a page document does not resave or roll back its live rows. A code-release preview still clones the whole database and upload store; preview experiments stay there, and publishing code preserves production data. Deleting an entire website deletes its resources and records through foreign keys. Matching database/upload backups remain necessary.

Sources have three plain policies:

- **Read:** signed-in workspace members, or visitors when a `records` module using that source is reachable in the published website document.
- **Write:** owners/editors, or all invited members. Visitors cannot write anonymously.
- **Scope:** all source records, or each member's own records. Workspace owners administer all personal records. Personal scope cannot be public.

Members edit/delete their own records; editors also manage other records in shared sources, and owners administer all. Ownership comes from the authenticated account, not a client-supplied author ID. Resource creation requires an editor; source policy/schema changes require an owner. Changing a source to public asks for review in the UI. After that source is used on a published page, its live entries, including future entries, are immediately visible. Live data does not acquire a second content-publication draft automatically.

Record mutations check same-origin requests, field types, source/website ownership, media ownership and revisions. A conflicting save keeps the form's edits. Personal-source uploads carry their author identity; other members cannot retrieve or attach them merely by knowing the URL. Publication authorizes only typed references from reachable public sources. Changing a source back to workspace visibility removes anonymous media access unless another explicit published reference still shares that file.

Resources support up to 20 fields, 30 sources per website and 20,000 rows per source. Schema edits preserve existing field keys/types/choices and requiredness once rows exist; optional fields may be added. Create a new source for incompatible schema changes. There is no SQL/JavaScript evaluator in the visual editor.

Reusable component/template packs carry design, not application rows or live source connections. Installing a pack disconnects its live views and reports that they need configuration. Choose the receiving site's source explicitly. Independent copies within the same website retain their connections, so a new layout can intentionally share existing data.

## Media and external players

The existing bounded upload/range service now accepts MP3, Ogg audio, WAV and M4A as well as MP4/WebM video, up to 64 MiB. Browser codec support still determines playback. This is original-file playback, not a transcoding/streaming platform. **Audio player** is a standalone canvas component, and music records can contain uploaded audio and cover art.

**External media player** accepts a supported SoundCloud, Spotify, YouTube or Vimeo URL. The renderer derives a fixed provider iframe URL rather than accepting arbitrary markup. It contacts that provider only after **Load media player**, and **Unload player** removes the iframe. Provider availability, account requirements, cookies and licensing remain under that service's control. The existing meeting component similarly starts only on an explicit join action.

## Reviewed source ingestion

Use **Data & apps → Import records with review**:

- CSV imports accept headers matching field IDs/labels, plus common Letterboxd columns such as Name, Year, Rating, Watched Date, Review and Letterboxd URI. Extract the relevant CSV from your export first. Files are limited to 900 KB and batches to 100 entries. The JSON request must also fit the API’s 1 MiB body limit; split unusually long or heavily escaped batches if necessary. The UI shows entries before a separate import action.
- Owners may inspect one canonical public HTTPS HTML/RSS/Atom URL. HTML inspection extracts title, description, attribution and an image-source link. RSS/Atom inspection returns up to 100 entries and recognizes Letterboxd film-year/rating metadata. It does not follow links recursively or run page scripts.
- The whole import is transactional. Exact imported rows have a stable content fingerprint, so re-importing an unchanged batch skips duplicates while preserving manual edits. Distinct dates, ratings or writing produce distinct entries, including rewatches of the same film. There is no automatic synchronization or destructive upsert.
- Source URLs remain provenance links. Remote artwork URLs are stored as links where an appropriate field exists; images/audio/films are not downloaded wholesale. Upload your own usable artwork, or add a provider-specific licensed enrichment connector later.

The inspection service has an explicit host allowlist, public-address validation and pinned DNS, HTTPS-only requests, no ambient proxy/cookies/authentication, no redirect following, response/time/concurrency limits and pacing. It reads `robots.txt` before the page/feed. Refused/unavailable robots policies, long crawl-delay requests and source refusals produce visible errors. Its conservative robots matcher supports product-agent groups, path precedence, wildcard/end matching and unreserved percent escapes; inspected URLs themselves reject encoded paths and query parameters. It is not a full headless-browser crawler or a claim of complete RFC 9309 implementation.

Default hosts are Letterboxd, English Wikipedia, TMDB's website, SoundCloud, Spotify and Pinterest, including the listed canonical www variants. Operators can set `SOURCE_IMPORT_HOSTS` to a comma-separated list of exact hosts in their private deployment environment and recreate the API container. Code previews use their own environment files and the built-in allowlist unless configured separately. Local/private addresses remain blocked even when a hostname is listed. Do not put API secrets into inspected URLs. Inspection results/errors are retained for 30 days; `/api/admin/sources/history` returns the owner's 20 most recent attempts. Provider requests are separate from importing the reviewed result into a chosen source.

## API contracts

`lib/records.ts` describes resource policies, typed fields, record input/output and view names; Rust validates them independently with shared acceptance fixtures. The capability registry adds `records`, `audio` and `embed`. The existing site document remains v1/v2 compatible, with additive settings. Migrations `0007_app_resources.sql` and `0008_record_media_scope.sql` protect the new runtime boundary.

| Endpoint                                                             | Contract                                                                        |
| -------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| `GET/POST /api/admin/sites/{site}/resources`                         | List workspace source definitions / create an editor-authorized source.         |
| `PUT /api/admin/sites/{site}/resources/{id}`                         | Owner-only revision-checked schema/policy change.                               |
| `GET /api/sites/{site}/resources/{id}`                               | Policy-checked definition, result page, counts and current account permissions. |
| `POST /api/admin/sites/{site}/resources/{id}/records`                | Validated authenticated creation with server-owned identity.                    |
| `PUT/DELETE /api/admin/sites/{site}/resources/{id}/records/{record}` | Authorized revision-checked update/delete.                                      |
| `POST /api/admin/sites/{site}/resources/{id}/import`                 | Editor-only atomic, fingerprint-deduplicated batch.                             |
| `POST /api/admin/sources/inspect`                                    | Owner-only bounded metadata/feed inspection; no record write.                   |
| `GET /api/admin/sources/history`                                     | Owner-only recent inspection outcomes.                                          |

## Official-source findings

Fetched on 30 November 2026; HTTP outcomes and hashes are in [the source manifest](research/app-archetypes-sources.json). This was documentation review, not an authenticated provider integration test.

- [Letterboxd's API page](https://letterboxd.com/api-beta/) explicitly points to account import/export and profile RSS, and recommends TMDB for general film metadata. Its [CSV guidance](https://letterboxd.com/about/importing-data/) documents film identifiers, ratings and related import fields. This supports export/feed adapters before a bespoke scraper.
- [Gmail documentation](https://developers.google.com/gmail/api/guides) separates mailbox operations, sending, authorization scopes and server authorization. A generic web fetch cannot replace that integration.
- [Google Meet's API overview](https://developers.google.com/workspace/meet/api/guides/overview) describes meeting resources and integration APIs; it does not make the website's Rust API into a conferencing media server.
- [Pinterest's API reference](https://developers.pinterest.com/docs/api/v5/) and [SoundCloud's guide](https://developers.soundcloud.com/docs/api/guide) describe authorized provider operations. Their public pages/widgets and authenticated data APIs are different capabilities.
- [TMDB's guide](https://developer.themoviedb.org/docs/getting-started) requires an API key and agreement to its terms. That connector is a subsequent, server-managed integration rather than a key stored in a page document.
- [RFC 9309](https://www.rfc-editor.org/rfc/rfc9309) informs the crawler policy. Robots handling governs automated fetching; it does not grant permission to redistribute media.

The useful next layers are participant-scoped communication resources, social relationships/interactions, typed automation, and server-managed provider connections. They should be added as real contracts behind simple components, with each capability tested before a preset claims it.

## Entry styles without extra setup

Normal use remains **choose a layout → connect data → add entries**. Application starting layouts select a suitable entry style automatically. No new template hierarchy or binding screen is required.

In a live application's Configure panel, **Customize entries** is closed by default. It offers Classic, Compact, Media first and Message styles. Two further closed panels let experienced authors choose compatible fields (cover, audio, video, rating, grouping and date) and show/hide/reorder entry parts. Reset restores automatic appearance. Explicit missing or incompatible fields never silently switch to a different field; Configure reports unavailable selections. Title and writing remain core record properties.

Save a configured live application as an existing reusable component to share its entry style, or include it in an existing page template/portable library pack. There is no separate entry-template library to maintain. Pinned component versions preserve appearance; library installation still disconnects live data and requires choosing the receiving source. Field bindings use that source's field IDs, so check bindings when connecting a different schema. Appearance changes do not change access policies or remove authorized editing controls. Table views retain their schema-column presentation; entry styles apply to card/message/profile/review presentations inside collection arrangements.

Internally, data loading (`use-record-data`), revision-aware writes (`record-client`), generated forms (`record-form`), entry composition (`record-card`/`record-design`) and collection arrangements (`record-collection`) have separate contracts. Boards/calendars receive fields and callbacks instead of API paths. The existing page document stores only optional `recordDesign` settings. Shared Rust/TypeScript fixtures validate the bounded format; migration marker `0009_record_design.sql` guards its runtime compatibility boundary.

The subsequent [community recipes](COMMUNITY-RECIPES.md) add per-person tracking/private notes, discussions, quoted passages, votes, accepted answers and event responses, with a further eighteen-product assessment.

The [blog templates](BLOG-TEMPLATES.md) add connected website kits, structured recipe/gallery fields, exact relative ranking and timestamped native audio comments.
