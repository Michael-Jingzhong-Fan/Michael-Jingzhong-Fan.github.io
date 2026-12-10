# Editor properties and the document palace

Updated 7 December 2026. This is a source and local browser review; it does not establish which release the VPS serves.

## Finding and editing work

**Documents** (`/studio`) is the file library. **Editor** is the workspace opened for one document. “Studio” remains in existing URLs and internal identifiers for compatibility; it is no longer a separate user-facing destination alongside a competing “website builder”. Workspace tools contain entries, examples, accounts and editor customization.

The editor occupies the viewport. **Pages → Layout → Content → Review & publish** always occupies the first row, using the same control and position in the organiser, canvas and review. Document identity, File, save state, undo/redo, Save and saved preview share a compact command row; page/device controls share another. Preview, Page properties and Properties use labelled icons. Instructions, keyboard help and less frequent actions live in the ellipsis menu. The component library and properties scroll independently. On a phone, the properties sheet stays inside the work area so it cannot cover the toolbar or the buttons for adding components.

On desktop, the Properties dock remains visible, showing guidance until a component is selected. Selection populates it without resizing the canvas. Click a group to select it, then click inside again to select its child; atomic functional components retain their own configuration. Clicking writing starts native text editing once its containing group has been entered. Further clicks position the caret without replacing the textarea or losing native undo. The explicit **Properties** button and right-click configuration remain available for every component in either editing stage:

- **Content & behavior**: writing, images, destinations, menu links and the component’s existing functional configuration.
- **Layout & style**: presentation, appearance, responsive visibility, spacing and applicable container controls.

The stage chooses a sensible initial tab, rather than prohibiting access to another category. Content mode protects page frames by default, but permits adding, dragging, copying and deleting the content inside them. Frame badges and selection-path controls explicitly select page-level layout when required. Double-clicking visible text starts editing without drilling through every group. An editor-library compatibility adapter separates that drag lock from selection accessibility: an editable menu or picture is selectable and is not announced as disabled merely because it cannot move.

Below 1000px the same Properties editor becomes an explicit overlay rather than narrowing the page. Changing screen size preserves a selected property editor and active uploads. **Return to canvas** restores keyboard focus; on desktop the dock stays in place. Layout mode's display choices are **Structure** and **Page content**, distinct from the Content workflow stage. The six starting layouts describe different frames and region arrangements; their thumbnails are generated from those actual regions. Content-specific starting websites remain in the template gallery, rather than appearing as duplicate page layouts.

**Documents → Start with a template** offers filled examples alongside Blank note. One click creates an independent private document, sources and sample entries, then opens Content editing. **All templates → Filled templates** and **Examples → Use this template** use the same creation path. A mixed-blog copy retains the pages its embeds and links need. Previewing or creating the separate example playground is optional. The new copy has fresh page/source/entry identities; it does not modify that playground or an earlier copy.

**Page properties** is always available and exposes the page name, description, menu, footer and arrangement. Its metadata participates in canvas undo and the normal revision-checked save. Names are distinct from on-page headings. **Website colors & fonts…** in File or Page properties opens the existing appearance workspace after retaining current canvas edits in the local document draft. File operations reuse the same copy/merge/export/review flows as the page organiser.

Menu properties display effective inherited links immediately. Changing a link creates a local menu override; **Use the shared website menu** reconnects it. The shared page picker offers named pages and a custom-address option. Existing stable page-reference rewriting remains the persistence mechanism.

## Browsing documents as places

Select **Palace** beside the library’s list/grid controls. Documents become doors in generated rooms. Enter a document, then enter its pages; a page offers doors for its children and outgoing page links. Breadcrumbs, Open editor/Edit this page and the saved preview stay accessible. Browser Back, reload and returning from the editor preserve the website, page, hall and room. Searching returns to matching document doors.

Palace browsing opens in **3D room** by default, with a floor, ceiling, walls, framed door openings and hinged doors. Walking toward a door or clicking its label enters the corresponding page or document. Drag to look; WASD/arrow keys or touch controls move and turn. **Orbit view** reveals the room from above, hiding near walls so they do not obstruct the contents. Document halls initially face a destination. Page rooms instead traverse real corridors/stairs and retain their physical arrival direction, with the return door behind the camera. Rendering pauses when idle and uses a bounded pixel ratio. List/grid browsing does not mount WebGL.

**Floor plan** shows the same destinations using ordinary keyboard-accessible controls. The chosen view follows the browser between document halls and page rooms. WebGL initialization or context failure falls back to that plan without changing saved content or permanently recording an unsupported preference. **Door list** also provides accessible destination buttons. The library's palace mode compacts file filters and headings; on mobile, **List** returns to the full file-navigation interface. Page excerpts sit below the room and use the same presentation resolver as page embeds; browsing does not execute every embedded application.

Implementation boundaries:

- Migration `0033_library_palace.sql` assigns an immutable, non-reused document address. Sorting, filtering, folders, renaming and deleting neighbours do not move a remaining document’s door. Metadata does not revise or publish websites.
- Document browsing uses eight doors per room and twelve rooms per hall. Only the selected hall and room are rendered.
- Inside a document, **one page is one room**. Doors lead to its parent, children and authored page links, with reciprocal physical passages. Page rooms use twelve persistent doorway positions; additional neighbours share a passage chooser without dropping destinations. Entering a door changes the current room while retaining map/3D mode.
- The organiser's **Hierarchy**, **Memory palace** and **Connection graph** use the same nearest-parent rule and real typed, page-menu and Markdown links. Markdown code examples, images and unused reference definitions are not navigation links. Shared global menus are not repeated as all-to-all graph edges.
- Graph nodes follow hierarchy levels. Drag a node onto its new parent, or use **Parent page** in either spatial view. This moves its subtree and rewrites page links through the existing document operations. Adding/removing a page link edits the actual page; removing a shared-design link requires editing that shared design. Save and publication retain their usual review boundaries.
- Automatic rooms and graph positions regenerate deterministically from the document, with no second saved navigation graph. Page room/door anchors preserve surviving placements; the floor plan uses the same world coordinates and floors as the 3D building. **Custom gallery arrangement** preserves the older decorative geometry editor separately; decorative placements do not override navigation.
- Cross-website page embeds offer a connection to the corresponding document when that document is available in the current library view. Content is fetched only for the selected document through existing authenticated endpoints. No public onboarding or permissions are broadened.
- The same room shell, doorway geometry and image renderer serve document halls, page rooms and the keepsake gallery. Generated navigation continues to derive from canonical page relationships; the renderer does not maintain a competing hierarchy. Architectural modelling and multiplayer remain outside this feature.

## Verification

The new unit and browser scenarios live in `tests/spatial-workspace.test.ts` and `tests/spatial-workspace.spec.ts`. They cover stable addresses, bounded halls, hierarchy and embed excerpts, navigation URLs, direct content/style/menu/page-property editing, toolbar visibility, nested navigation, room history, mobile touch targets, 3D destinations, authenticated API access and unchanged publication state. Final observed counts and regression results are recorded in [VALIDATION.md](VALIDATION.md).
