'use client';
import { useState, useRef } from 'react';
import { createPortal } from 'react-dom';
import { EditorDialog } from './editor-dialog';
import { historyKey, modifierKey } from '@/lib/editor-shortcuts';
export function KeyboardHelp({ compact = false }: { compact?: boolean }) {
  const [open, setOpen] = useState(false);
  const returnTo = useRef<HTMLElement | null>(null);
  function close() {
    setOpen(false);
    requestAnimationFrame(() => {
      if (returnTo.current?.isConnected) returnTo.current.focus({ preventScroll: true });
    });
  }
  return (
    <>
      <button
        type="button"
        aria-label="Keyboard shortcuts"
        title="Keyboard shortcuts"
        onClick={(event) => {
          returnTo.current =
            document.activeElement instanceof HTMLElement
              ? document.activeElement
              : event.currentTarget;
          setOpen(true);
        }}
      >
        {compact ? '?' : 'Keyboard shortcuts'}
      </button>
      {open &&
        createPortal(
          <EditorDialog compact label="Keyboard shortcuts" close={close}>
            <div
              className="record-editor"
              onKeyDownCapture={(event) => {
                // Informational help must not invoke editor or canvas-library shortcuts underneath.
                event.stopPropagation();
                event.nativeEvent.stopImmediatePropagation();
                if (historyKey(event.nativeEvent) || modifierKey(event.nativeEvent, 's'))
                  event.preventDefault();
              }}
            >
              <header className="editor-toolbar">
                <h3>Keyboard shortcuts</h3>
                <button type="button" onClick={close}>
                  Close shortcuts
                </button>
              </header>
              <div className="editor-body">
                <p>
                  Use Ctrl on Windows/Linux or Command on macOS. Shortcuts act on the editor that
                  has focus.
                </p>
                <dl>
                  <dt>Ctrl/Command + Z</dt>
                  <dd>
                    Undo typing in a text field; otherwise undo a change in the active form,
                    document or canvas.
                  </dd>
                  <dt>Ctrl/Command + Shift + Z or Ctrl + Y</dt>
                  <dd>Redo in the focused editor.</dd>
                  <dt>Ctrl/Command + S</dt>
                  <dd>
                    Save the current private draft. Publishing always requires its review action.
                  </dd>
                  <dt>Ctrl/Command + Enter</dt>
                  <dd>Save an entry form or apply an inline text edit.</dd>
                  <dt>Ctrl/Command + C / V</dt>
                  <dd>
                    Copy/paste text, or the selected page/component when its outline/canvas has
                    focus.
                  </dd>
                  <dt>Ctrl/Command + D</dt>
                  <dd>Duplicate a selected page or component outside text fields.</dd>
                  <dt>Delete / Backspace</dt>
                  <dd>
                    Remove the selected page/component outside text fields. Use Undo to restore a
                    document change.
                  </dd>
                  <dt>Shift + F10</dt>
                  <dd>Open the selected page/component menu.</dd>
                  <dt>Up / Down, Home / End</dt>
                  <dd>Select pages in the outline. In a menu, move between its actions.</dd>
                  <dt>Escape</dt>
                  <dd>Close the current menu or editor. Unsaved writing requires confirmation.</dd>
                </dl>
                <p>
                  Document undo stays in this browser session. Saves create checkpoints; remote
                  reloads start a new undo history. Published changes and entry deletion use their
                  explicit history/review controls.
                </p>
              </div>
            </div>
          </EditorDialog>,
          document.body,
        )}
    </>
  );
}
