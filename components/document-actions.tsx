'use client';
import { confirmEmbeddedLeave } from '@/lib/embedded-work';
import { useState, useRef, useEffect } from 'react';
import { EditorDialog } from './editor-dialog';
import { request } from '@/lib/api';
import { siteRecord } from '@/lib/site-builder';
import { blogKits } from '@/lib/blog-kits';
import { createWorkspaceDocument } from '@/lib/new-document';
import { documentLibrary } from '@/lib/document-library';
import { suggestPageFolder } from '@/lib/page-navigation';
import { documentPackage, duplicateDocument, combineDocument } from '@/lib/document-transfer';
import type { ContentPackage } from '@/lib/content-package';
import type { z } from 'zod';
type Record = z.infer<typeof siteRecord>;
export function DocumentActions({
  current,
  documents,
  onOpen,
  disabled = false,
  onReview,
  onAppearance,
  quickNew = false,
  initialOperation,
  onDismiss,
}: {
  quickNew?: boolean;
  initialOperation?: 'new' | 'copy' | 'merge' | 'rename';
  onDismiss?: () => void;
  current?: Record;
  documents: Record[];
  onOpen: (record: Record, operation?: 'new' | 'copy' | 'merge' | 'rename') => void;
  disabled?: boolean;
  onReview?: () => void;
  onAppearance?: () => void;
}) {
  const menu = useRef<HTMLDetailsElement>(null);
  const [candidates, setCandidates] = useState(
      documents.map((d) => ({ id: d.id, name: d.draft.name })),
    ),
    [loading, setLoading] = useState(initialOperation === 'merge');
  const [operation, setOperation] = useState<'new' | 'copy' | 'merge' | 'rename' | null>(
      initialOperation || null,
    ),
    [name, setName] = useState(
      initialOperation === 'copy'
        ? current!.draft.name + ' copy'
        : initialOperation === 'rename'
          ? current!.draft.name
          : 'Untitled note',
    ),
    [id, setId] = useState(() => 'document-' + crypto.randomUUID().slice(0, 8)),
    [format, setFormat] = useState(''),
    [source, setSource] = useState(''),
    [folder, setFolder] = useState(''),
    [pack, setPack] = useState<ContentPackage | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const start = (mode: typeof operation) => {
    if (!confirmEmbeddedLeave()) return;
    if (menu.current) menu.current.open = false;
    setOperation(mode);
    setError('');
    setPack(null);
    setName(
      mode === 'copy'
        ? current!.draft.name + ' copy'
        : mode === 'rename'
          ? current!.draft.name
          : 'Untitled note',
    );
    setId('document-' + crypto.randomUUID().slice(0, 8));
    setSource('');
    setFolder('');
    setLoading(mode === 'merge');
  };
  useEffect(() => {
    if (operation !== 'merge') return;
    const controller = new AbortController();
    void request('workspace/library', { signal: controller.signal })
      .then((value) => {
        if (!controller.signal.aborted)
          setCandidates(
            documentLibrary.parse(value).documents.map((d) => ({
              id: d.id,
              name: d.name + (d.archived ? ' (archived)' : ''),
            })),
          );
      })
      .catch((e) => {
        if (!controller.signal.aborted) setError(e.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [operation]);
  const close = () => {
    if (!busy) {
      setOperation(null);
      onDismiss?.();
    }
  };
  async function submit() {
    setBusy(true);
    setError('');
    try {
      let saved: Record;
      if (operation === 'new') {
        saved = await createWorkspaceDocument({ id, name, template: format });
      } else if (operation === 'rename') {
        saved = siteRecord.parse(
          await request('admin/sites/' + current!.id, {
            method: 'PUT',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({
              revision: current!.revision,
              definition: { ...current!.draft, name },
            }),
          }),
        );
      } else if (operation === 'copy')
        saved = await duplicateDocument(await documentPackage(current!.id), id, name);
      else {
        if (!pack) throw Error('Review the pages before merging');
        saved = await combineDocument(pack, current!, folder);
      }
      setOperation(null);
      onOpen(saved, operation || undefined);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Document operation failed');
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      {quickNew && (
        <button className="button gold" onClick={() => start('new')}>
          New note or document
        </button>
      )}
      {!initialOperation && (
        <details className="document-file-menu" ref={menu}>
          <summary>File</summary>
          <div className="document-file-actions">
            <button disabled={disabled} onClick={() => start('new')}>
              New document
            </button>
            <button disabled={disabled || !current} onClick={() => start('copy')}>
              Make a copy
            </button>
            <button disabled={disabled || !current} onClick={() => start('rename')}>
              Rename document…
            </button>
            <button disabled={disabled || !current} onClick={() => start('merge')}>
              Merge another document…
            </button>
            {onReview && (
              <button
                onClick={() => {
                  if (!confirmEmbeddedLeave()) return;
                  if (menu.current) menu.current.open = false;
                  onReview();
                }}
              >
                Review & publish…
              </button>
            )}
            {onAppearance && (
              <button
                onClick={() => {
                  if (!confirmEmbeddedLeave()) return;
                  if (menu.current) menu.current.open = false;
                  onAppearance();
                }}
              >
                Website colors & fonts…
              </button>
            )}
            {disabled && <small>Save your current draft before copying or merging.</small>}
          </div>
        </details>
      )}
      {operation && (
        <EditorDialog
          label={
            operation === 'rename'
              ? 'Rename document'
              : operation === 'merge'
                ? 'Merge documents'
                : operation === 'copy'
                  ? 'Make a private copy'
                  : 'New document'
          }
          close={close}
        >
          <header className="dialog-toolbar">
            <h2>
              {operation === 'rename'
                ? 'Rename document'
                : operation === 'merge'
                  ? 'Bring pages together'
                  : operation === 'copy'
                    ? 'Make a private copy'
                    : 'Start with a note'}
            </h2>
            <button disabled={busy} onClick={close}>
              Close file dialog
            </button>
          </header>
          <form
            className="editor-body form-grid"
            onSubmit={(e) => {
              e.preventDefault();
              void submit();
            }}
          >
            {operation !== 'merge' ? (
              <>
                <label>
                  Document name
                  <input
                    required
                    maxLength={100}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    disabled={busy || loading}
                    autoFocus
                  />
                </label>
                {operation !== 'rename' && (
                  <details>
                    <summary>Document address</summary>
                    <label>
                      Document ID
                      <input
                        required
                        pattern="[a-z0-9]+(-[a-z0-9]+)*"
                        maxLength={100}
                        value={id}
                        onChange={(e) => setId(e.target.value)}
                        disabled={busy}
                      />
                    </label>
                  </details>
                )}
                {operation === 'new' && (
                  <label>
                    Starting format
                    <select
                      value={format}
                      onChange={(e) => setFormat(e.target.value)}
                      disabled={busy}
                    >
                      <option value="">Simple writing document</option>
                      {blogKits.map((k) => (
                        <option key={k.id} value={k.id}>
                          {k.name}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                <p>
                  {operation === 'copy'
                    ? 'The copy has its own entries and uploaded media. Memberships, private conversations, personal activity, mailing audiences and notification subscriptions are not copied.'
                    : operation === 'rename'
                      ? 'This changes the document name in your private draft. Page titles, links and the published website stay unchanged until you publish.'
                      : 'Start writing now. You can design more pages, combine documents, and publish later.'}
                </p>
              </>
            ) : (
              <>
                <label>
                  Document to add
                  <select
                    value={source}
                    disabled={busy || loading}
                    onChange={(e) => {
                      setSource(e.target.value);
                      setFolder(
                        suggestPageFolder(
                          current!.draft,
                          candidates.find((d) => d.id === e.target.value)?.name || 'Notes',
                          'notes',
                        ).slice(1),
                      );
                      setPack(null);
                    }}
                  >
                    <option value="">
                      {loading ? 'Loading documents…' : 'Choose a private document or website'}
                    </option>
                    {candidates
                      .filter((d) => d.id !== current?.id)
                      .map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.name}
                        </option>
                      ))}
                  </select>
                </label>
                <details>
                  <summary>Page addresses</summary>
                  <label>
                    Place these pages under
                    <input
                      required
                      pattern="[a-z0-9]+(-[a-z0-9]+)*"
                      value={folder}
                      onChange={(e) => setFolder(e.target.value)}
                      disabled={busy}
                    />
                  </label>
                  <p>
                    Incoming pages use /{folder || 'folder'}. Addresses are suggested automatically
                    without replacing existing pages.
                  </p>
                </details>
                <p>
                  Existing pages and the original document stay intact. Review the incoming pages,
                  then arrange their navigation in Pages. Changes stay in the private destination
                  draft.
                </p>
                <button
                  type="button"
                  disabled={busy || !source}
                  onClick={() => {
                    setBusy(true);
                    setError('');
                    void documentPackage(source)
                      .then(setPack)
                      .catch((e) => setError(e.message))
                      .finally(() => setBusy(false));
                  }}
                >
                  Review pages to merge
                </button>
                {pack && (
                  <section className="panel" aria-label="Merge review">
                    <h3>{pack.site.name}</h3>
                    <p>
                      {pack.site.pages.length} pages · {pack.resources.length} entry sources ·{' '}
                      {pack.assets.length} uploaded files
                    </p>
                    <ul>
                      {pack.site.pages.map((p) => (
                        <li key={p.id}>{p.title}</li>
                      ))}
                    </ul>
                    <small>
                      Copied entry sources start private. Review their sharing settings before
                      publishing. The destination theme and existing content are retained.
                    </small>
                  </section>
                )}
              </>
            )}
            {error && <p role="alert">{error}</p>}
            {busy && <p role="status">Preparing and saving the private document…</p>}
            <button
              className="button gold"
              type="submit"
              disabled={busy || (operation === 'merge' && !pack)}
            >
              {operation === 'rename'
                ? 'Rename document'
                : operation === 'merge'
                  ? 'Merge reviewed pages'
                  : operation === 'copy'
                    ? 'Create private copy'
                    : 'Create document'}
            </button>
            <button type="button" onClick={close} disabled={busy}>
              Cancel
            </button>
          </form>
        </EditorDialog>
      )}
    </>
  );
}
