'use client';
import { useState } from 'react';
import Link from 'next/link';
import { EditorDialog } from './editor-dialog';
import { RecordForm } from './record-form';
import { request } from '@/lib/api';
import { prepareWritingSource, connectWritingSource, writingTasks } from '@/lib/writing-source';
import { copyWritingAs } from '@/lib/entry-conversion';
import { resourcePresets, type RecordInput, type Resource } from '@/lib/records';
import { useUnsavedChanges } from './workspace-context';
export function CopyWriting({
  resource,
  record,
  onSaved,
}: {
  resource: Resource;
  record: RecordInput;
  onSaved: () => void;
}) {
  const [open, setOpen] = useState(false),
    [format, setFormat] = useState('film-ranked'),
    [target, setTarget] = useState<Resource | null>(null),
    [initial, setInitial] = useState<RecordInput | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [notice, setNotice] = useState(''),
    [saved, setSaved] = useState('');
  useUnsavedChanges(false, busy, true);
  async function choose() {
    setBusy(true);
    setError('');
    try {
      const next = await prepareWritingSource(resource.siteId, format, undefined, {
        placePage: false,
      });
      setTarget(next.resource);
      setInitial(copyWritingAs(record, resource, next.resource));
      setNotice(
        next.pageError
          ? `Your section is ready, but its page needs attention: ${next.pageError}`
          : next.pageAdded
            ? 'A page was added to the document. Its current sharing settings apply.'
            : '',
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not prepare this format');
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <button
        type="button"
        onClick={() => {
          setOpen(true);
          setTarget(null);
          setInitial(null);
          setError('');
          setNotice('');
        }}
      >
        Copy to another format
      </button>
      {saved && (
        <p role="status">
          New private draft saved. Original preserved. {notice}{' '}
          <Link
            href={'/studio/write?' + new URLSearchParams({ site: resource.siteId, source: saved })}
          >
            Open the new draft ↗
          </Link>
        </p>
      )}
      {open &&
        (!target || !initial ? (
          <EditorDialog
            compact
            label="Choose a writing format"
            close={() => {
              if (!busy) setOpen(false);
            }}
          >
            <div className="record-editor">
              <header className="editor-toolbar">
                <h3>Use this writing in another format</h3>
                <button type="button" disabled={busy} onClick={() => setOpen(false)}>
                  Close format chooser
                </button>
              </header>
              <div className="editor-body form-grid">
                <p>
                  The original stays where it is. Your title, writing and compatible fields become a
                  new private draft. Review any additional fields before saving.
                </p>
                <label>
                  New format
                  <select
                    value={format}
                    disabled={busy}
                    onChange={(e) => setFormat(e.target.value)}
                  >
                    {writingTasks.map(([id, label]) => (
                      <option key={id} value={id}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
                {error && <p role="alert">{error}</p>}
              </div>
              <footer className="editor-footer">
                <button type="button" disabled={busy} onClick={() => void choose()}>
                  {busy ? 'Preparing…' : 'Continue with this format'}
                </button>
                <button type="button" disabled={busy} onClick={() => setOpen(false)}>
                  Cancel
                </button>
              </footer>
            </div>
          </EditorDialog>
        ) : (
          <>
            <RecordForm
              resource={target}
              initial={initial}
              busy={busy}
              error={error}
              notice={'Saving creates a new private draft and preserves the original. ' + notice}
              onCancel={() => setOpen(false)}
              onSave={(input) => {
                setBusy(true);
                setError('');
                void request(`admin/sites/${resource.siteId}/resources/${target.id}/drafts`, {
                  method: 'POST',
                  headers: { 'content-type': 'application/json' },
                  body: JSON.stringify({ record: input }),
                })
                  .then(async () => {
                    const connection = await connectWritingSource(
                      target,
                      resourcePresets.find((p) => p.id === format)!.view,
                    );
                    setNotice(
                      connection.pageError
                        ? `Its page needs attention: ${connection.pageError}`
                        : connection.pageAdded
                          ? 'Its page was added to the document. Its current sharing settings apply.'
                          : '',
                    );
                    setSaved(target.id);
                    setOpen(false);
                    onSaved();
                  })
                  .catch((e) => setError(e.message))
                  .finally(() => setBusy(false));
              }}
            />
          </>
        ))}
    </>
  );
}
