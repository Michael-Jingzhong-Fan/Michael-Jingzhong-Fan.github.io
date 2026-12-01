'use client';
import { useEffect, useRef, useState } from 'react';
import { z } from 'zod';
import { request } from '@/lib/api';
import type { Resource } from '@/lib/records';
const item = z.object({ id: z.uuid(), title: z.string(), score: z.number().nullable() });
const indexSchema = z.object({
  revision: z.number().int(),
  ranked: z.array(item).max(20000),
  unranked: z.array(item).max(20000),
  canRank: z.boolean(),
});
export function RelativeRanking({
  resource,
  onSaved,
}: {
  resource: Resource;
  onSaved: () => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Rank entries
      </button>
      {open && <RankingEditor resource={resource} onSaved={onSaved} close={() => setOpen(false)} />}
    </>
  );
}
function RankingEditor({
  resource,
  close,
  onSaved,
}: {
  resource: Resource;
  close: () => void;
  onSaved: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [data, setData] = useState<z.infer<typeof indexSchema> | null>(null),
    [target, setTarget] = useState(''),
    [query, setQuery] = useState(''),
    [reference, setReference] = useState(''),
    [slot, setSlot] = useState(0),
    [bias, setBias] = useState(50),
    [epoch, setEpoch] = useState(0),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [notice, setNotice] = useState(''),
    [dirty, setDirty] = useState(false);
  function positionChanged(value: number) {
    setDirty(true);
    setSlot(value);
  }
  function safeClose() {
    if (busy) return;
    if (dirty && !window.confirm('Discard this unsaved placement?')) return;
    close();
  }
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  useEffect(() => {
    const c = new AbortController();
    void request(`sites/${resource.siteId}/resources/${resource.id}/ranking`, { signal: c.signal })
      .then((v) => {
        if (!c.signal.aborted) setData(indexSchema.parse(v));
      })
      .catch((e) => {
        if (!c.signal.aborted) setError(e.message);
      });
    return () => c.abort();
  }, [resource.id, resource.siteId, epoch]);
  const others = data?.ranked.filter((r) => r.id !== target) || [];
  const index = Math.min(slot, others.length);
  const above = others[index - 1],
    below = others[index];
  function choose(id: string) {
    setTarget(id);
    setDirty(true);
    positionChanged(
      data?.ranked.some((r) => r.id === id)
        ? data.ranked.findIndex((r) => r.id === id)
        : data?.ranked.length || 0,
    );
    setBias(50);
    setError('');
    setNotice('');
  }
  return (
    <dialog
      ref={ref}
      className="activity-dialog"
      aria-label="Relative ranking"
      onCancel={(e) => {
        e.preventDefault();
        safeClose();
      }}
      onClose={close}
    >
      <button type="button" disabled={busy} onClick={safeClose}>
        Close ranking
      </button>
      <h2>{resource.name} · relative index</h2>
      <p>
        Choose an entry, place it between its neighbours, then drag the spacing control towards the
        closer one. Scores use the whole index on a zero-to-five scale; a lone entry starts at 2.5.
      </p>
      {error && <p role="alert">{error}</p>}
      {notice && (
        <p role="status" aria-label="Ranking operation">
          {notice}
        </p>
      )}
      {!data && <p role="status">Loading index…</p>}
      {data && (
        <>
          <label>
            Find an entry
            <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} />
          </label>
          <ul className="ranking-search">
            {[...data.ranked, ...data.unranked]
              .filter((r) => r.title.toLowerCase().includes(query.toLowerCase()))
              .slice(0, 20)
              .map((r) => (
                <li key={r.id}>
                  <button
                    type="button"
                    disabled={!data.canRank || busy}
                    onClick={() => choose(r.id)}
                    aria-pressed={target === r.id}
                  >
                    {r.title} · {r.score === null ? 'Not ranked' : `${r.score}/5`}
                  </button>
                </li>
              ))}
          </ul>
          <small>
            {data.ranked.length} ranked · {data.unranked.length} not ranked. Search covers the
            entire source; up to 20 matches are shown.
          </small>
          {!data.canRank && <p>Only workspace owners and editors can change this shared index.</p>}
          {target && data.canRank && (
            <fieldset disabled={busy} className="form-grid">
              <legend>
                Place {data.ranked.concat(data.unranked).find((r) => r.id === target)?.title}
              </legend>
              <label>
                Position in index
                <input
                  type="range"
                  min={0}
                  max={others.length}
                  value={index}
                  onChange={(e) => {
                    setDirty(true);
                    positionChanged(Number(e.target.value));
                  }}
                />
              </label>
              <output>
                Position {index + 1} of {others.length + 1}
              </output>
              <label>
                Find a reference entry
                <input
                  type="search"
                  value={reference}
                  onChange={(e) => setReference(e.target.value)}
                />
              </label>
              {reference && (
                <ul>
                  {others
                    .map((r, i) => ({ r, i }))
                    .filter(({ r }) => r.title.toLowerCase().includes(reference.toLowerCase()))
                    .slice(0, 10)
                    .map(({ r, i }) => (
                      <li key={r.id}>
                        <button type="button" onClick={() => positionChanged(i)}>
                          Above {r.title}
                        </button>
                        <button type="button" onClick={() => positionChanged(i + 1)}>
                          Below {r.title}
                        </button>
                      </li>
                    ))}
                </ul>
              )}
              <div className="rank-neighbours">
                <strong>Above: {above?.title || 'Top of index'}</strong>
                <label>
                  Relative closeness
                  <input
                    type="range"
                    min={1}
                    max={99}
                    value={bias}
                    disabled={!above || !below || busy}
                    onChange={(e) => {
                      setDirty(true);
                      setBias(Number(e.target.value));
                    }}
                  />
                </label>
                <p>
                  {above && below
                    ? `${100 - bias}% towards ${above.title} · ${bias}% towards ${below.title}`
                    : 'An end position extends the index.'}
                </p>
                <strong>Below: {below?.title || 'Bottom of index'}</strong>
              </div>
              <button
                type="button"
                onClick={() => {
                  setBusy(true);
                  setError('');
                  void request(`admin/sites/${resource.siteId}/resources/${resource.id}/ranking`, {
                    method: 'PUT',
                    headers: { 'content-type': 'application/json' },
                    body: JSON.stringify({
                      revision: data.revision,
                      record: target,
                      above: above?.id ?? null,
                      below: below?.id ?? null,
                      closeness: bias,
                    }),
                  })
                    .then(() => {
                      setDirty(false);
                      setNotice('Index saved. All relative ratings have been recalculated.');
                      setEpoch((v) => v + 1);
                      onSaved();
                    })
                    .catch((e) => setError(e.message))
                    .finally(() => setBusy(false));
                }}
              >
                Save position and ratings
              </button>
              <button
                type="button"
                onClick={() => {
                  if (dirty && !window.confirm('Reload the index and discard this placement?'))
                    return;
                  setDirty(false);
                  setTarget('');
                  setEpoch((v) => v + 1);
                  setError('');
                }}
              >
                Reload index
              </button>
            </fieldset>
          )}
        </>
      )}
    </dialog>
  );
}
