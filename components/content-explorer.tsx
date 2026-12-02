'use client';
import { useEffect, useState } from 'react';
import { z } from 'zod';
import Link from 'next/link';
import { request } from '@/lib/api';
import { appRecord, resourceSchema } from '@/lib/records';
import { RecordCard } from './record-card';
import { siteBase } from '@/lib/site-links';
const response = z.object({
  results: z.array(
    z.object({
      id: z.uuid(),
      siteId: z.string(),
      resourceId: z.uuid(),
      title: z.string(),
      source: z.string(),
      resource: resourceSchema,
      record: appRecord,
    }),
  ),
  pages: z.array(
    z.object({
      siteId: z.string(),
      title: z.string(),
      path: z.string(),
      preview: z.boolean().default(false),
    }),
  ),
  legacy: z
    .array(z.object({ title: z.string(), summary: z.string().nullable(), href: z.string() }))
    .default([]),
});
export function ContentExplorer({
  initialQuery = '',
  site,
  compact = false,
  onClose,
  record,
}: {
  initialQuery?: string;
  site?: string;
  compact?: boolean;
  onClose?: () => void;
  record?: string;
}) {
  const [query, setQuery] = useState(initialQuery),
    [data, setData] = useState<z.infer<typeof response> | null>(null),
    [error, setError] = useState('');
  useEffect(() => {
    const c = new AbortController();
    const timer = setTimeout(() => {
      void request(
        `explore?q=${encodeURIComponent(query)}${site ? '&site=' + encodeURIComponent(site) : ''}${record ? '&record=' + encodeURIComponent(record) : ''}`,
        { signal: c.signal },
      )
        .then((v) => {
          if (!c.signal.aborted) {
            setData(response.parse(v));
            setError('');
          }
        })
        .catch((e) => {
          if (!c.signal.aborted) setError(e.message);
        });
    }, 200);
    return () => {
      clearTimeout(timer);
      c.abort();
    };
  }, [query, site, record]);
  return (
    <section className="content-explorer">
      <label>
        Search pages and entries
        <input
          type="search"
          maxLength={200}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="A film, memory, problem, recipe…"
        />
      </label>
      {error && <p role="alert">{error}</p>}
      {data && (
        <>
          <div className="actions">
            {data.pages.map((p) => (
              <Link
                onClick={onClose}
                key={p.siteId + p.path}
                href={siteBase(p.siteId, p.preview) + (p.path === '/' ? '/' : p.path)}
              >
                {p.title} ↗
              </Link>
            ))}
          </div>
          {data.legacy.map((r) => (
            <article className="panel" key={r.href}>
              <Link href={r.href} onClick={onClose}>
                {r.title} ↗
              </Link>
              {!compact && <p>{r.summary}</p>}
            </article>
          ))}
          {!data.results.length && !data.legacy.length && (
            <p>No visible entries match this search.</p>
          )}
          {data.results.map((r) =>
            compact ? (
              <Link
                onClick={onClose}
                href={`/explore?site=${encodeURIComponent(r.siteId)}&record=${r.id}`}
                key={r.id}
              >
                {r.title} · {r.source} ↗
              </Link>
            ) : (
              <div key={r.id}>
                <small>
                  {r.siteId} · {r.source}
                </small>
                <RecordCard
                  resource={r.resource}
                  record={{ ...r.record, canEdit: false }}
                  view="cards"
                  base={'/sites/' + r.siteId}
                  busy={false}
                  onEdit={() => {}}
                  onDelete={() => {}}
                />
              </div>
            ),
          )}
          <small>
            Up to 50 visible entries and pages are shown. Private drafts are available only in their
            authoring workspace.
          </small>
        </>
      )}
    </section>
  );
}
