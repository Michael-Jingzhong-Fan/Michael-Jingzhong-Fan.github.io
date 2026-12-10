# Focused editor panels and filled application templates

## Editing responsibilities

Pages, Layout, Content and Review keep the same pinned document commands. Layout and Content are two working views of the page editor:

- **Layout** opens a wider component library, with Page shape and Components tabs. Search and one category selector replace the tall category-button wall. All component types can be added and arranged here. Properties stays closed. Page content can be shown without turning every text fragment into an editor.
- **Content** hides the component library and opens Properties. Select a group, then its children, or edit visible writing directly. Pictures and application properties remain in the selected item's panel. Selecting a different item resets to its useful property group: section layout for a container, content/media/data controls for ordinary components. Typing directly selects the content controls. Content & behavior and Layout & style are property groups within this view, rather than separate creation workflows.
- **Pull tabs** at the canvas edges switch between these views. Right-clicking an object in Layout selects it and opens its Content properties. Further right-clicks retain the contextual operations. An explicit context selection also promotes a protected page frame, so its commands do not silently fail.
- The full editor remains an advanced option. It can show both libraries and properties for specialised design work.

Switching views on the same page retains the Puck session and its undo history. When editing a copied page's shared base requires a different page session, selection follows the existing inheritance mappings. Changing page or document still starts the appropriate independent session. Closing a narrow Properties sheet returns focus to the canvas; opening Layout is an explicit pull-tab/workflow action.

Property tabs filter the inspector without replacing the component registry. Render functions and the editor plugin/iframe/drag configuration keep stable identities so changing properties does not rebuild nested slot containers.

Empty-field guidance is not a separate selectable text object. Ordinary content fields retain browser-owned typing, caret and native undo. Nonempty drop zones use the editor library's actual insertion line instead of a wash over the whole parent frame. Empty sections retain a bounded target. Native file drops distinguish replacing media, inserting between items and adding inside a section; horizontal arrangements use a vertical insertion marker.

## Media

Drop supported images, video or audio onto the page to create components, or onto the middle of a compatible media component to replace its media. Its edge remains an insertion target. Empty media components have a file chooser in Content. Layout keeps those editing controls hidden. The same drop-enabled chooser is used in image, video and audio properties, including on devices without desktop dragging.

Uploads use the existing authenticated, site-scoped media endpoints and server validation: JPEG/PNG/WebP images up to 12 MiB, and supported audio or MP4/WebM video up to 64 MiB. A canvas drop accepts up to ten files. The document insertion happens together after uploading, resolves its anchor against the latest document, and waits for the typing checkpoint so Undo cannot erase recent writing. If the anchor was removed or upload fails, an error is shown. Successfully uploaded assets remain in the private media library even if their subsequent insertion fails or is undone.

Saving an unfinished image, video, checkout card, meeting room or unconnected content library is valid. Nonempty content references must still resolve. An unset payment connection never offers an active purchase action. Media URLs and nonempty payment URLs still undergo the same validation and ownership checks. These changes add neither transcoding nor a new payment provider.

## Usable starting websites

The application component cards offer **Use filled template ↗**. It creates an independent private document in a new tab, opens Content and preserves the current document and its unsaved writing. Documents' searchable filled-template picker and Examples use the same factory. Popup blocking leaves a normal link to the completed copy.

`lib/application-examples.ts` maps each offered Data & applications or Calls & checkout component to a filled example. The catalogue includes telemetry, spreadsheets, the original personal-site features, shop/enquiries, private conversations, inbox, film/music/recipe reviews, coding, typed records, games, scratch text, saved project files, writing, the embedded builder, entry search, media, notifications and mailing lists. Internal bound entry tools/artwork remain renderer capabilities; they are no longer presented as standalone applications without an entry.

The shop retains its catalogue, checkout and private enquiry pages in one copy. Other examples share real sources where appropriate: the same projects appear in table, board and calendar views; linked review pages retain their original sources; the cabinet and palace share memories. Template copies allocate independent site/source/entry identities. The budget contains working formulas, and the scratch editor has actual starting text. Newly created examples use the updated catalogue marker; existing example playgrounds are preserved.

Application setup prefers compatible data sources and keeps the application's own starting type. Connecting a different structure is an advanced disclosure. **Edit entries** opens the named collection's writing workspace directly. Source creation participates in the same pending-work guard as uploads, preventing selection or stage changes from attaching its result to another item.

Templates are functional starting points within the existing feature boundaries. Hosted payments, Jitsi calls and email delivery need their real provider configuration; conversations require invited participants. Templates do not fabricate participants, send campaigns, configure live providers or turn the shop into an inventory/shipping/refund system. Original-site components deliberately read the existing personal journal/keepsakes/dashboard rather than cloning that global content.

See [selectable content and destination previews](CANVAS-CONTENT-AND-PAGE-PREVIEWS.md) for direct header editing, movable title/text parts, linked-page selection and visible internal-page thumbnails.
