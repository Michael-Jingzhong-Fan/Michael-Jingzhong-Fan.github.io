# Application coverage and authoring contracts

The current, executable assessment is [`lib/application-recipes.ts`](../lib/application-recipes.ts), displayed at **Studio → Template capabilities** (`/studio/capabilities`). It covers all 36 named references, including the original social/media products, later community/commerce products, both games, the IDE, LeetCode, Notion and Figma. Each entry names a working starting template, implemented behavior and remaining systems. A coverage test requires every reference and validates connected template sources.

This supersedes the missing-capability columns in the earlier application/community research where newer behavior has been added. It does not claim commercial feature parity. In particular, authenticated mailbox synchronisation, payment-backed orders/subscriptions/pledges, event capacity/tickets, recommendations, end-to-end encryption, native multiparty media and a code judge still require development or provider integrations. Outbound mailing lists have their own configured delivery provider. Opt-in invited-member profiles, follows, matching and pairing are now implemented; see [Content workbench](CONTENT-WORKBENCH.md). A page resembling those products is not evidence those systems exist.

## Reuse and authoring hierarchy

- A website kit composes pages, navigation, source definitions and complete functional modules. New kits include social spaces, community hubs, media libraries, story archives, creator spaces, listings/enquiries, events/calls and profile directories. Community sources stay private by default.
- A source preset chooses useful fields, access rules and optional behavior. Pickers group presets into writing/memories, media/interests, community, workspaces and games. A beginner need not configure each flag.
- Existing **Live application** remains the underlying canvas component. The dock also offers purpose-specific starting points, including grouped Shop & enquiries and Coding notebook components. They reuse the same record/private-room implementations and connect to the appropriate source presets. Uploaded media, catalogue adapters, crop controls, playback bridges and dictation are internal shared helpers, not extra palette items. See the [spatial/application workflow](SPATIAL-WEBSITE-WORKFLOW.md).
- Add/Edit entry uses the same generated form in every applicable template. Code fields reuse CodeMirror; artwork reuses the upload service; activity reuses existing comments/ratings/progress. Page layout stays in the categorized drag/drop canvas and right-click inspector. Double-click a heading or text component for a focused plain-text/Markdown edit with undo history; arbitrary executable markup is not accepted.
- `/studio/examples` creates a private editable playground, including coding practice/conventions and private-room examples. Create a fresh copy to obtain pages added after an older playground was created. Public production data is not replaced.

## Explicit catalogue lookup

The generated entry form offers **Find a film, song, image or coding problem**. No search runs while typing and no scheduled crawler was added. Results apply only after selection. Existing writing and populated solution fields are preserved. Provider failures retain manual entry as a working path.

Adapters share bounded transport, caching, selection tickets, provenance and image processing:

| Lookup | Adapter and behavior                                                                                                                                                                                                                                                                                                                   |
| ------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Films  | Optional TMDB search with a server-side API read access token. Without it, Apple search provides limited film coverage, clearly labelled.                                                                                                                                                                                              |
| Music  | Apple song metadata, artwork and limited audio previews. A canonical SoundCloud track can replace linked playback. It is not a full-track streaming licence or an Apple Music account connector.                                                                                                                                       |
| Images | Wikimedia Commons image search with creator/licence/source credits. Imported artwork can be cropped as a poster, square, landscape or original proportions. This supports Pinterest-style boards; it does not synchronize private Pinterest accounts.                                                                                  |
| Lyrics | Explicit LRCLIB lookup by title/artist, reviewed matches, optional instrumental result and retained provenance. User-supplied lyrics also work. Existing Genius page links remain supported; no authenticated Genius catalogue or annotation synchronization is claimed.                                                               |
| Coding | LeetCode's public title index, cached for a day; public problem details and Python/C++ starter signatures load on selection. Paid-only problems are excluded. Statements are stored separately from personal writing. Solution fields are editable, bounded to 5,000 characters each; notes use the usual 20,000-character body limit. |

Provider metadata caches expire after 24 hours, selection tickets after seven days. Cleanup runs during requests, with bounded retained cache/ticket counts. Requests have time/size limits, two concurrent provider slots and a global 20-lookups-per-minute limit. API destinations and artwork CDNs are fixed allowlists, redirects are disabled, and arbitrary image URLs cannot be submitted to the fetch endpoint. The older arbitrary-public-page/RSS inspector retains its separate DNS-pinned, robots-aware transport and reviewed import workflow.

`catalog` is an optional, strictly validated record attachment in both Rust and TypeScript. It retains provenance, approved playback, optional statement/snippets/topics and lyric-source links. Old records remain valid. Normal edits and board moves preserve the attachment. Metadata does not change source or media authorization. Remote images enter the same decoder, orientation correction, bounded resize, thumbnail and private-source storage path as uploads; cropping creates another normal uploaded asset.

Music playback uses one shared adapter in cards and activity panels. Native audio and approved Apple excerpts expose seek/current time. SoundCloud loads only after an explicit button and uses its official Widget SDK for progress/seek events. Timestamp comments use that playback clock; provider availability and tracking protection can prevent playback. Uploaded audio takes precedence when present. Lyrics can be selected for a quoted annotation, or entered through the existing quote field. Annotations now retain source offsets, original wording and surrounding context, highlight inline and reconnect after insertions when the surviving passage is unambiguous. Removed or ambiguous text keeps its original quote and is explicitly unlinked. See [Spatial workflow and inline annotations](SPATIAL-WEBSITE-WORKFLOW.md).

## Participant-private conversations

Choose **Private direct and group conversations**, or a website kit with a Messages page. Unlike the older workspace-wide chat source, room membership is a server-enforced read boundary.

- Only authenticated invited accounts and the stable recovery-owner principal can participate. A signed-in participant creates a named room and explicitly selects 2–20 total participants. Membership is fixed for the first version; create a new room for a different group. **Who can read this conversation?** shows its participants and disabled access.
- Being an owner/editor does not grant room-message access when not selected. Server/database administrators still control stored data; this is not end-to-end encryption. The invited-account picker exposes display names/account identities within this private workspace.
- Messages are plain text, up to 5,000 characters, with server-owned authors and timestamps. Author-only removal clears the body and leaves a tombstone. No message-attachment or read-by-person receipt claim is made.
- Client-generated message IDs make unchanged retries idempotent. Reusing another sender's ID or changing a retry's body fails. Per-principal writes and room limits are transactional. Limits are 100 rooms/source, 10,000 messages/room and 100 sends/person/hour.
- Pages contain the latest 50 messages with older-page navigation. Per-member monotonic read cursors produce unread counts. Visible pages refresh every five seconds; hidden tabs do not poll. This is polling, not a realtime delivery guarantee.
- Every route checks the source/site pair, active session and participant membership. Private-room sources cannot become public, and populated room sources cannot switch modes. Deleting a source/site cascades to rooms, memberships and messages. Code previews clone these records with the database; publishing code preserves live data.

## Dictation

Focus a textarea or an editable CodeMirror field and choose **Dictate**. This includes generated entry forms, comments, notes and same-origin canvas text controls. Record up to two minutes, stop, explicitly transcribe, review/edit and insert. Inserting updates the existing controlled form/editor rather than submitting it. If a textarea changed meanwhile, insertion appends instead of overwriting newer writing. Closed/read-only fields and character limits are checked.

The browser uses `getUserMedia`/`MediaRecorder`, supporting current Chrome and Firefox over HTTPS (localhost also works). Audio remains in browser memory until **Transcribe recording** sends it to the authenticated Rust endpoint and then OpenAI. It is not persisted to uploads. Provider processing is subject to the configured OpenAI account's terms and usage charges. The server fixes the model to `gpt-4o-transcribe`, keeps the key private, bounds audio to 10 MiB, allows two concurrent requests and 30 requests/account/day, and rejects cross-origin writes. An unavailable key or provider leaves ordinary text editing intact. Tests mock transcription; they do not spend paid API credits.

## Deployment configuration

Existing installation/release commands continue to apply migrations and build images. Optional values in the private `.env.deploy` file:

```dotenv
TMDB_API_TOKEN=
OPENAI_API_KEY=
```

Recreate the API container after changing environment values. Neither key is a `NEXT_PUBLIC_*` setting or stored in a website document. Release staging copies optional provider credentials to its mode-0600 preview environment, so explicit preview lookups/dictation use the same provider account and can incur provider usage. Production push/integration credentials remain isolated as before. Previews do not run a crawler or automatically transcribe anything.

Migrations `0015`–`0017` add catalogue caches/tickets, private rooms/messages and transcription rate records. Review them in the existing release panel before publication. No production release is published by pushing this branch.

## Content and personal application update

[Content workbench](CONTENT-WORKBENCH.md) describes task-based authoring, separate editorial drafts, scheduling/history, relationships, discovery, media reuse, private reminders/push, room design/walking, opt-in profiles/follows/matching, additive content transfer and self-hosted builder modules. It distinguishes those contracts from remaining provider, commercial and public-community systems.
