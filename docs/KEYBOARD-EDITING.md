# Keyboard editing and undo

Use **Ctrl** on Windows/Linux or **Command** on macOS. **Keyboard shortcuts** in the website builder, canvas and entry editor opens an in-app reference.

| Shortcut                 | Where it acts                                                                                                                                                      |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Ctrl/Command + Z         | Native typing history in a focused text field; otherwise the active document, canvas, form or palace layout history.                                               |
| Ctrl/Command + Shift + Z | Redo. Ctrl + Y is also supported in the structural editors and code editor. Native text-field alternatives depend on the browser/platform.                         |
| Ctrl/Command + S         | Save the active website draft, canvas, entry form or section settings. In a project text editor, save that file. In a palace layout editor, save its layout draft. |
| Ctrl/Command + Enter     | Save an entry form or section settings; apply inline text or insert a reviewed dictation transcript.                                                               |
| Ctrl/Command + C / V     | Native text copy/paste in fields. Copy/paste the selected page when its outline has focus, or a selected component when the canvas has focus.                      |
| Ctrl/Command + D         | Duplicate the focused outline page or selected canvas component, including its content.                                                                            |
| Delete / Backspace       | Delete a selected page/component outside fields. The home page remains protected. Page deletion asks for confirmation; local document Undo can restore it.         |
| Up / Down, Home / End    | Navigate pages in the outline or actions in a context menu. Filtering limits page navigation to matching pages.                                                    |
| Shift + F10              | Open the selected page/component's context menu. Escape closes the menu; Tab exits to the surrounding controls.                                                    |
| Ctrl/Command + K         | Open collection search outside a modal editor.                                                                                                                     |
| Ctrl/Command + P         | Quick-open a file inside a project workspace.                                                                                                                      |
| Ctrl/Command + Shift + S | Save changed files inside a project workspace.                                                                                                                     |

Normal text selection, cutting, copying, pasting, deletion and text-editor shortcuts remain native. Structural multi-selection and cutting pages/components are not implemented; use Copy/Duplicate and Delete. Cross-document page transfer uses **File → Merge** so linked content sources can be transferred coherently.

## Undo scopes

- **Text field:** browsers supply typing undo for ordinary inputs and textareas. CodeMirror supplies its own history, including separate histories for files. Dictation uses a native text insertion where supported, and an isolated CodeMirror transaction, so the inserted transcript can be undone.
- **Website document:** **Undo document edit / Redo document edit** cover authored page additions, duplicates, deletion, hierarchy, appearance and other local document changes. A canvas applied to the workshop becomes a document edit. These controls can also undo grouped text changes when you want to work at document level.
- **Canvas:** its toolbar and structural keyboard shortcuts use the same bounded document-history mechanism as the other editors. Snapshots are independent of the visual adapter, and repeated document values preserve Redo. Inspector text fields retain native typing history. A scoped document-capture boundary prevents the canvas library from also consuming native, already-handled or composing history shortcuts; ordinary field key events still reach their controls. Structural keyboard actions, Undo and Redo share an ordered queue when a canvas checkpoint is pending. Deleting immediately after typing therefore records the writing first; Undo restores that writing together with the deleted component.
- **Entry form / section settings:** the respective Undo/Redo buttons cover the unsaved form, including non-text controls, catalogue details and media selections. In fields, Ctrl/Command + Z still acts on typing. Undoing a media choice does not delete the already uploaded file.
- **Memory palace:** its layout draft has Undo/Redo controls; website-page palace arrangement uses the surrounding website document's history. These histories do not undo live record edits made inside embedded pages.

Document/form/layout histories are session-local, bounded to 40 retained snapshots per direction and approximately 8 MiB of serialized snapshots per direction. Rapid typing in the same field is grouped. Saves retain history and end the current typing group. Undo after saving marks the draft changed again; save it to persist the reversal. Reloading, switching documents or explicitly loading another server revision starts fresh history. The canvas and entry forms start fresh when reopened.

Undo never rewinds server revision numbers, publishes a website, reverses a payment/message, or silently changes another user's live data. Saved entry changes use entry revision history; publishing and code releases retain their separate explicit review actions. Section settings and project files have their existing live-data semantics and permission checks.

## Clipboard and unfinished edits

The native paste event takes precedence over the builder's in-memory fallback. The fallback supports browsers that do not emit a paste event for a non-text canvas selection, and the UI states when it was used. Ordinary text copy/cut clears that fallback. **Paste copied page** is an explicit way to use the last builder copy without requesting clipboard-read permission.

Saving from the canvas applies an open inline text edit first. A conflicting text edit or unfinished dictation must be resolved before leaving it behind. Cancelling or switching an inline text edit asks before discarding changed writing. Save shortcuts save content; they do not act as a shortcut to Publish.

## Try the changes

Build the latest development preview in `/_releases`, then choose **Preview in this browser**. Open `/studio/examples` or a copy of a document in `/studio/sites`.

1. In Pages, select a page, copy/paste or duplicate it, then Undo/Redo. Save the draft and Undo again: the reversal remains a local draft until saved.
2. In the canvas, select a component and duplicate/delete/undo. Type into its inspector and use Undo there: only the text field should change. Double-click a heading, edit it, then use Ctrl/Command + S to include the inline edit in the saved page.
3. Add an entry from an example website. Test typing Undo, the form Undo buttons, dropdown/date changes and Ctrl/Command + Enter to save. A configured dictation provider is needed for real transcription; no provider setup is needed for the other shortcuts.
4. Open **Keyboard shortcuts** for the reference. Close it with Escape; its shortcuts do not operate the editor underneath it.
