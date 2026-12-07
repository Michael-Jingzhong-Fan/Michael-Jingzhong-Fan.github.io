# Spatial website organisation and application components

The website's page pool has three editing views: **Hierarchy**, **Memory palace** and **Connection graph**. They use the same document, saved revision and published snapshot. The graph and palace are generated presentations of the website's actual navigation, not separately stored relationships.

## Try it

1. Build the latest private code preview and select it in Developer releases. Open a document from **Documents**, choose **Pages**, then **Memory palace** or **Connection graph**.
2. Rooms generate immediately: one page per room, with doors to its parent, children and authored outgoing links. Levels reflect hierarchy. **3D room** is the default, with walls, floor, ceiling and working framed doors. Click a door or walk toward it to enter; **Orbit view** provides an overview. **Floor plan** retains the same accessible destinations, and the browser remembers that view choice. At most eight page doors render at once; **More doors** reaches the rest. WebGL failure automatically returns to the floor plan.
3. Select a door/node or use **Selected page**. Change **Parent page** to move the page and its children. In the graph, dragging a page onto another performs the same operation. Page addresses and internal links update together. Root cannot become a child; cycles and invalid paths are rejected without changing the document.
4. **Additional page links** adds actual button components with stable page destinations, visible on the website too. Removing an owned link preserves linked text/images; shared-template links must be changed at their source. Solid graph arrows show hierarchy, dashed arrows show these explicit links. Global website menus remain available without duplicating every graph edge.
5. Switch between views at any time. They derive from the same document and share the selected page with the outline, editor URL and stage controls. Opening Layout or Content therefore edits the room you selected. On small screens, **Page details** opens the bounded relationship/properties sheet. **Edit this page** opens Content directly. Save the draft before previewing its persisted result.
6. Open the saved preview. Every multi-page website offers **Explore this website as a memory palace**, starting in the current page's room. Published views use only the published snapshot. The source-connected keepsake palace remains a separate record-based gallery.

The canonical model is the existing page paths and authored links, interpreted by `lib/page-graph.ts`. The outline, deterministic graph positions, automatic rooms, document-library page browsing and published palace navigator share that model. Viewing a room does not write a draft or publish anything. Markdown links use the renderer's Markdown parser, preserving original writing/titles when page paths change and excluding code examples from navigation.

**Custom gallery arrangement** retains the older manual geometry feature under an advanced disclosure. Its optional `pagePalace: {layout, pages}` metadata uses the ordinary typed palace contract. It remains copyable/mergeable with stable page mappings and validated geometry, but no longer controls automatic page navigation. Moving a decorative object does not reparent a page. Navigation changes belong to the Parent page/link controls or graph operations.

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
