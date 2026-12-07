'use client';
import { useEffect, useState } from 'react';
import { z } from 'zod';
import { request } from '@/lib/api';
import { recordInput, type RecordInput, type Resource, type AppRecord } from '@/lib/records';
import { RecordForm } from './record-form';
import { RecordCard } from './record-card';
import { useUnsavedChanges } from './workspace-context';
import { CopyWriting } from './copy-writing';
const draftSchema = z.object({
  id: z.uuid(),
  record: recordInput,
  revision: z.number(),
  baseRevision: z.number(),
  publishAt: z.string().nullable(),
  error: z.string().nullable(),
  updatedAt: z.string(),
});
type Draft = z.infer<typeof draftSchema>;
export async function stageEntry(resource: Resource, input: RecordInput, live?: AppRecord) {
  const saved = await request(`admin/sites/${resource.siteId}/resources/${resource.id}/drafts`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ record: input, recordId: live?.id, baseRevision: live?.revision }),
  });
  if (typeof window !== 'undefined')
    window.dispatchEvent(
      new CustomEvent('in-between:drafts', {
        detail: { siteId: resource.siteId, resourceId: resource.id },
      }),
    );
  return saved;
}
export function EntryDrafts({
  resource,
  epoch = 0,
  onPublished,
  recordId,
}: {
  resource: Resource;
  epoch?: number;
  onPublished: () => void;
  recordId?: string;
}) {
  const [drafts, setDrafts] = useState<Draft[]>([]),
    [edit, setEdit] = useState<Draft | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [tick, setTick] = useState(0),
    [when, setWhen] = useState<Record<string, string>>({});
  const path = `admin/sites/${resource.siteId}/resources/${resource.id}/drafts`;
  useUnsavedChanges(false, busy, true);
  useEffect(() => {
    const controller = new AbortController();
    void request(path, { signal: controller.signal })
      .then((v) => {
        if (!controller.signal.aborted) {
          setDrafts(
            z
              .object({ drafts: z.array(draftSchema) })
              .parse(v)
              .drafts.filter((d) => !recordId || d.id === recordId),
          );
          setError('');
        }
      })
      .catch((e) => {
        if (!controller.signal.aborted) setError(e.message);
      });
    return () => controller.abort();
  }, [path, epoch, tick, recordId]);
  useEffect(() => {
    const refresh = (event: Event) => {
      const source = (event as CustomEvent<{ siteId: string; resourceId: string }>).detail;
      if (!source || (source.siteId === resource.siteId && source.resourceId === resource.id))
        setTick((v) => v + 1);
    };
    window.addEventListener('in-between:drafts', refresh);
    return () => window.removeEventListener('in-between:drafts', refresh);
  }, [resource.siteId, resource.id]);
  async function perform(fn: () => Promise<unknown>) {
    setBusy(true);
    setError('');
    try {
      await fn();
      setEdit(null);
      setTick((v) => v + 1);
      onPublished();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Draft operation failed');
    } finally {
      setBusy(false);
    }
  }
  return (
    <details className="panel entry-drafts" open={drafts.length > 0}>
      <summary>Drafts & publishing{drafts.length ? ` · ${drafts.length}` : ''}</summary>
      <p>
        Drafts stay private. Publishing replaces only this entry, after checking that its live
        version has not changed. Times below use your browser’s local time.
      </p>
      {error && <p role="alert">{error}</p>}
      {edit ? (
        <RecordForm
          key={edit.id}
          resource={resource}
          initial={edit.record}
          editing
          busy={busy}
          error={error}
          onCancel={() => setEdit(null)}
          onSave={(record) =>
            void perform(() =>
              request(path + '/' + edit.id, {
                method: 'PUT',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify({ revision: edit.revision, record }),
              }),
            )
          }
        />
      ) : (
        drafts.map((d) => (
          <article className="panel" key={d.id}>
            <h3>{d.record.title}</h3>
            <small>
              {d.baseRevision ? 'Revision of an existing entry' : 'New entry'}
              {d.publishAt ? ' · Scheduled ' + new Date(d.publishAt).toLocaleString() : ''}
            </small>
            {d.error && <p role="alert">{d.error}</p>}
            <div className="article-content">
              <p className="record-writing">{d.record.body}</p>
            </div>
            <details>
              <summary>Preview formatted entry</summary>
              <RecordCard
                resource={resource}
                record={{
                  ...d.record,
                  id: d.id,
                  revision: d.revision,
                  author: 'Private draft',
                  createdAt: d.updatedAt,
                  updatedAt: d.updatedAt,
                  canEdit: false,
                }}
                view="cards"
                base={'/sites/' + resource.siteId}
                busy={busy}
                onEdit={() => {}}
                onDelete={() => {}}
                draftPreview
              />
            </details>
            <div className="actions">
              <button type="button" disabled={busy} onClick={() => setEdit(d)}>
                Edit draft
              </button>
              <CopyWriting resource={resource} record={d.record} onSaved={onPublished} />
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  void perform(() =>
                    request(path + '/' + d.id + '/publish', {
                      method: 'POST',
                      headers: { 'content-type': 'application/json' },
                      body: JSON.stringify({ revision: d.revision }),
                    }),
                  )
                }
              >
                Publish now
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  if (window.confirm('Discard this saved draft? The published entry is preserved.'))
                    void perform(() =>
                      request(path + '/' + d.id + '?revision=' + d.revision, { method: 'DELETE' }),
                    );
                }}
              >
                Discard draft
              </button>
            </div>
            <details>
              <summary>Schedule publication</summary>
              <label>
                Publish on
                <input
                  type="datetime-local"
                  value={when[d.id] || ''}
                  onChange={(e) => setWhen({ ...when, [d.id]: e.target.value })}
                />
              </label>
              <button
                type="button"
                disabled={busy || !when[d.id]}
                onClick={() =>
                  void perform(() =>
                    request(path + '/' + d.id + '/publish', {
                      method: 'POST',
                      headers: { 'content-type': 'application/json' },
                      body: JSON.stringify({
                        revision: d.revision,
                        at: new Date(when[d.id]).toISOString(),
                      }),
                    }),
                  )
                }
              >
                Schedule entry
              </button>
            </details>
          </article>
        ))
      )}
      {!drafts.length && !edit && <p>No unpublished drafts.</p>}
    </details>
  );
}
export function EntryHistory({ resource, record }: { resource: Resource; record: AppRecord }) {
  const [versions, setVersions] = useState<
      { revision: number; record: RecordInput; createdAt: string }[]
    >([]),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false);
  const path = `admin/sites/${resource.siteId}/resources/${resource.id}/records/${record.id}`;
  async function load() {
    setBusy(true);
    try {
      setVersions(
        z
          .object({
            versions: z.array(
              z.object({ revision: z.number(), record: recordInput, createdAt: z.string() }),
            ),
          })
          .parse(await request(path + '/history')).versions,
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : 'History unavailable');
    } finally {
      setBusy(false);
    }
  }
  return (
    <details>
      <summary
        onClick={() => {
          if (!versions.length) void load();
        }}
      >
        Entry history
      </summary>
      {error && <p role="alert">{error}</p>}
      {versions.map((v) => (
        <div key={v.revision}>
          <strong>
            Version {v.revision} · {new Date(v.createdAt).toLocaleString()}
          </strong>
          <details>
            <summary>Read version</summary>
            <p className="record-writing">{v.record.body}</p>
          </details>
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setBusy(true);
              void request(path + '/restore', {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify({ revision: record.revision, fromRevision: v.revision }),
              })
                .then(() => {
                  window.dispatchEvent(new Event('in-between:drafts'));
                  setError('Restored into a private draft. Open Drafts & publishing to review it.');
                })
                .catch((e) => setError(e.message))
                .finally(() => setBusy(false));
            }}
          >
            Restore as draft
          </button>
        </div>
      ))}
    </details>
  );
}
