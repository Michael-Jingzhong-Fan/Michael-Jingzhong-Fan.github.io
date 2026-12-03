# Spatial website organisation and application components

The website's page pool now has two editing views: **Hierarchy** and **Memory palace**. They use the same document, saved revision and published snapshot. The palace is an additional interface to the existing website rather than a second copy of its pages.

## Try it

1. Build the latest private code preview and select it in Developer releases. Open **Studio → Website builder → Pages** and choose **Memory palace**.
2. Choose **Place unarranged pages** to create the first saved arrangement. Existing placements are preserved. Open **Design my palace** to move page objects, name rooms and connect doorways. Pointer placement, touch selection and numeric controls reuse the ordinary palace editor.
3. Select an object or use **Selected page**. Change its parent or add a link to another page. Parent changes use the same subtree/path rewriting as the hierarchy view. Added links are actual configurable button components with stable page destinations, visible to visitors too.
4. Save the website draft. Switch back to Hierarchy at any time. Spatial movement never changes a page's identity, URL, contents or shared-format parent.
5. Open the saved preview. **Explore this website as a memory palace** offers the same arrangement, page excerpts/thumbnails and links to pages. The 3D scene loads only after entering; ordinary page buttons remain available without WebGL. Room walking, doorways, photo planes and bounded object pagination reuse the existing scene.
6. Publishing the website includes the saved page arrangement. The separate source-connected keepsake palace still works for memory records; it was not replaced.

The snapshot stores `pagePalace: {layout, pages}`. `layout` reuses the ordinary typed palace contract; `pages` maps spatial UUIDs to stable page IDs. Validators reject missing/duplicate page destinations, unbound placements and invalid room geometry. Deleting a page removes its spatial mapping and placement. Renaming a page changes its displayed address without disturbing its location. Whole-document copies retain scoped mappings; merges namespace imported pages, spatial objects and rooms while preserving the destination's existing placement. Combined room/door limits are checked before accepting a merge.

Palace objects and ordinary page embeds use the same `pagePreview`/`presentationBlocks` decision, including automatic, summary, representative component, whole page and link-only. The same presentation editor, including the representative-component picker, appears in the palace's selected-page controls and ordinary page settings. Lightweight spatial cards use its text/image representation. **Open embedded preview** loads the real existing page-embed renderer on demand; selecting a new page replaces that single preview. A link-only choice suppresses embedded content. Previews use the description, selected component, static text and uploaded image references. They do not render every full webpage continuously inside WebGL. Imported source content remains subject to normal source/media publication permissions.

Draft embedded previews require the normal Studio session and show the last saved definition. Save pending website changes before opening one. Published presentations read only the published snapshot. Only these same-origin presentation routes allow framing; ordinary pages and sign-in forms retain frame denial. An embedded component can have real interactions and unsaved work: closing it, selecting another page or leaving the workshop checks its pending edits and waits for active saves. Embedded pages do not duplicate the surrounding dictation buttons or expose global release-switching controls.

## UX review and changes

| Earlier finding                              | Change and remaining boundary                                                                                                                                                                                               |
| -------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Reuse concepts compete                       | Normal copying infers shared formats. The legacy page-template binding is now under an explicitly advanced disclosure; reusable designs remain available for authors who need them.                                         |
| Publication has different scopes             | Website review explicitly identifies design/navigation/page text/palace publication and links directly to entry drafts. It distinguishes code releases. Entries are deliberately not silently published alongside a layout. |
| Creation paths compete                       | Workspace home has a direct **New note or document** action; File remains the place for copies and reviewed merges. Starting website kits remain available.                                                                 |
| Generic source setup leaks into app creation | Direct application dock cards retain a source-preset connection. Their first configuration opens **Set up this application**, already selecting the appropriate collection format. Existing collections can be reused.      |
| Specialised editors differ                   | The underlying editors still specialise in their jobs. Selecting a palace object reveals its controls; selecting a passage reveals its comment editor. Existing modal save/close and content-only editing contracts remain. |
| Shared layout scope surprises                | A prominent canvas heading states its shared scope. A correctness fix makes base-page editing use the base's frame together with its blocks; advanced editing also preserves the page's frame.                              |

## Atomic application components and entry layouts

The dock offers Shop & enquiries, Private chat, Inbox, Film reviews, Music reviews, Recipes and Coding notebook using the existing live application modules. Shop & enquiries groups a product collection and a private enquiry desk; Coding notebook groups problems and conventions. They retain ordinary reusable-component, publication, permission and source contracts. They are not separate duplicated renderers. Configure connects or creates each collection with the appropriate preset already selected; entry layouts offer presets and optional drag ordering of meaningful parts, with move buttons retained for keyboard/touch users. Automatic page presentations prefer the entire application group, even after its title changes, and authors can explicitly select one part instead.

Shop & enquiries currently provides listings, saves/enquiries and hosted checkout capabilities. It does not introduce a native cart/order/inventory/refund service. Inbox remains the personal/integration inbox, rather than an IMAP mailbox. Calls use the existing explicit provider-based meeting component. These boundaries must remain visible; renaming a preset does not create the absent domain services.

## Inline annotations

Music lyrics and entry writing support exact-passage annotations with source, Unicode code-point start, original wording and surrounding context. The server verifies the selected location against current writing when posting, stores the selector with the comment, and clears it on removal. Comments without selectors remain valid.

After writing changes, readers resolve the exact passage using its surrounding context. A unique surviving passage can move after insertion; repeated ambiguous or removed passages remain explicitly unlinked while preserving the original quote. Inline highlights link to their comments. Keyboard users can select text and choose **Annotate selected lyrics/passage**. Anonymous/non-participating readers can read highlights without entering an unsaved composer.

This is context-based anchoring, not an immutable text-version system: if wording changes or a location becomes ambiguous, the UI says so rather than moving the annotation silently. It does not synchronise annotations with the Genius service.

## Original specialised requirements and external systems

- Full uploaded audio and available SoundCloud tracks support playback/timestamp comments. Apple catalogue results provide excerpts; the application does not gain full-track distribution rights from a metadata lookup. Provider restrictions still apply.
- Film/music/image/problem discovery remains explicit, reviewed and cached. TMDB and OpenAI features require configuration. Private provider-account synchronisation is not the same feature as title lookup.
- The requested LeetCode notebook already supports public statements, Python/C++ starter code, individual notes and conventions. A judge/terminal was not part of that original notebook requirement and is not introduced here.
- Per-site public community roles and arbitrary palace architecture remain outside this pass, as requested.

Native shopping/order systems, authenticated mailbox sync and other commercial-service equivalents remain genuine additional work. This implementation must not be presented as completing every feature of the reference applications.
