'use client';
import { useEffect, useRef, useState } from 'react';
import { useUnsavedChanges } from './workspace-context';
import { request } from '@/lib/api';
import { siteRecord } from '@/lib/site-builder';
import {
  documentVersions,
  versionPreview,
  type DocumentVersion,
  type DocumentRecord,
} from '@/lib/document-history';
export function DocumentVersionHistory({
  siteId,
  revision,
  onRestore,
  onClose,
}: {
  siteId: string;
  revision: number;
  onRestore: (saved: DocumentRecord) => void;
  onClose: () => void;
}) {
  const [versions, setVersions] = useState<DocumentVersion[]>([]);
  const [selected, setSelected] = useState<DocumentVersion>();
  const [pages, setPages] = useState<{ title: string; path: string }[]>([]);
  const [page, setPage] = useState('/');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(false);
  const [tick, setTick] = useState(0);
  const [previewReady, setPreviewReady] = useState(false);
  const requestId = useRef(0);
  useUnsavedChanges(false, busy);
  useEffect(() => {
    const c = new AbortController();
    request('admin/sites/' + siteId + '/versions', { signal: c.signal })
      .then((data) => {
        if (!c.signal.aborted) {
          setVersions(documentVersions.parse(data).versions);
          setError('');
        }
      })
      .catch((e) => {
        if (!c.signal.aborted) setError(e.message);
      });
    return () => c.abort();
  }, [siteId, revision, tick]);
  async function preview(version: DocumentVersion) {
    const id = ++requestId.current;
    setSelected(undefined);
    setPages([]);
    setLoading(true);
    setError('');
    setPreviewReady(false);
    try {
      const data = versionPreview.parse(
        await request('admin/sites/' + siteId + '/versions/' + version.revision),
      );
      if (requestId.current !== id) return;
      setPages(data.site.pages.map((p) => ({ path: p.path, title: p.title })));
      setPage('/');
      setSelected({ ...version, savedRevision: data.savedRevision });
    } catch (e) {
      if (id === requestId.current)
        setError(e instanceof Error ? e.message : 'Could not preview version');
    } finally {
      if (id === requestId.current) setLoading(false);
    }
  }
  async function restore() {
    if (!selected || busy || !previewReady) return;
    if (
      !window.confirm(
        'Restore this version for everyone with access? It will become the saved document. The current version will remain in history.',
      )
    )
      return;
    setBusy(true);
    setError('');
    try {
      const saved = siteRecord.parse(
        await request('admin/sites/' + siteId + '/restore', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            revision,
            fromRevision: selected.revision,
            fromVersionRevision: selected.savedRevision,
          }),
        }),
      );
      onRestore(saved);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not restore this version');
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="document-history" aria-label="Version history">
      <header className="document-history-toolbar">
        <div>
          <h2>Preview before restoring</h2>
          <p>
            Changes are grouped by task, editor and pauses. Restoring adds no version until you edit
            again.
          </p>
        </div>
        <button type="button" disabled={busy} onClick={onClose}>
          Back to document
        </button>
      </header>
      {error && <p role="alert">{error}</p>}
      <div className="document-history-workspace">
        <aside aria-label="Saved versions">
          <button type="button" disabled={busy || loading} onClick={() => setTick((v) => v + 1)}>
            Refresh history
          </button>
          {!versions.length && <p role="status">Loading versions…</p>}
          {versions.map((version) => (
            <button
              type="button"
              className="document-version"
              key={version.revision}
              data-version={version.revision}
              aria-pressed={selected?.revision === version.revision}
              disabled={busy || loading}
              onClick={() => void preview(version)}
            >
              <strong>{version.label}</strong>
              <time dateTime={version.updatedAt}>
                {new Date(version.updatedAt).toLocaleString()}
              </time>
              <span>
                {version.author}
                {version.current
                  ? version.restored
                    ? ' · Restored version'
                    : ' · Current version'
                  : ''}
              </span>
            </button>
          ))}
        </aside>
        <section className="document-history-preview" aria-label="Version preview">
          {!selected ? (
            <p>Select a saved version to preview it before restoring.</p>
          ) : (
            <>
              <div className="document-history-preview-tools">
                <label>
                  Page
                  <select
                    disabled={busy || loading}
                    value={page}
                    onChange={(e) => {
                      setPreviewReady(false);
                      setPage(e.target.value);
                    }}
                  >
                    {pages.map((p) => (
                      <option value={p.path} key={p.path}>
                        {p.title}
                      </option>
                    ))}
                  </select>
                </label>
                <button
                  className="button gold"
                  type="button"
                  disabled={
                    busy ||
                    loading ||
                    !previewReady ||
                    versions.find((v) => v.revision === selected.revision)?.current
                  }
                  onClick={() => void restore()}
                >
                  {busy ? 'Restoring…' : 'Restore this version'}
                </button>
              </div>
              <p>
                This preview is read-only. Connected apps keep their current data when you restore
                the document.
              </p>
              <iframe
                title="Saved version preview"
                sandbox="allow-same-origin"
                key={selected.revision + ':' + selected.savedRevision + ':' + page}
                src={
                  '/studio/sites/' +
                  siteId +
                  '/preview' +
                  (page === '/' ? '/' : page) +
                  '?version=' +
                  selected.revision +
                  '&saved=' +
                  selected.savedRevision
                }
                onLoad={(event) => {
                  const ready = !!event.currentTarget.contentDocument?.querySelector(
                    '.historical-document-preview',
                  );
                  setPreviewReady(ready);
                  if (!ready)
                    setError('The saved preview did not load. Refresh history and try again.');
                }}
              />
            </>
          )}
        </section>
      </div>
    </section>
  );
}
