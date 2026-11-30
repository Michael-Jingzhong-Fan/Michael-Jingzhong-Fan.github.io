'use client';
import { useEffect, useState } from 'react';
import { z } from 'zod';
import { request, download, ApiError } from '@/lib/api';
import Link from 'next/link';
import {
  appRecord,
  resourceSchema,
  resourcePresets,
  recordViews,
  validateRecord,
  type Resource,
  type RecordInput,
  type AppRecord,
} from '@/lib/records';
import { uploadImage, uploadAudio, uploadVideo } from '@/lib/media-upload';
import type { ModuleSettings } from '@/lib/site-modules';
import { siteBase, siteHref } from '@/lib/site-links';
const resultSchema = z.object({
  resource: resourceSchema,
  records: z.array(appRecord),
  total: z.number(),
  canCreate: z.boolean(),
  canManage: z.boolean(),
});
type Result = z.infer<typeof resultSchema>;
export function ResourceSetup({
  siteId,
  value,
  onChange,
}: {
  siteId: string;
  value: ModuleSettings;
  onChange: (v: ModuleSettings) => void;
}) {
  const [resources, setResources] = useState<Resource[]>([]),
    [preset, setPreset] = useState('notes'),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false),
    [reload, setReload] = useState(0);
  useEffect(() => {
    const c = new AbortController();
    void request(`admin/sites/${siteId}/resources`, { signal: c.signal })
      .then((v) =>
        setResources(z.object({ resources: z.array(resourceSchema) }).parse(v).resources),
      )
      .catch((e) => {
        if (!c.signal.aborted) setError(e.message);
      });
    return () => c.abort();
  }, [siteId, reload]);
  return (
    <div className="form-grid">
      <label>
        Data source
        <select
          value={value.resourceId || ''}
          onChange={(e) => {
            const next = { ...value };
            if (e.target.value) next.resourceId = e.target.value;
            else delete next.resourceId;
            onChange(next);
          }}
        >
          <option value="">Choose or create data</option>
          {resources.map((r) => (
            <option key={r.id} value={r.id}>
              {r.name}
            </option>
          ))}
        </select>
      </label>
      <label>
        Show as
        <select
          value={value.recordView || 'cards'}
          onChange={(e) =>
            onChange({ ...value, recordView: e.target.value as (typeof recordViews)[number] })
          }
        >
          {recordViews.map((v) => (
            <option key={v}>{v}</option>
          ))}
        </select>
      </label>
      <details>
        <summary>Create a data source</summary>
        <label>
          Starting point
          <select value={preset} onChange={(e) => setPreset(e.target.value)}>
            {resourcePresets.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            setBusy(true);
            setError('');
            const p = resourcePresets.find((p) => p.id === preset)!;
            void request(`admin/sites/${siteId}/resources`, {
              method: 'POST',
              headers: { 'content-type': 'application/json' },
              body: JSON.stringify(p.definition),
            })
              .then((v) => {
                const r = resourceSchema.parse(v);
                onChange({ ...value, resourceId: r.id, recordView: p.view });
                setReload((v) => v + 1);
              })
              .catch((e) => setError(e.message))
              .finally(() => setBusy(false));
          }}
        >
          Create and connect data
        </button>
      </details>
      <small>
        Records are saved independently of page designs. Everyone in a code preview uses its
        isolated test database.
      </small>
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
export function RecordForm({
  resource,
  initial,
  onSave,
  onCancel,
  busy,
  error,
  editing = false,
}: {
  resource: Resource;
  initial: RecordInput;
  onSave: (v: RecordInput) => void;
  onCancel: () => void;
  busy: boolean;
  error: string;
  editing?: boolean;
}) {
  const [draft, setDraft] = useState(initial),
    [localError, setLocalError] = useState(''),
    [uploading, setUploading] = useState(false);
  function value(id: string, v: string | number | boolean) {
    setDraft((d) => ({ ...d, values: { ...d.values, [id]: v } }));
  }
  return (
    <form
      className="panel form-grid record-editor"
      aria-label="Record editor"
      onSubmit={(e) => {
        e.preventDefault();
        try {
          setLocalError('');
          onSave(validateRecord(resource, draft));
        } catch (e) {
          setLocalError(e instanceof Error ? e.message : 'Invalid record');
        }
      }}
    >
      <h3>{editing ? 'Edit entry' : 'Add entry'}</h3>
      <fieldset disabled={busy || uploading}>
        <label>
          Title
          <input
            value={draft.title}
            maxLength={180}
            required
            onChange={(e) => setDraft((d) => ({ ...d, title: e.target.value }))}
          />
        </label>
        <label>
          Writing
          <textarea
            value={draft.body}
            maxLength={20000}
            rows={4}
            onChange={(e) => setDraft((d) => ({ ...d, body: e.target.value }))}
          />
        </label>
        {resource.fields.map((f) => (
          <label key={f.id}>
            {f.label}
            {f.required ? ' *' : ''}
            {f.type === 'boolean' ? (
              <input
                type="checkbox"
                checked={draft.values[f.id] === true}
                onChange={(e) => value(f.id, e.target.checked)}
              />
            ) : f.type === 'select' ? (
              <select
                value={String(draft.values[f.id] ?? '')}
                required={f.required}
                onChange={(e) => value(f.id, e.target.value)}
              >
                <option value="">Choose</option>
                {f.options?.map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </select>
            ) : ['image', 'audio', 'video'].includes(f.type) ? (
              <>
                <input
                  type="file"
                  aria-label={f.label}
                  accept={
                    f.type === 'image'
                      ? 'image/jpeg,image/png,image/webp'
                      : f.type === 'video'
                        ? 'video/mp4,video/webm'
                        : 'audio/mpeg,audio/ogg,audio/wav,audio/mp4,.mp3,.ogg,.wav,.m4a'
                  }
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    setUploading(true);
                    setLocalError('');
                    void (
                      f.type === 'image'
                        ? uploadImage(file, resource.siteId, resource.id)
                        : f.type === 'video'
                          ? uploadVideo(file, resource.siteId, resource.id)
                          : uploadAudio(file, resource.siteId, resource.id)
                    )
                      .then((url) => value(f.id, url))
                      .catch((e) => setLocalError(e.message))
                      .finally(() => setUploading(false));
                  }}
                />
                {draft.values[f.id] && (
                  <>
                    <small>Uploaded asset attached</small>
                    <button type="button" onClick={() => value(f.id, '')}>
                      Remove attachment
                    </button>
                  </>
                )}
              </>
            ) : f.type === 'longtext' ? (
              <textarea
                maxLength={5000}
                value={String(draft.values[f.id] ?? '')}
                required={f.required}
                onChange={(e) => value(f.id, e.target.value)}
              />
            ) : (
              <input
                type={f.type === 'number' ? 'number' : f.type === 'date' ? 'date' : 'text'}
                step={f.type === 'number' ? 'any' : undefined}
                maxLength={5000}
                value={String(draft.values[f.id] ?? '')}
                required={f.required}
                onChange={(e) =>
                  value(
                    f.id,
                    f.type === 'number' && e.target.value !== ''
                      ? Number(e.target.value)
                      : e.target.value,
                  )
                }
              />
            )}
          </label>
        ))}
        <div className="actions">
          <button className="button gold" type="submit">
            {busy ? 'Saving…' : 'Save entry'}
          </button>
          <button type="button" onClick={onCancel}>
            Cancel
          </button>
        </div>
      </fieldset>
      {(error || localError) && <p role="alert">{error || localError}</p>}
    </form>
  );
}
export function RecordView({
  siteId,
  resourceId,
  view = 'cards',
  title,
  base,
  layout = 'grid',
}: {
  siteId: string;
  resourceId?: string;
  view?: (typeof recordViews)[number];
  title?: string;
  base?: string;
  layout?: 'grid' | 'list';
}) {
  const [data, setData] = useState<Result | null>(null),
    [error, setError] = useState(''),
    [loadError, setLoadError] = useState(''),
    [needsSignIn, setNeedsSignIn] = useState(false),
    [query, setQuery] = useState(''),
    [offset, setOffset] = useState(0),
    [epoch, setEpoch] = useState(0),
    [busy, setBusy] = useState(false),
    [form, setForm] = useState<{ initial: RecordInput; record?: AppRecord } | null>(null),
    [profile, setProfile] = useState(0),
    [message, setMessage] = useState(''),
    [month, setMonth] = useState(() => new Date().toISOString().slice(0, 7));
  const path = `admin/sites/${siteId}/resources/${resourceId}`;
  useEffect(() => {
    if (!resourceId) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      void request(
        `sites/${siteId}/resources/${resourceId}?q=${encodeURIComponent(query)}&offset=${offset}&limit=50`,
        { signal: controller.signal },
      )
        .then((v) => {
          if (!controller.signal.aborted) {
            setData(resultSchema.parse(v));
            setLoadError('');
            setNeedsSignIn(false);
          }
        })
        .catch((e) => {
          if (!controller.signal.aborted) {
            setLoadError(e.message);
            setNeedsSignIn(e instanceof ApiError && e.status === 401);
          }
        });
    }, 150);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [siteId, resourceId, query, offset, epoch]);
  useEffect(() => {
    if (view !== 'chat' || form) return;
    const timer = setInterval(() => {
      if (!document.hidden) setEpoch((v) => v + 1);
    }, 5000);
    return () => clearInterval(timer);
  }, [view, form]);
  async function save(input: RecordInput) {
    setBusy(true);
    setError('');
    try {
      await request(path + '/records' + (form?.record ? '/' + form.record.id : ''), {
        method: form?.record ? 'PUT' : 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(
          form?.record ? { revision: form.record.revision, record: input } : input,
        ),
      });
      setForm(null);
      setOffset(0);
      setEpoch((v) => v + 1);
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Save failed');
      return false;
    } finally {
      setBusy(false);
    }
  }
  async function move(record: AppRecord, field: string, stage: string) {
    setBusy(true);
    setError('');
    try {
      await request(path + '/records/' + record.id, {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          revision: record.revision,
          record: {
            title: record.title,
            body: record.body,
            sourceUrl: record.sourceUrl,
            values: { ...record.values, [field]: stage },
          },
        }),
      });
      setEpoch((v) => v + 1);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Move failed');
    } finally {
      setBusy(false);
    }
  }
  if (!resourceId)
    return (
      <section className="container panel">
        <h2>{title || 'Live application'}</h2>
        <p>Connect a data source in Configure to activate this module.</p>
      </section>
    );
  if (!data || data.resource.id !== resourceId)
    return (
      <section className="container panel">
        <h2>{title || 'Live application'}</h2>
        <p role={error || loadError ? 'alert' : 'status'}>
          {error || loadError || 'Loading records…'}
        </p>
        {needsSignIn && (
          <Link className="button gold" href="/studio/account">
            Sign in
          </Link>
        )}
      </section>
    );
  const resource = data.resource,
    records = data.records,
    stageField = resource.fields.find((f) => f.type === 'select'),
    dateField = resource.fields.find((f) => f.type === 'date');
  const body = (r: AppRecord) => {
    const cover = resource.fields.find((f) => f.type === 'image' && r.values[f.id]);
    const audio = resource.fields.find((f) => f.type === 'audio' && r.values[f.id]);
    const video = resource.fields.find((f) => f.type === 'video' && r.values[f.id]);
    const rating = r.values.rating;
    return (
      <>
        {cover && !video && <img src={String(r.values[cover.id])} alt={r.title} loading="lazy" />}
        {video && (
          <video
            controls
            preload="metadata"
            playsInline
            src={String(r.values[video.id])}
            poster={cover ? String(r.values[cover.id]) : undefined}
          />
        )}
        <div className="record-card-content">
          <small>{r.author}</small>
          {view === 'chat' && (
            <time dateTime={r.createdAt}>{new Date(r.createdAt).toLocaleString()}</time>
          )}
          {view !== 'chat' && <h3>{r.title}</h3>}
          {typeof rating === 'number' && (
            <p aria-label={`Rating ${rating} out of five`}>
              {'★'.repeat(Math.round(Math.max(0, Math.min(5, rating))))} {rating}/5
            </p>
          )}
          <p className="record-writing">{r.body}</p>
          {audio && <audio controls preload="none" src={String(r.values[audio.id])} />}
          <dl>
            {resource.fields
              .filter(
                (f) =>
                  !['image', 'audio', 'video'].includes(f.type) &&
                  f.id !== 'rating' &&
                  r.values[f.id] !== undefined &&
                  r.values[f.id] !== '',
              )
              .map((f) => (
                <div key={f.id}>
                  <dt>{f.label}</dt>
                  <dd>
                    {f.type === 'url' ? (
                      <a
                        href={siteHref(base ?? siteBase(siteId), String(r.values[f.id]))}
                        target="_blank"
                        rel="noreferrer"
                      >
                        Open link ↗
                      </a>
                    ) : (
                      String(r.values[f.id])
                    )}
                  </dd>
                </div>
              ))}
          </dl>
          {r.sourceUrl && (
            <a href={r.sourceUrl} target="_blank" rel="noreferrer">
              Original source ↗
            </a>
          )}
          {r.canEdit && (
            <div className="actions">
              <button
                disabled={busy}
                type="button"
                aria-label={'Edit ' + r.title}
                onClick={() => {
                  setError('');
                  setForm({
                    record: r,
                    initial: {
                      title: r.title,
                      body: r.body,
                      values: r.values,
                      sourceUrl: r.sourceUrl,
                    },
                  });
                }}
              >
                Edit
              </button>
              <button
                disabled={busy}
                type="button"
                aria-label={'Delete ' + r.title}
                onClick={() => {
                  if (!window.confirm(`Delete “${r.title}”?`)) return;
                  setBusy(true);
                  void request(path + `/records/${r.id}?revision=${r.revision}`, {
                    method: 'DELETE',
                  })
                    .then(() => setEpoch((v) => v + 1))
                    .catch((e) => setError(e.message))
                    .finally(() => setBusy(false));
                }}
              >
                Delete
              </button>
            </div>
          )}
        </div>
      </>
    );
  };
  function card(r: AppRecord) {
    return (
      <article className="panel record-card" key={r.id}>
        {body(r)}
      </article>
    );
  }
  return (
    <section
      className={`container live-records view-${view} layout-${layout}`}
      aria-label={title || resource.name}
    >
      <header className="records-heading">
        <div>
          <small>
            {resource.read === 'public' ? 'PUBLIC DATA' : 'WORKSPACE DATA'}
            {resource.scope === 'own' ? ' · PERSONAL RECORDS' : ''}
          </small>
          <h2>{title || resource.name}</h2>
          <p>{resource.description}</p>
        </div>
        <div className="actions">
          <button onClick={() => setEpoch((v) => v + 1)}>Refresh records</button>
          {data.canCreate && (
            <button
              className="button gold"
              disabled={busy || !!form}
              onClick={() => {
                setError('');
                setForm({ initial: { title: '', body: '', values: {} } });
              }}
            >
              Add entry
            </button>
          )}
          <button
            onClick={() =>
              download(resource.name + '-page.json', {
                resource,
                records: records.map(({ canEdit: _canEdit, ...r }) => {
                  void _canEdit;
                  return r;
                }),
              })
            }
          >
            Export this page
          </button>
        </div>
      </header>
      <label>
        Search records
        <input
          type="search"
          value={query}
          maxLength={200}
          onChange={(e) => {
            setQuery(e.target.value);
            setOffset(0);
            setProfile(0);
          }}
        />
      </label>
      {(error || loadError) && <p role="alert">{error || loadError}</p>}
      {form && (
        <RecordForm
          key={form.record?.id || 'new'}
          resource={resource}
          editing={!!form.record}
          initial={form.initial}
          onSave={(v) => void save(v)}
          onCancel={() => {
            if (window.confirm('Discard these unsaved entry edits?')) setForm(null);
          }}
          busy={busy}
          error={error}
        />
      )}
      {view === 'chat' && data.canCreate && !form && !resource.fields.some((f) => f.required) && (
        <form
          className="panel form-grid chat-composer"
          onSubmit={(e) => {
            e.preventDefault();
            if (!message.trim()) return;
            void save({
              title: Array.from(message.trim()).slice(0, 80).join(''),
              body: message.trim(),
              values: {},
            }).then((ok) => {
              if (ok) setMessage('');
            });
          }}
        >
          <label>
            Message
            <textarea
              value={message}
              maxLength={5000}
              required
              disabled={busy}
              onChange={(e) => setMessage(e.target.value)}
            />
          </label>
          <small>
            {resource.read === 'public'
              ? 'Messages in this source are public when it is published.'
              : 'Messages are visible to the invited members who can read this source.'}
          </small>
          <button className="button gold" disabled={busy || !message.trim()}>
            Send message
          </button>
        </form>
      )}
      {view === 'table' ? (
        <div className="sheet-scroll">
          <table>
            <thead>
              <tr>
                <th>Title</th>
                {resource.fields.map((f) => (
                  <th key={f.id}>{f.label}</th>
                ))}
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {records.map((r) => (
                <tr key={r.id}>
                  <th>{r.title}</th>
                  {resource.fields.map((f) => (
                    <td key={f.id}>
                      {f.type === 'image' && r.values[f.id] ? (
                        <img
                          className="record-table-image"
                          alt={r.title}
                          src={String(r.values[f.id])}
                        />
                      ) : (
                        String(r.values[f.id] ?? '')
                      )}
                    </td>
                  ))}
                  <td>
                    {r.canEdit && (
                      <button
                        onClick={() => {
                          setError('');
                          setForm({
                            record: r,
                            initial: {
                              title: r.title,
                              body: r.body,
                              values: r.values,
                              sourceUrl: r.sourceUrl,
                            },
                          });
                        }}
                      >
                        Edit {r.title}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : view === 'board' && stageField ? (
        <div className="record-board">
          {[...(stageField.options || []), ''].map((stage) => (
            <section
              className="record-lane"
              key={stage}
              aria-label={stage || 'Unassigned'}
              onDragOver={(e) => {
                if (!busy) e.preventDefault();
              }}
              onDrop={(e) => {
                e.preventDefault();
                const id = e.dataTransfer.getData('application/x-in-between-record');
                const r = records.find((r) => r.id === id);
                if (r?.canEdit && !busy) void move(r, stageField.id, stage);
              }}
            >
              <h3>{stage || 'Unassigned'}</h3>
              <div className="record-lane-items">
                {records
                  .filter((r) => String(r.values[stageField.id] || '') === stage)
                  .map((r) => (
                    <div
                      className="board-entry"
                      draggable={r.canEdit && !busy}
                      onDragStart={(e) =>
                        e.dataTransfer.setData('application/x-in-between-record', r.id)
                      }
                      key={r.id}
                    >
                      {card(r)}
                      {r.canEdit && (
                        <label>
                          Move {r.title}
                          <select
                            disabled={busy}
                            value={String(r.values[stageField.id] || '')}
                            onChange={(e) => void move(r, stageField.id, e.target.value)}
                          >
                            <option value="">Unassigned</option>
                            {stageField.options?.map((v) => (
                              <option key={v}>{v}</option>
                            ))}
                          </select>
                        </label>
                      )}
                    </div>
                  ))}
              </div>
            </section>
          ))}
        </div>
      ) : view === 'calendar' && dateField ? (
        <>
          <label>
            Month
            <input type="month" value={month} onChange={(e) => setMonth(e.target.value)} />
          </label>
          <div className="record-calendar">
            {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((day) => (
              <strong key={day}>{day}</strong>
            ))}
            {Array.from({ length: new Date(month + '-01T00:00:00Z').getUTCDay() || 0 }, (_, i) => (
              <div key={'empty-' + i} />
            ))}
            {Array.from({ length: 31 }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`)
              .filter((date) => z.iso.date().safeParse(date).success)
              .map((date) => (
                <section key={date}>
                  <time>{date.slice(-2)}</time>
                  {records.filter((r) => r.values[dateField.id] === date).map(card)}
                </section>
              ))}
          </div>
        </>
      ) : view === 'profiles' ? (
        <>
          <div className="profile-deck">
            {records.length > 0 && card(records[Math.min(profile, records.length - 1)])}
          </div>
          <div className="actions">
            <button disabled={profile === 0} onClick={() => setProfile((i) => Math.max(0, i - 1))}>
              Previous profile
            </button>
            <button
              disabled={profile >= records.length - 1}
              onClick={() => setProfile((i) => i + 1)}
            >
              Next profile
            </button>
          </div>
        </>
      ) : (
        <div className="record-results">
          {(view === 'chat' ? [...records].reverse() : records).map(card)}
        </div>
      )}
      {!records.length && <p>No entries yet.</p>}
      {view === 'board' && !stageField && <p>Add a choice field to use board lanes.</p>}
      {view === 'calendar' && !dateField && <p>Add a date field to use a calendar.</p>}
      <div className="records-pagination">
        <span>
          {data.total ? offset + 1 : 0}–{Math.min(offset + records.length, data.total)} of{' '}
          {data.total} entries
        </span>
        <button
          disabled={offset === 0}
          onClick={() => {
            setOffset((v) => Math.max(0, v - 50));
            setProfile(0);
          }}
        >
          Previous entries
        </button>
        <button
          disabled={offset + records.length >= data.total}
          onClick={() => {
            setOffset((v) => v + 50);
            setProfile(0);
          }}
        >
          Next entries
        </button>
      </div>
    </section>
  );
}
