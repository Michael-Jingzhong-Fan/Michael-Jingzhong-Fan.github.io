# Film, recipe, music, diary, art and mixed blog templates

Open **Site workshop → Create a separate website → Website template**. Choose a specialised blog or **Personal blog · mixed pages**, enter its ID/name and create it. The operation creates the site and its connected data sources in one transaction. Invalid source definitions roll the whole operation back; an existing website ID produces a conflict instead of replacing content.

The mixed template includes a home directory and connected Films, Recipes, Tier lists, Image boards, Music, Diary and Art pages. Each uses the existing page document, navigation, live application renderer and customisable entry styles. These are normal editable websites, rather than special routes hard-coded for a particular template.

The directory now starts with summary cards. [Page presentations](GAMES-AND-EMBEDS.md) let each page choose a representative component automatically or explicitly; the directory can display these interactive components or full pages without knowing the blog type.

A new site is a private draft. Ordinary blog sources become readable to visitors when referenced on the published site. The diary remains private. **Save entry on public sources now stages a private editorial draft**, with formatted preview, revision checks, immediate or scheduled publication, and history restore. Private application sources retain their direct-save behavior. The task-based [content workbench](CONTENT-WORKBENCH.md) always stages drafts. Page-design publication remains separate. No hosting purchase, provider key or repository edit is required for the new native components.

## Relative film ratings and tier boards

The film template uses one entry per indexed film/review. Add the writing and optional poster/year/watched-date fields, then open **Rank entries**:

1. Drag an entry into a gap in the ranked list, or select it and activate a gap with touch/keyboard.
2. The placement pane opens. Drag the entry card between its two neighbours to express how close it is to each. Keyboard arrows also move the card; Shift + arrow uses larger steps.
3. Save position and ratings. The order and spacing persist, and every relative rating is recalculated from the index.

The same component is used by new music-review sections and relative tier lists. See [Authoring UX](AUTHORING-UX.md) for section-specific catalogue setup, focused edit dialogs, mobile controls and the mixed blog example.

The model uses exact PostgreSQL `NUMERIC` positions. Between neighbours the inserted position is their weighted interpolation; an end position extends the index by one position unit. Displayed ratings are normalised across the source: the best entry is 5, the lowest is 0, and a lone ranked entry is 2.5. Ratings display to three decimal places. Equal rounded ratings retain the precise stored order. These are relative scores, not independently assigned stars; changing an extreme can change other films' ratings too. New unranked entries have no computed rating until placed. Separate rewatch entries are separate index items; update the existing entry when you want one index position per film.

Only workspace owners/editors can change the shared index. Source visibility controls who can read it. Placement uses an index revision and validates actual adjacent neighbours, so stale or cross-source placements cannot silently reorder the wrong records. Entries can be moved again. Existing manually entered rating fields are retained when the ranking feature is toggled.

**Tier board · relative ratings** uses the same index and defaults to automatic tiers. Scores divide the choice field's ordered labels into equal bands from best to worst; for S/A/B/C/D, S covers 4–5, A covers 3–under 4, down to D below 1. Unranked entries appear in Unassigned. The board follows recalculated ratings; use the index's placement/spacing controls to change those positions. Automatic grouping does not rewrite manually stored tier choices.

For an existing source, enable **Community features → Relative ranking and computed ratings**. On the canvas, **Customize entries → Board: assign tiers from relative ratings** controls automatic grouping. Data & apps has the corresponding board checkbox. Disable it to retain normal card dragging and manual tier choices. Ranking requires a shared source; personal sources keep their independent privacy rules. Collection views remain paginated, while computed ratings use the entire source index.

## Recipe blog

Recipes contain typed ingredient rows, ordered method steps and optional base servings, prep/cook minutes, course and photograph fields. Ingredients accept decimal quantities (such as 0.5), units and names; leave quantity blank for an unmeasured ingredient. Steps can contain a photo and a countdown duration. Move rows up/down to revise their order.

Readers can:

- Scale portions without changing the saved base recipe. Quantities scale; units remain as written.
- Check off ingredients locally and copy a shopping list when the browser permits clipboard access.
- Jump to the method or enter a step-by-step cooking view.
- Start/restart/stop explicit step timers. Timers continue while switching method steps in that view, and use elapsed wall-clock time when the browser resumes.
- Print a compact recipe view containing the complete method, including steps hidden by cooking mode.

Cooking/checklist state is local to the mounted component. Timers stop when leaving it; they do not request notification permission or schedule background push delivery. Nutrition, allergens, unit conversion and food-safety advice are not inferred from ingredient names.

## Music reviews and lyric annotations

Attach an uploaded MP3/Ogg/WAV/M4A through the existing seekable upload service. In **Details & activity**, play the track, use **Use current playback time** or enter seconds, and post a comment. Timestamp buttons seek the native player; playback is constrained by the uploaded track's actual duration. Comment timestamps are stored in milliseconds and bounded to 24 hours.

Optional lyrics are entered by the author. Quoted-passage comments can reference those lyrics as well as the review writing. Timestamp and quote can be attached to the same comment, with the existing reply/vote/moderation rules. Lyrics can remain absent for instrumental music.

The optional Genius field opens a canonical `https://genius.com/...` page on an explicit click. This is native Genius-style quoted annotation plus a provider link, **not authenticated Genius account import or synchronisation**. Lyrics/annotations are not scraped automatically. External embedded players still have their existing explicit-load behaviour; the new timestamp seek controls target uploaded native audio.

## Diary

The diary starts with date, mood and optional photos. Its source uses personal scope and workspace-only reads: authors see their own entries, while workspace owners administer all entries. Publishing the mixed blog does not make diary entries anonymously readable. Use the existing feed/calendar presentations and date sorting as appropriate. Sharing a diary deliberately requires reviewing its source scope/read policy as an owner.

## Art blog and drawing stages

Add one final image, or an ordered sequence of images and captions. A single image works as an ordinary artwork entry. With multiple stages, the final stage is shown first; **Explore the drawing process** opens a stage slider and previous/next controls. The form provides ordered stage editing, replacement uploads and captions. Only the selected stage image is rendered at a time, with no automatic slideshow.

The same gallery field renders ordinary diary photos with photo-browsing labels. All attached images/stages share their entry's visibility. Switching the displayed stage does not change access permissions.

## Contracts and limits

`lib/blog-kits.ts` assembles existing page blocks and resource presets. `POST /api/admin/site-kits` provisions those definitions atomically through the same creation helper as ordinary websites. Existing reusable component/template packs can carry the page and entry designs; data connections retain their existing portability rules.

Three reusable typed field structures support the content: ingredients (up to 100 rows), steps (up to 100 with optional uploaded image/timer), and gallery images (up to 50 with captions). A record can reference at most 100 total assets. Both Rust and TypeScript validate their bounded shapes and reject unknown nested properties. JSON-encoded cells can carry these structures through reviewed CSV imports; uploads themselves use the normal scoped media endpoints.

Structured image references use the existing upload ownership, site scope and published-resource checks. Step/stage URLs become anonymously readable only through an appropriate published public source, and unpublishing removes that access unless another legitimate public reference shares the image. Arbitrary prose containing a media UUID does not grant access.

Migration `0011_blog_components.sql` adds the rank revision, exact-position index/score view and timestamped comments. Migration `0012_rank_display_order.sql` preserves precise ordering when displayed scores tie. Database/upload backups and isolated code-preview databases remain the persistence/recovery boundary. Native print output and physical-device audio/clipboard behaviour still depend on the browser/device.
