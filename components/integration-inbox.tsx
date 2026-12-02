'use client';
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { z } from 'zod';
import { safeUrl, text } from '@/lib/contracts';
import { request, mutate } from '@/lib/api';
const eventSchema = z.object({
  id: z.uuid(),
  source: z.string().regex(/^[a-z0-9_-]{1,60}$/),
  externalId: text(1, 200),
  title: text(1, 120),
  body: text(1, 4000),
  url: safeUrl.nullable().refine((u) => u === null || u.startsWith('https://')),
  createdAt: z.iso.datetime({ offset: true }),
  readAt: z.iso.datetime({ offset: true }).nullable(),
});
const inboxSchema = z.object({ enabled: z.boolean(), events: z.array(eventSchema).max(100) });
export function IntegrationInbox() {
  const heading = useId();
  const [data, setData] = useState<z.infer<typeof inboxSchema> | null>(null);
  const [q, setQ] = useState('');
  const [source, setSource] = useState('');
  const [unread, setUnread] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const generation = useRef(0);
  const pending = useRef(false);
  const refresh = useCallback(async (signal?: AbortSignal) => {
    const version = ++generation.current;
    const next = inboxSchema.parse(await request('admin/integrations/events', { signal }));
    if (!signal?.aborted && version === generation.current) setData(next);
  }, []);
  useEffect(() => {
    const abort = new AbortController();
    const version = ++generation.current;
    request('admin/integrations/events', { signal: abort.signal })
      .then((raw) => {
        const next = inboxSchema.parse(raw);
        if (!abort.signal.aborted && version === generation.current) setData(next);
      })
      .catch((e) => {
        if (!abort.signal.aborted && version === generation.current) setError(e.message);
      });
    return () => abort.abort();
  }, [refresh]);
  async function perform(path?: string, method = 'POST') {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError('');
    try {
      if (path) await mutate(path, z.null(), undefined, method);
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not update the inbox');
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }
  const filtered =
    data?.events.filter(
      (e) =>
        (!source || source === e.source) &&
        (!unread || !e.readAt) &&
        q
          .trim()
          .toLowerCase()
          .split(/\s+/)
          .every((w) => `${e.source} ${e.title} ${e.body}`.toLowerCase().includes(w)),
    ) || [];
  return (
    <section className="panel" aria-labelledby={heading}>
      <div className="panel-heading">
        <h2 id={heading}>Your connected-tool inbox</h2>
        <button className="text-button" disabled={busy} onClick={() => void perform()}>
          Refresh inbox
        </button>
      </div>
      <p>
        Private events from productivity tools, build pipelines, calendars and automations. These
        are never broadcast to public subscribers.
      </p>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {!data && !error && <p>Opening the inbox…</p>}
      {data && (
        <>
          {!data.enabled && (
            <p className="notice">
              Ingestion is off. Set INTEGRATION_KEY in the API environment to connect a tool.
            </p>
          )}
          <details>
            <summary>How to connect a tool</summary>
            <p>
              Use an automation or adapter that can send authenticated JSON. This is a generic
              webhook, not a native account connection.
            </p>
            <pre>{`POST /api/integrations/events\nAuthorization: Bearer YOUR_PRIVATE_INTEGRATION_KEY\nContent-Type: application/json\n\n{"source":"my-task-board","externalId":"task-42-done","title":"A finished chapter","body":"The task is complete.","url":"https://example.com/tasks/42"}`}</pre>
            <p className="small">
              Keep the ingest key in the sending tool’s secret settings. Use a stable external ID
              for retries.
            </p>
          </details>
          <p className="small">
            {data.events.filter((e) => !e.readAt).length} unread in the latest {data.events.length}{' '}
            events · refresh for updates
          </p>
          <div className="filters">
            <label>
              Find an update
              <input
                type="search"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                maxLength={200}
              />
            </label>
            <label>
              Event source
              <select value={source} onChange={(e) => setSource(e.target.value)}>
                <option value="">All sources</option>
                {[...new Set([...data.events.map((e) => e.source), source])]
                  .filter(Boolean)
                  .map((s) => (
                    <option key={s}>{s}</option>
                  ))}
              </select>
            </label>
            <label>
              <span>Unread only</span>
              <input
                type="checkbox"
                checked={unread}
                onChange={(e) => setUnread(e.target.checked)}
              />
            </label>
          </div>
          {(q || source || unread) && (
            <button
              className="text-button"
              onClick={() => {
                setQ('');
                setSource('');
                setUnread(false);
              }}
            >
              Clear inbox filters
            </button>
          )}
          {filtered.map((e) => (
            <article className="inbox-event" key={e.id}>
              <div className="eyebrow">
                {e.source}
                {!e.readAt ? ' · NEW' : ''}
              </div>
              <h3>{e.title}</h3>
              <p>{e.body}</p>
              <small>{new Date(e.createdAt).toLocaleString()}</small>
              <div className="actions">
                {e.url && (
                  <a href={e.url} target="_blank" rel="noopener noreferrer" className="text-button">
                    Open source ↗
                  </a>
                )}
                {!e.readAt && (
                  <button
                    className="text-button"
                    disabled={busy}
                    onClick={() => void perform(`admin/integrations/events/${e.id}/read`)}
                  >
                    Mark {e.title} as read
                  </button>
                )}
                <button
                  className="text-button"
                  disabled={busy}
                  onClick={() => void perform(`admin/integrations/events/${e.id}`, 'DELETE')}
                >
                  Dismiss {e.title}
                </button>
              </div>
            </article>
          ))}
          {!filtered.length && (
            <p>
              {data.events.length ? 'No updates match these filters.' : 'Nothing has arrived yet.'}
            </p>
          )}
        </>
      )}
    </section>
  );
}
