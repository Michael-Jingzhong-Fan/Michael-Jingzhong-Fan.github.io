# Building with scopes and boxes

The canvas toolbar shows **Page → Section → …**. The last selected item is the place you are working inside. Choose **Page** to return to the outside of all page components, or choose a parent in this trail to move up a level. This works with the properties dock closed.

## Insert and move

Select a section before adding things inside it. Its immediate children provide the visible drop anchors. Deeply nested writing does not become an insertion target just because the pointer happens to pass over it. To insert beside a whole section, select its parent or drag clearly outside the selected section. With Page selected, drops operate on the outermost page components.

The same scoped target resolver supplies the highlight and drop destination for objects, file uploads and direct moves. Edge drops create or reuse responsive horizontal/vertical sections. Dragging outside the chosen scope walks outward to the containing section or page. The target under the pointer supplies the insertion marker; the previous selection never traps a clearly outside drop. A centre drop into another section can enter that section, while edge drops insert alongside it. Moving within the selected group preserves the scope until the drop completes. A movement threshold distinguishes a click from a drag, so a click still enters text at its caret. Escape cancels a direct move. On touch screens, hold briefly before moving; a quick swipe remains available for scrolling. Existing selected-object grips remain available. Cut/copy and paste can also transfer content into another selected scope.

Navigation remains a page-frame tool. Sidebar and toolbar catalogue navigation use the same native drag payload and edge resolver as other palette objects. Its edge rails appear during its drag and keep navigation out of ordinary content sections. Palette items remain available during autosave, with insertions queued through the shared document operation.

## A box becomes its content

The compact **◇ Add a box** tool stays on the fixed toolbar in Layout and Content. Drag it onto the page or click it to insert into the current scope. Its native text input focuses immediately, so you can start typing without another click. The adjacent **+ Add objects** catalogue contains specialised components, presets and your saved designs in both stages.

A newly inserted object has a quiet provisional highlight. Dropping inside it nests the next object; dropping outside retains the previous insertion context or follows the pointer outward. Typing, media placement or an explicit selection resolves this provisional state without adding another user-visible mode.

After adding a box:

- Type to make it ordinary editable text, retaining the clicked box's identity.
- Drop an image, video or audio file, or choose **Add media** in the box, to make it that media type. Uploading still uses private document-scoped storage.
- Drop another box to make a section containing that box.
- Drag a page from **Link a page** to display that page's existing default embed presentation and link to it.

Typing or adding media in Layout automatically switches to Content. Desktop properties show the inferred controls; on small screens this automatic switch keeps the canvas visible. Explicit selection can open properties as usual.

Once content has established a type, adding something different composes a section around the existing content. Adding writing to an image preserves the image and creates a text child beside it in the section tree. Adding a box to writing preserves the writing and nests the new box. Existing component links and explicit box dimensions remain attached to their content or enclosing box as appropriate. Functional presets are nested intact rather than having their identities rewritten. Compatible media replacement remains an explicit supported operation.

Dragging a page onto an eligible text/image object's centre makes that object a link. It preserves the text or picture. Page-edge drops insert an embed instead. The usual Link and properties controls remain available afterward.

Text conversion waits safely for an in-flight automatic save. The native writing input belongs to the canvas frame rather than the component whose kind or parent changes. It therefore stays mounted through inference, mode changes and composition, preserving keystrokes and native text undo. Continued input updates the same pending text item; clearing uncommitted writing cancels it, while clearing existing writing saves the empty text.

Paste, component presets and file placement use the same tree operations. The box is an authoring convenience using the existing section, text, media, embed and link contracts, not a second rendering framework. The only additional saved property marks an unresolved empty box; resolved content uses the ordinary document kinds.

## Canvas and docks

Desktop canvas margins reserve room for both side docks. Their top edge follows the actual toolbar height, including wrapped controls. The docks animate over those margins, with departing controls inert; toggling them does not resize the document. Narrow screens retain overlay panels. Both insertion tools live in the toolbar, clear of the properties dock. Their catalogue popup fits the actual canvas viewport horizontally. On phones the tools remain available; opening the catalogue closes overlapping properties. Reduced-motion preferences suppress dock and landing animations.

Canvas Undo/Redo uses the same bounded document-history mechanism as the other editors, with independent snapshots protected from the visual adapter’s mutations. Repeated document values do not add steps. Ordinary text editing keeps browser undo, and writing groups follow focus into same-origin editor frames. Saved documents, sharing and automatic version grouping continue to use the existing persistent database. This update needs an ordinary development-preview build, with no additional release-worker upgrade or data migration.
