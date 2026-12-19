# Building with scopes and boxes

The Properties panel shows **Page → Section → …**. The last selected item is the place you are working inside. Choose **Page** to return to the outside of all page components, or choose a parent in this trail to move up a level. Both docks remain available; the current task and your pointer or keyboard focus determine their emphasis.

## Insert and move

The entered scope exposes its immediate children as drop anchors. Dropping into the centre of a child can add inside it without another selection click; its edges insert alongside it. Enter that child first to reach its deeper descendants. Deeply nested writing does not bypass this hierarchy just because the pointer passes over it. To insert beside a whole section, select its parent or drag clearly outside the selected section. With Page selected, drops operate on the outermost page components.

The same scoped target resolver supplies the highlight and drop destination for objects, file uploads and direct moves. Edge drops create or reuse responsive horizontal/vertical sections. Dragging outside the chosen scope walks outward to the containing section or page. The target under the pointer supplies the insertion marker; the previous selection never traps a clearly outside drop. A centre drop into another section can enter that section, while edge drops insert alongside it. Moving within the selected group preserves the scope until the drop completes. A movement threshold distinguishes a click from a drag, so a click still enters text at its caret. Escape cancels a direct move. On touch screens, hold briefly before moving; a quick swipe remains available for scrolling. The selected object’s outline is also a drag surface. Cut/copy and paste can also transfer content into another selected scope.

Navigation is an ordinary section of linked objects. Inferred link groups remain in the content flow until explicitly docked. Sidebar and toolbar presets use the same native drag payload and edge resolver; docking rails appear only during a qualifying edge gesture. Palette items remain available during autosave, with insertions queued through the shared document operation.

## A box becomes its content

The compact **◇ Add a box** tool stays on the fixed toolbar in Layout and Content. Drag it onto the page or click it to insert into the current scope. Its native text input focuses immediately, so you can start typing without another click. The adjacent **+ Add objects** catalogue contains specialised components, presets and your saved designs in both stages.

A newly inserted object has a quiet provisional highlight. Dropping inside it nests the next object; dropping outside retains the previous insertion context or follows the pointer outward. Typing, media placement or an explicit selection resolves this provisional state without adding another user-visible mode.

After adding a box:

- Type to add ordinary editable text inside the same frame, retaining both identities. Backspace or Delete removes an empty Box even while its writing input has focus. Filled writing retains ordinary character deletion.
- Drop an image, video or audio file, or choose **Add media** in the box, to make it that media type. Uploading still uses private document-scoped storage.
- Drop another box to make a section containing that box.
- Drag a page from **Link a page** to display that page's existing default embed presentation and link to it.

Typing or adding media in Layout automatically switches to Content. Desktop properties show the inferred controls; on small screens this automatic switch keeps the canvas visible. Explicit selection can open properties as usual.

Once content has established a type, adding something different composes a section around the existing content. Image-only and other media-only boxes reserve no caption field or placeholder. Typing on selected media creates its writing only then. Adding writing to an image preserves the image and creates a text child beside it in the section tree. Adding a box to writing preserves the writing and creates a text-flow section around both objects. The enclosing scope is sufficient to drop into that text. Left/right wrapping and an object-above-text layout appear as contextual toolbar icons and in **Text wrapping** in properties. Nested objects stay independently editable, movable and resizable; resolving an inset Box preserves its wrapping style. Positions scale with their containing text frame on narrow screens. Existing component links and explicit box dimensions remain attached to their content or enclosing box as appropriate. Functional presets are nested intact rather than having their identities rewritten. Compatible media replacement remains an explicit supported operation.

Dragging a page onto an eligible text/image object's centre makes that object a link. It preserves the text or picture. Page-edge drops insert an embed instead. The usual Link and properties controls remain available afterward.

Text conversion waits safely for an in-flight automatic save. The native writing input belongs to the canvas frame rather than the component whose kind or parent changes. It therefore stays mounted through inference, mode changes and composition, preserving keystrokes and native text undo. Continued input updates the same pending text item; clearing uncommitted writing cancels it, while clearing existing writing saves the empty text.

Paste, component presets and file placement use the same tree operations. The box is an authoring convenience using the existing section, text, media, embed and link contracts, not a second rendering framework. Resolved content uses ordinary document kinds inside its frame. Optional settings record inferred-frame ownership, plain-text presentation, tight wrapping position and independent pixel dimensions.

## Image tools

Selecting a resolved image exposes **Crop or rotate image** on the toolbar and in the image properties. The shared crop editor supports drag positioning, zoom, poster/square/landscape/original proportions and 90-degree rotation in either direction. Resize handles and the normal object drag behavior remain available on the canvas. Applying the edit uploads a new image through the normal private media pipeline and keeps the component identity, links and other content. Normal Undo/history can restore its previous image. Crop export preserves transparency and is bounded to 1200 pixels per side.

## Canvas and docks

Desktop canvas space reserves room for both persistent side docks. The less relevant dock dims; hovering or focusing it restores its emphasis without resizing the document. Narrow screens place the two docks below the canvas. Both insertion tools live in the toolbar, clear of Properties. Their catalogue popup fits the actual canvas viewport and animates inward. Reduced-motion preferences suppress arrival, emphasis and landing animations.

Canvas Undo/Redo uses the same bounded document-history mechanism as the other editors, with independent snapshots protected from the visual adapter’s mutations. Repeated document values do not add steps. Ordinary text editing keeps browser undo, and writing groups follow focus into same-origin editor frames. Saved documents, sharing and automatic version grouping continue to use the existing persistent database. This update needs an ordinary development-preview build, with no additional release-worker upgrade or data migration.

## Page-linked groups and persistent tools

New page-link presets are ordinary sections containing ordinary linked text or page-view objects. Opening an old navigation block lowers it to this same structure while retaining its identity and frame position. A section with multiple distinct internal page targets can offer **Refresh page links** without changing its appearance. Refresh is an explicit authoring command: it reconciles the chosen page source, retains matching object identities and custom images/styles, and can be undone. Embedded tile sections use the same source/reconciliation rules; both link and preview sections support explicit frame-edge placement; inference alone never docks a section. Refresh controls are absent from the saved page renderer.

The command strip contains the stage switcher, page picker, insertion tools and contextual formatting. Insertion-scope breadcrumbs live with the selected object's properties. The selection border remains draggable, without an additional type label or six-dot grip. Both side panels remain mounted; the current editing task sets their initial emphasis, and pointer/focus interaction changes emphasis without resizing the canvas. On narrow screens both panels occupy a separate row below the canvas. Empty pages use the whole visible page as the root insertion surface.

## Composed headers and independent frame/content editing

The old built-in header lowers into an ordinary section containing an optional linked logo image, linked brand text, a page-link section and the existing search action. Brand, logo and each entry use the same selection, writing, media and properties mechanisms as other content. This conversion uses deterministic per-page identities in both viewing and editing. Refreshing an unchanged converted header still saves the conversion; simply viewing an old document does not rewrite its stored definition. Header controls no longer duplicate the old opaque menu editor.

Dragging a page onto a header adds it to the contained page-link section. Its entries remain independently editable and deletable. Refresh explicitly reconciles against the current page source, preserving matching identities/styles. Deleting a page removes its managed entry before clearing obsolete references, and refresh repairs old disabled entries left by earlier versions. Header objects are excluded from automatic representative-page embeds.

An inferred media or text box now retains its outer frame and a distinct ordinary content child. Click through that hierarchy; Shift-click selects multiple objects. Resize the frame alone to change surrounding space while retaining unselected content dimensions; its minimum bounds protect that content. Resize only a child to change that child. Select frame and content together to scale them together. Pointer and keyboard resize handles use the same sizing rules. Copy/cut/delete normalize a selection to its outermost selected roots, so selecting a frame and its child never copies or removes the child twice. Narrow frame padding and an inset three-pixel selection border keep ancestor margins selectable.

## Tight wrapping and stable in-place writing

A text frame accepts inset boxes from the enclosing scope. Tight wrapping is the default; the contextual wrapping icons and Properties also offer left, right and above-text choices. Drag a selected inset border to position it freely, with slight edge snapping, or resize its handles. Browser shape exclusions recalculate during the gesture and the committed position uses the same renderer in a saved document. This wraps around the rectangular frame bounds using the larger remaining text region; it does not trace transparent image silhouettes or promise all Microsoft Word wrapping modes.

The frame owns absolute inset placement and a separate, non-interactive exclusion shape. Object sizing owns explicit widths, avoiding competing percentage-width writers and a repeated shrink/measure loop. No permanent caption field is reserved for media. Adding text to the selected image inside its inferred frame adds a sibling text object without another unnecessary wrapper.

Existing text is edited in its rendered DOM with native contenteditable caret, selection and undo, rather than replacing the text with a differently sized textarea. Native DOM is remounted at the end of editing so browser-created nodes cannot be duplicated by React. Immediate box writing remains in a frame-owned editor through inference and autosave; its hidden rendered text supplies the same bounds instead of changing the layout while typing. Basic Markdown structure is retained for rich text, while new directly typed boxes use plain-text presentation. Dictation can target these in-place editors as well as ordinary inputs.

## Consistent inferred-frame interactions

A single-content inferred frame is transparent to content-specific drops: dropping a replacement picture addresses its sole image child, and dropping a page onto it links that child. Ordinary Box drops still compose inside the frame. Initial media placement in writing keeps the same pointer-derived wrapping position as object insertion. Refresh discovers links through these frames and preserves the frame, media and link identities. Removing a local page does not rewrite links to a different website.

On phones, document navigation, File and Share retain the same positions between Pages, Layout and Content. Insertion and view controls occupy a second compact row. Undo, Redo, preview and keyboard help are also available through Page actions when their direct toolbar controls are hidden.

Generated header menus default to **Collapse on phones**, a presentation option also available to ordinary page-linked sections. Their items remain editable ordinary children. Collapsing and following a link changes only presentation; Refresh and page discovery remain editor commands. Custom editor layouts that place the component library on the right keep that arrangement with both docks persistent.
