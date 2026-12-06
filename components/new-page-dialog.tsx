'use client';
import { useState } from 'react';
import { EditorDialog } from './editor-dialog';
import { addDocumentPage, canNestDocumentPage } from '@/lib/page-creation';
import type { SiteDefinition } from '@/lib/site-builder';
export function NewPageDialog({
  site,
  parentId = '',
  selectedId,
  onCreate,
  onClose,
}: {
  site: SiteDefinition;
  parentId?: string;
  selectedId?: string;
  onCreate: (next: SiteDefinition, id: string) => void;
  onClose: () => void;
}) {
  const [name, setName] = useState(''),
    [parent, setParent] = useState(parentId),
    [copy, setCopy] = useState(''),
    [inMenu, setInMenu] = useState(site.navigation.length < 16),
    [error, setError] = useState('');
  return (
    <EditorDialog compact label="Add a page" close={onClose}>
      <form
        className="editor-dialog-form"
        onSubmit={(e) => {
          e.preventDefault();
          try {
            const result = addDocumentPage(site, { name, parentId: parent, copyId: copy, inMenu });
            onCreate(result.site, result.page.id);
          } catch (e) {
            setError(e instanceof Error ? e.message : 'The page could not be added.');
          }
        }}
      >
        <header className="dialog-toolbar">
          <h2>Add a page</h2>
          <button type="button" onClick={onClose}>
            Cancel
          </button>
        </header>
        <div className="editor-body form-grid">
          <label>
            Page name
            <input
              autoFocus
              required
              maxLength={180}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="For example, Travel notes"
            />
          </label>
          <label>
            Place under
            <select value={parent} onChange={(e) => setParent(e.target.value)}>
              <option value="">Top level</option>
              {site.pages
                .filter((p) => p.path !== '/' && canNestDocumentPage(site, p.path))
                .map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title}
                  </option>
                ))}
            </select>
          </label>
          <label>
            Starting point
            <select value={copy} onChange={(e) => setCopy(e.target.value)}>
              <option value="">Blank page</option>
              {site.pages.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.id === selectedId ? 'Copy selected page: ' : 'Copy: '}
                  {p.title}
                </option>
              ))}
            </select>
          </label>
          {copy && (
            <p>
              The copy includes its writing. Its layout stays linked to the original, with shared
              changes reviewed before saving.
            </p>
          )}
          <label className="inline">
            <input
              type="checkbox"
              checked={inMenu}
              disabled={site.navigation.length >= 16}
              onChange={(e) => setInMenu(e.target.checked)}
            />
            Include in the main menu
          </label>
          <p>
            The page address is created from its name. All changes stay in your private document
            draft.
          </p>
        </div>
        <footer className="editor-footer actions">
          {error && <p role="alert">{error}</p>}
          <button className="button gold" disabled={!name.trim()}>
            Add page
          </button>
        </footer>
      </form>
    </EditorDialog>
  );
}
