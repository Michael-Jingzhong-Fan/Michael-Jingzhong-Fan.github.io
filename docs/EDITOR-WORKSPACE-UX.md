# Builder workspace and interaction review

The builder uses a document workspace: persistent commands, a page tree, a scrolling page canvas and contextual properties. The core stages remain **Pages → Layout → Content → Review & publish**. Within Layout, **Page shape** and **Components** are subtasks, rather than another numbered workflow.

## Everyday workflow

- **Pages:** select a page in the outline; use the page settings to add or organise pages. Copy, paste, duplicate and delete belong to keyboard shortcuts and the page context menu. The Page actions button exposes the same menu on touch devices. The outline keeps its page rows visible before secondary navigation.
- **Layout:** choose the page shape, then drag components into the frame. Structure view hides authored writing. Content view shows the real page and permits direct text editing. Select a component or picture for its properties; right-click for additional operations. The properties panel resets to the top when selecting another component, and closing it returns keyboard focus to the canvas workspace.
- **Content:** click headings, writing and captions to type in place. Markdown is formatted outside editing and editable as Markdown while typing. Text fields keep browser typing undo/redo, selection and clipboard behaviour; document/canvas history remains separate. Pictures expose their upload/caption properties on selection. Source-backed applications retain their dedicated entry editors, rather than treating generated entry content as page layout. Edit layout remains available from the content toolbar.
- **Review:** save the private draft, inspect the saved preview and publish from the persistent command bar. Source visibility and separate entry drafts are disclosed when needed; loading, revision conflicts and errors remain visible. Publication still requires saved work, the appropriate role and a matching review revision. Entering Review never publishes automatically.

The website/page identity, active stage and primary action remain visible. The current-page selector switches pages without leaving the canvas and retains changes in the private document draft. Its saved/unsaved indicator includes changes made on other pages. Stage transitions reveal the current task at the top of the workspace, and the URL follows the active editor so reloading Review cannot reopen a stale Content editor. Returning to the workshop retains edits in the private draft; discarding canvas edits is an explicit menu action. Basic page naming and hierarchy controls precede advanced formatting settings. File, specialised settings, recovery and reuse operations stay in menus instead of a permanent wall of controls. Existing shared-format review, independent page writing, copy/merge, source permissions and private-release behaviour are preserved.

## Scrolling and selection

The editor shell occupies the viewport. The library, properties and page tree have their own scrolling; moving through the page does not move the commands out of reach. The canvas's **iframe document** owns page scrolling. Page regions inside that iframe do not introduce another scroll container: Puck's overlay coordinates are relative to the document, and adding nested scroll offsets could otherwise cancel the actual movement of a selected component.

Canvas scrolling is immediate, and the body grows with the document. The editor library's default fixed-height, hidden body would otherwise clip long pages in Firefox and prevent selection below the initial viewport. Authored public pages retain their own scrolling behaviour. The properties sheet also applies at intermediate laptop widths, where the older grid rules could otherwise place it beneath the clipped canvas.

The responsive preview's outer dimensions come from the bounded workspace; they do not recursively determine the workspace's height. This avoids resize feedback that moves controls while the user is trying to click them. The existing adapter and versioned site document remain the persistence boundary; no generated page markup or editor coordinates are written as a replacement document format.

Editor configuration includes every canonical document kind independently of the visible insertion palette. This allows saved linked components to reopen even though the palette offers their named presets rather than a generic linked-component card.

## Navigation placement

Navigation components use the dedicated top/left/right/bottom root slots. Adding with `+` places a navbar in the top dock; dragging offers highlighted edge targets only during an active navigation drag. Other component drags do not show navigation rails. New navigation drops are excluded from ordinary content/container slots. Deliberate in-page navigation remains available through the explicit **Put in page flow** context action, and existing in-page menus are preserved. Edge selection remains configurable through the context menu without requiring a mouse drag.

## Progressive disclosure and accessibility

Routine copy/paste commands remain available through Ctrl/Command+C/V and contextual menus. Undo/redo remain visible as conventional compact toolbar controls, with descriptive accessible names. Help retains its shortcut reference. The content stage protects component insertion/deletion while permitting editing controls inside non-draggable components; editable controls explicitly remain enabled even when their containing drag surface is disabled.

Direct text fields leave the active input value under browser control while updating the shared document. The iframe intercepts native text-history shortcuts before the canvas library can treat them as document undo. Stable slot constraints preserve nested editor instances when selection changes. Leaving a text field does not create a separate, unapplied text draft. Dictation still uses the shared text-input integration and must be resolved before saving when its own transcript editor is open. Page, stage and editor switches check pending embedded edits and media uploads before leaving the current surface.

Reusable sections map inline fields to their declared per-instance content inputs, preserving the pinned shared definition. Their content inspector exposes those values without version or design-switching controls. Inherited template previews and unexposed shared fields do not display text editors that cannot save. The component context menu can select the containing section, allowing an entire nested arrangement to be copied without precision-clicking a gap between its children.

The public page renderer receives no inline-editor callbacks, so authored websites do not acquire editor controls. Shared-layout scope is shown inside the canvas instead of above an off-screen editor. Narrow screens use a compact component dock and contextual properties sheet, with the same stage and primary-save controls.

Menu disclosures float without changing toolbar height. The shared dismissal hook handles outside pointer clicks, including those inside the same-origin canvas iframe, and Escape returns focus to the menu trigger. Ordinary settings disclosures keep their persistent expand/collapse behaviour. The fixed workshop header retains direct routes back to Content Studio and to the selected website's writing tools.

## Validation

Browser coverage includes page/overlay alignment after scrolling, native text undo/redo, persistent toolbar visibility, direct editing followed by saved-stage transitions, drag-only navigation targets, actual edge drops, touch insertion, contextual clipboard commands, mobile overflow, shared formats, template editing and reviewed publication. Existing keyboard, publishing and builder journeys are retained and updated to use the disclosed controls.
