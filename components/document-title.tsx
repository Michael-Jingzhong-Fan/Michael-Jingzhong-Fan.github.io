'use client';
import { useState } from 'react';
import { EditorDialog } from './editor-dialog';
/** File identity belongs beside navigation, independently of a page's visible heading. */
export function DocumentTitle({
  name,
  onChange,
  disabled = false,
}: {
  name: string;
  onChange?: (name: string) => void;
  disabled?: boolean;
}) {
  const [editing, setEditing] = useState(false),
    [value, setValue] = useState(name);
  return (
    <>
      {onChange ? (
        <button
          className="document-title"
          title="Rename document"
          aria-label={'Rename document: ' + name}
          disabled={disabled}
          onClick={() => {
            setValue(name);
            setEditing(true);
          }}
        >
          {name}
        </button>
      ) : (
        <strong>{name}</strong>
      )}
      {editing && (
        <EditorDialog compact label="Rename document" close={() => setEditing(false)}>
          <header className="dialog-toolbar">
            <h2>Rename document</h2>
            <button onClick={() => setEditing(false)}>Cancel</button>
          </header>
          <form
            className="editor-body form-grid"
            onSubmit={(e) => {
              e.preventDefault();
              const next = value.trim();
              if (next) {
                onChange?.(next);
                setEditing(false);
              }
            }}
          >
            <label>
              Document name
              <input
                required
                autoFocus
                maxLength={100}
                value={value}
                onChange={(e) => setValue(e.target.value)}
              />
            </label>
            <p>
              Save your draft to keep the new name. Page headings and published content stay as they
              are.
            </p>
            <button className="button gold" disabled={!value.trim()}>
              Use this name
            </button>
          </form>
        </EditorDialog>
      )}
    </>
  );
}
