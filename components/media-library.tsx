'use client';
import { useEffect, useState } from 'react';
import { z } from 'zod';
import { request } from '@/lib/api';
const schema = z.object({
  media: z.array(
    z.object({
      id: z.uuid(),
      label: z.string(),
      imageUrl: z.string(),
      siteId: z.string().nullable(),
      uses: z.number().nullable(),
      canRename: z.boolean(),
    }),
  ),
  hasMore: z.boolean(),
});
export function MediaLibrary({
  site,
  onSelect,
}: {
  site?: string;
  onSelect?: (url: string) => void;
}) {
  const [query, setQuery] = useState(''),
    [data, setData] = useState<z.infer<typeof schema> | null>(null),
    [offset, setOffset] = useState(0),
    [error, setError] = useState(''),
    [labels, setLabels] = useState<Record<string, string>>({}),
    [epoch, setEpoch] = useState(0),
    [busy, setBusy] = useState(false);
  useEffect(() => {
    const c = new AbortController(),
      timer = setTimeout(() => {
        void request(
          `admin/media-library?q=${encodeURIComponent(query)}&offset=${offset}${site ? '&site=' + encodeURIComponent(site) : ''}`,
          { signal: c.signal },
        )
          .then((v) => {
            if (!c.signal.aborted) {
              setData(schema.parse(v));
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
  }, [query, offset, site, epoch]);
  return (
    <section>
      <h2>Media library</h2>
      <label>
        Find labelled images
        <input
          type="search"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setOffset(0);
          }}
          maxLength={200}
        />
      </label>
      {error && <p role="alert">{error}</p>}
      <div className="catalogue-results">
        {data?.media.map((m) => (
          <article key={m.id} className="panel">
            <img
              src={m.imageUrl + '?thumb=true'}
              alt={m.label || 'Uploaded image'}
              loading="lazy"
            />
            {m.canRename ? (
              <>
                <label>
                  Image label
                  <input
                    value={labels[m.id] ?? m.label}
                    maxLength={100}
                    onChange={(e) => setLabels({ ...labels, [m.id]: e.target.value })}
                  />
                </label>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setBusy(true);
                    void request('admin/media-library/' + m.id, {
                      method: 'PUT',
                      headers: { 'content-type': 'application/json' },
                      body: JSON.stringify({ label: labels[m.id] ?? m.label }),
                    })
                      .then(() => setEpoch((e) => e + 1))
                      .catch((e) => setError(e.message))
                      .finally(() => setBusy(false));
                  }}
                >
                  Save label
                </button>
              </>
            ) : (
              <p>{m.label || 'Uploaded image'}</p>
            )}
            {m.uses !== null && <small>Referenced by {m.uses} live entries</small>}
            {onSelect ? (
              <button type="button" onClick={() => onSelect(m.imageUrl)}>
                Use this image
              </button>
            ) : (
              <a href={m.imageUrl} target="_blank" rel="noreferrer">
                Open image ↗
              </a>
            )}
          </article>
        ))}
      </div>
      <div className="actions">
        <button
          type="button"
          disabled={!offset}
          onClick={() => setOffset((v) => Math.max(0, v - 50))}
        >
          Previous images
        </button>
        <button type="button" disabled={!data?.hasMore} onClick={() => setOffset((v) => v + 50)}>
          More images
        </button>
      </div>
    </section>
  );
}
