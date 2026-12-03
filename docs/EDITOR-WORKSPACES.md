# IDE-style text workspaces

This guide concerns the embedded file/text workspace component. For the website builder's separate Design/Content stages, File operations and page-format inheritance, see [Document workflows](DOCUMENT-WORKFLOW.md).

Choose **IDE-style text workspace** in the website-template picker, or place **Text workspace** and connect a project source in Configure. The filled examples include a project notebook with three editable files. This is a text-editing workspace; it does not execute programs, provide a shell, type-check code or mount the server's filesystem.

The workspace provides a virtual file explorer, folders derived from file paths, open/close tabs, quick open (Ctrl/Cmd+P), file/content search, two editor groups, tab dragging/reordering and equivalent move buttons. **Arrange workspace** reveals split direction, explorer/activity visibility, line wrapping and Markdown preview. The activity panel reports file operations; it is not a terminal. Closing a tab keeps unsaved text recoverable when reopened.

CodeMirror supplies line numbers, selection, undo/redo, find/replace and syntax modes for text, JavaScript, TypeScript, JSON, Markdown, HTML, CSS, Python, Rust and shell. Ctrl/Cmd+S saves a file; Save all is explicit. Tab normally moves focus; **Tab indents** opts into indentation, and Escape releases it. Markdown preview does not execute HTML and renders image alt text instead of loading embedded image URLs.

File writes reuse normal source records and revision checks. A stale save retains local text; refresh preserves drafts, while **Reload saved file** explicitly discards the selected local copy after confirmation. Edits typed during a save or rename remain dirty against the acknowledged revision. Deleted remote files can leave recoverable local drafts, with individual download controls.

Browser recovery is scoped to account, website, source and component instance. It stores dirty text/open-tab state after a short debounce. It is a convenience rather than an off-device backup; storage failure is reported and unsaved files can be downloaded. Invalid recovery is preserved until downloaded/reset. Undo history, pane geometry and scratchpad state are session state; undo history is not restored across reloads. No live simultaneous collaborative text merging is claimed: separate sessions use revision conflicts.

Project sources use private shared editor access. Invited viewers can read but cannot write; anonymous visitors cannot read files even if the containing site is published. Source schema/mode cannot be incompatibly changed around existing files. Paths are canonical relative virtual paths, with duplicate and file-versus-folder collisions rejected transactionally. Empty folders are implicit until they contain a file.

Limits: 200 files per source, 20,000 characters per file, paths up to 200 characters and segments up to 100 characters. Import up to ten UTF-8 text files per atomic batch, each at most 80 KB and still subject to the character limit; existing paths are not overwritten. Individual downloads contain text. Export files produces a JSON bundle including current local buffers; it is not a ZIP or an OS filesystem synchronisation facility.

**Text editor** is a standalone scratchpad using the same editor wrapper, for short notes or editable examples without a source. Its text remains in the open component until downloaded; use Text workspace for persistent files. **Window**, **Window desktop** and **Resizable split** also work with ordinary builder content. Windows can minimise, maximise (Escape restores), close/reopen and move on a desktop using a pointer or buttons; the window switcher brings covered windows forward. Mobile layouts stack panels. Native resize handles require pointer input; split dividers also support arrow/Home/End keys.

## Shared editor synchronization

CodeMirror distinguishes local edits from external values. React acknowledgements of older keystrokes do not replace newer input, including Firefox DOM-observer input. Reload/reset values and changes from another split pane apply without echoing another local change. Cached tabs reconcile against the current parent draft on reopening. The same implementation serves project files, scratchpads, coding solutions and dictation. Fast typing, local recovery and split-pane synchronization are covered in Chromium and Firefox.
