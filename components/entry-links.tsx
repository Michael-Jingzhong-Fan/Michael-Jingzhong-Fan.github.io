'use client';
import { useEffect, useState } from 'react';
import { z } from 'zod';
import { EntryWatch } from './personal-inbox';
import { request } from '@/lib/api';
import type { Resource, AppRecord } from '@/lib/records';
const linkSchema = z.object({
  id: z.uuid(),
  label: z.string(),
  incoming: z.boolean(),
  targetId: z.uuid(),
  resourceId: z.uuid(),
  title: z.string(),
  canRemove: z.boolean(),
});
const candidates = z.object({
  results: z.array(
    z.object({ id: z.uuid(), resourceId: z.uuid(), title: z.string(), source: z.string() }),
  ),
});
export function EntryLinks({ resource, record }: { resource: Resource; record: AppRecord }) {
  const [links, setLinks] = useState<z.infer<typeof linkSchema>[]>([]),
    [query, setQuery] = useState(''),
    [found, setFound] = useState<z.infer<typeof candidates>['results']>([]),
    [label, setLabel] = useState('Related'),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false),
    [epoch, setEpoch] = useState(0),
    [opened, setOpened] = useState(false);
  const path = `sites/${resource.siteId}/resources/${resource.id}/records/${record.id}/links`;
  useEffect(() => {
    if (!opened) return;
    const c = new AbortController();
    void request(path, { signal: c.signal })
      .then((v) => {
        if (!c.signal.aborted) setLinks(z.object({ links: z.array(linkSchema) }).parse(v).links);
      })
      .catch((e) => {
        if (!c.signal.aborted) setError(e.message);
      });
    return () => c.abort();
  }, [path, opened, epoch]);
  async function save(id: string, resourceId: string) {
    setBusy(true);
    setError('');
    try {
      await request(path, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ recordId: id, resourceId, label }),
      });
      setFound([]);
      setEpoch((e) => e + 1);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Link failed');
    } finally {
      setBusy(false);
    }
  }
  return (
    <details onToggle={(e) => setOpened(e.currentTarget.open)}>
      <summary>Connections</summary>
      {opened && <EntryWatch path={path.replace(/\/links$/, '')} />}
      {error && <p role="alert">{error}</p>}
      {links.map((l) => (
        <div className="panel" key={l.id}>
          <small>
            {l.incoming ? 'Linked from' : 'Linked to'} · {l.label}
          </small>
          <a href={`/explore?site=${encodeURIComponent(resource.siteId)}&record=${l.targetId}`}>
            {l.title}
          </a>
          {l.canRemove && (
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setBusy(true);
                void request(path + '/' + l.id, { method: 'DELETE' })
                  .then(() => setEpoch((v) => v + 1))
                  .catch((e) => setError(e.message))
                  .finally(() => setBusy(false));
              }}
            >
              Remove connection
            </button>
          )}
        </div>
      ))}
      {record.canEdit && (
        <>
          <label>
            Connect another entry
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              maxLength={200}
            />
          </label>
          <label>
            Connection label
            <select value={label} onChange={(e) => setLabel(e.target.value)}>
              {[
                'Related',
                'Review of',
                'Inspired by',
                'Uses convention',
                'Next chapter',
                'Part of',
              ].map((v) => (
                <option key={v}>{v}</option>
              ))}
            </select>
          </label>
          <button
            type="button"
            disabled={busy || !query.trim()}
            onClick={() => {
              setBusy(true);
              void request(
                `explore?site=${encodeURIComponent(resource.siteId)}&q=${encodeURIComponent(query)}`,
              )
                .then((v) =>
                  setFound(candidates.parse(v).results.filter((r) => r.id !== record.id)),
                )
                .catch((e) => setError(e.message))
                .finally(() => setBusy(false));
            }}
          >
            Find entry to connect
          </button>
          {found.map((r) => (
            <button
              type="button"
              disabled={busy}
              key={r.id}
              onClick={() => void save(r.id, r.resourceId)}
            >
              {r.title} · {r.source}
            </button>
          ))}
        </>
      )}
    </details>
  );
}
