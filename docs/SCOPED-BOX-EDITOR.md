# Building with scopes and boxes

The canvas toolbar shows **Page → Section → …**. The last selected item is the place you are working inside. Choose **Page** to return to the outside of all page components, or choose a parent in this trail to move up a level. This works with the properties dock closed.

## Insert and move

Select a section before adding things inside it. Its immediate children provide the visible drop anchors. Deeply nested writing does not become an insertion target just because the pointer happens to pass over it. To insert beside a whole section, select its parent first. With Page selected, drops operate on the outermost page components.

The same scoped target resolver supplies the highlight and drop destination for objects, file uploads and direct moves. Edge drops create or reuse responsive horizontal/vertical sections. Drops outside the chosen scope have no insertion marker and do not change the document. Moving within the selected group preserves the scope until the drop completes. A movement threshold distinguishes a click from a drag, so a click still enters text at its caret. Escape cancels a direct move. On touch screens, hold briefly before moving; a quick swipe remains available for scrolling. Existing selected-object grips remain available. Cut/copy and paste can also transfer content into another selected scope.

Navigation remains a page-frame tool. Its edge rails appear during its drag and keep navigation out of ordinary content sections.

## A box becomes its content

Use the canvas **+ → Box** to add an empty box. Select it, then:

- Type to make it ordinary editable text, retaining the clicked box's identity.
- Drop an image, video or audio file, or choose **Add media** in the box, to make it that media type. Uploading still uses private document-scoped storage.
- Drop another box to make a section containing that box.
- Drag a page from **Link a page** to display that page's existing default embed presentation and link to it.

The properties dock switches to the inferred content’s controls automatically.

Once content has established a type, adding something different composes a section around the existing content. Adding writing to an image preserves the image and creates a text child beside it in the section tree. Adding a box to writing preserves the writing and nests the new box. Existing component links and explicit box dimensions remain attached to their content or enclosing box as appropriate. Functional presets are nested intact rather than having their identities rewritten. Compatible media replacement remains an explicit supported operation.

Dragging a page onto an eligible text/image object's centre makes that object a link. It preserves the text or picture. Page-edge drops insert an embed instead. The usual Link and properties controls remain available afterward.

Text conversion waits safely for an in-flight automatic save. Continued input updates the same pending text item, including composition events; clearing it before conversion cancels that pending item.

Paste, component presets and file placement use the same tree operations. The box is an authoring convenience using the existing section, text, media, embed and link contracts, not a second rendering framework. The only additional saved property marks an unresolved empty box; resolved content uses the ordinary document kinds.

## Canvas and docks

Desktop canvas margins reserve room for both side docks. Their top edge follows the actual toolbar height, including wrapped controls. The docks animate over those margins, with departing controls inert; toggling them does not resize the document. Narrow screens retain overlay panels. The insertion button and its popup are measured against the actual visible canvas viewport, including mobile overlays, instead of the browser window. When a phone’s properties panel covers the canvas, close it with **Return to canvas** to insert objects. Reduced-motion preferences suppress dock and landing animations.

Canvas Undo/Redo uses the same bounded document-history mechanism as the other editors, with independent snapshots protected from the visual adapter’s mutations. Repeated document values do not add steps. Ordinary text editing keeps browser undo, and writing groups follow focus into same-origin editor frames. Saved documents, sharing and automatic version grouping continue to use the existing persistent database. This update needs an ordinary development-preview build, with no additional release-worker upgrade or data migration.
