'use client';
import { useState } from 'react';
import { EditorDialog } from './editor-dialog';
import { renamePage } from '@/lib/page-navigation';
import type { SiteDefinition, SitePage } from '@/lib/site-builder';
/** Addresses change once, after validation; typing never rewrites a document's links. */
export function PageAddressDialog({
  site,
  page,
  onApply,
  onClose,
}: {
  site: SiteDefinition;
  page: SitePage;
  onApply: (site: SiteDefinition) => void;
  onClose: () => void;
}) {
  const [path, setPath] = useState(page.path),
    [error, setError] = useState('');
  return (
    <EditorDialog compact label="Change page address" close={onClose}>
      <form
        className="editor-dialog-form"
        onSubmit={(event) => {
          event.preventDefault();
          try {
            onApply(renamePage(site, page.id, path.trim()));
          } catch (error) {
            setError(error instanceof Error ? error.message : 'The address could not be changed.');
          }
        }}
      >
        <header className="dialog-toolbar">
          <h2>Change page address</h2>
          <button type="button" onClick={onClose}>
            Cancel
          </button>
        </header>
        <div className="editor-body form-grid">
          <label>
            Page path
            <input
              autoFocus
              required
              maxLength={300}
              value={path}
              onChange={(e) => setPath(e.target.value)}
            />
          </label>
          <p>
            Child addresses and links inside this document update together. Visitors’ bookmarks to
            the old address will need updating.
          </p>
          <p>Changes remain in the private draft until saved and published.</p>
        </div>
        <footer className="editor-footer actions">
          {error && <p role="alert">{error}</p>}
          <button className="button gold" disabled={path.trim() === page.path}>
            Apply address
          </button>
        </footer>
      </form>
    </EditorDialog>
  );
}
