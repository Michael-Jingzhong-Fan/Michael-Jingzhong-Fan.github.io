# Editor properties and the document palace

Updated 7 December 2026. This is a source and local browser review; it does not establish which release the VPS serves.

## Finding and editing work

**Documents** (`/studio`) is the file library. **Editor** is the workspace opened for one document. “Studio” remains in existing URLs and internal identifiers for compatibility; it is no longer a separate user-facing destination alongside a competing “website builder”. Workspace tools contain entries, examples, accounts and editor customization.

The editor occupies the viewport. Its document identity, File menu, save state, undo/redo, Save, saved preview and stage navigation remain above the scrolling canvas. Commands share one compact desktop row; page/device controls share another. Preview, Page properties and Properties use labelled icons. Instructions, keyboard help and less frequent actions live in the ellipsis menu. The component library and properties scroll independently. On a phone, the properties sheet stays inside the work area so it cannot cover the toolbar or the buttons for adding components.

Click writing to edit it on the page, without opening the properties dock. Selecting a picture, menu or other non-text component opens its properties. The explicit **Properties** button and right-click configuration remain available for every component in either editing stage:

- **Content & behavior**: writing, images, destinations, menu links and the component’s existing functional configuration.
- **Layout & style**: presentation, appearance, responsive visibility, spacing and applicable container controls.

The stage chooses a sensible initial tab, rather than prohibiting access to another category. Content mode still locks structural insertion, dragging, duplication and deletion. An editor-library compatibility adapter separates that drag lock from selection accessibility: an editable menu or picture is selectable and is not announced as disabled merely because it cannot move.

**Documents → Start with a template** offers filled examples alongside Blank note. One click creates an independent private document, sources and sample entries, then opens Content editing. **All templates → Filled templates** and **Examples → Use this template** use the same creation path. A mixed-blog copy retains the pages its embeds and links need. Previewing or creating the separate example playground is optional. The new copy has fresh page/source/entry identities; it does not modify that playground or an earlier copy.

**Page properties** is always available and exposes the page name, description, menu, footer and arrangement. Its metadata participates in canvas undo and the normal revision-checked save. Names are distinct from on-page headings. **Website colors & fonts…** in File or Page properties opens the existing appearance workspace after retaining current canvas edits in the local document draft. File operations reuse the same copy/merge/export/review flows as the page organiser.

Menu properties display effective inherited links immediately. Changing a link creates a local menu override; **Use the shared website menu** reconnects it. The shared page picker offers named pages and a custom-address option. Existing stable page-reference rewriting remains the persistence mechanism.

## Browsing documents as places

Select **Palace** beside the library’s list/grid controls. Documents become doors in generated rooms. Enter a document, then enter its pages; a page offers doors for its children and outgoing page links. Breadcrumbs, Open editor/Edit this page and the saved preview stay accessible. Browser Back, reload and returning from the editor preserve the website, page, hall and room. Searching returns to matching document doors.

The default is a lightweight floor plan with ordinary keyboard-accessible buttons. **Explore in 3D** loads the existing Three.js renderer on demand and displays the same destinations as doors. It adds no WebGL cost to list/grid browsing or the initial map. Page excerpts and images use the same presentation resolver as page embeds; they do not load every page or execute embedded applications while browsing.

Implementation boundaries:

- Migration `0033_library_palace.sql` assigns an immutable, non-reused document address. Sorting, filtering, folders, renaming and deleting neighbours do not move a remaining document’s door. Metadata does not revise or publish websites.
- Document browsing uses eight doors per room and twelve rooms per hall. Only the selected hall and room are rendered.
- Inside a document, **one page is one room**. Doors lead to its parent, children and outgoing page links. Larger rooms paginate their doors in groups of eight without dropping destinations. Entering a door changes the current room while retaining map/3D mode.
- The organiser's **Hierarchy**, **Memory palace** and **Connection graph** use the same nearest-parent rule and real typed, page-menu and Markdown links. Markdown code examples, images and unused reference definitions are not navigation links. Shared global menus are not repeated as all-to-all graph edges.
- Graph nodes follow hierarchy levels. Drag a node onto its new parent, or use **Parent page** in either spatial view. This moves its subtree and rewrites page links through the existing document operations. Adding/removing a page link edits the actual page; removing a shared-design link requires editing that shared design. Save and publication retain their usual review boundaries.
- Automatic rooms and graph positions regenerate deterministically from the document, with no second saved navigation graph. **Custom gallery arrangement** preserves the older decorative geometry editor separately; decorative placements do not override navigation.
- Cross-website page embeds offer a connection to the corresponding document when that document is available in the current library view. Content is fetched only for the selected document through existing authenticated endpoints. No public onboarding or permissions are broadened.
- The 3D view is the existing room/navigation renderer with door objects, not a new architectural modeller or multiplayer system.

## Verification

The new unit and browser scenarios live in `tests/spatial-workspace.test.ts` and `tests/spatial-workspace.spec.ts`. They cover stable addresses, bounded halls, hierarchy and embed excerpts, navigation URLs, direct content/style/menu/page-property editing, toolbar visibility, nested navigation, room history, mobile touch targets, 3D destinations, authenticated API access and unchanged publication state. Final observed counts and regression results are recorded in [VALIDATION.md](VALIDATION.md).
