'use client';
import { useEffect, useRef, useState } from 'react';
import { z } from 'zod';
import { request } from '@/lib/api';
import type { Resource } from '@/lib/records';
import { useUnsavedChanges } from './workspace-context';
const item = z.object({ id: z.uuid(), title: z.string(), score: z.number().nullable() });
const indexSchema = z.object({
  revision: z.number().int(),
  ranked: z.array(item).max(20000),
  unranked: z.array(item).max(20000),
  canRank: z.boolean(),
});
type Index = z.infer<typeof indexSchema>;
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
  onSaved,
  close,
}: {
  resource: Resource;
  onSaved: () => void;
  close: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null),
    gap = useRef<HTMLDivElement>(null),
    body = useRef<HTMLDivElement>(null),
    heading = useRef<HTMLHeadingElement>(null);
  const drag = useRef(''),
    touch = useRef<{ id: string; x: number; y: number; moved: boolean } | null>(null);
  const [data, setData] = useState<Index | null>(null),
    [target, setTarget] = useState(''),
    [slot, setSlot] = useState(0),
    [bias, setBias] = useState(50),
    [phase, setPhase] = useState<'list' | 'spacing'>('list'),
    [query, setQuery] = useState(''),
    [limit, setLimit] = useState(100),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [notice, setNotice] = useState(''),
    [epoch, setEpoch] = useState(0),
    [hover, setHover] = useState<number | null>(null);
  const all = data ? [...data.ranked, ...data.unranked] : [],
    chosen = all.find((r) => r.id === target),
    others = data?.ranked.filter((r) => r.id !== target) || [];
  const index = Math.min(slot, others.length),
    above = others[index - 1],
    below = others[index];
  useUnsavedChanges(phase === 'spacing', busy);
  function safeClose() {
    if (!busy && (phase !== 'spacing' || window.confirm('Discard this unsaved placement?')))
      close();
  }
  useEffect(() => {
    const node = ref.current;
    node?.showModal();
    return () => node?.close();
  }, []);
  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
    if (phase === 'spacing') body.current?.scrollTo({ top: 0 });
  }, [phase]);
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
  function place(id: string, position: number) {
    if (!data?.canRank || busy || !all.some((r) => r.id === id)) return;
    setTarget(id);
    setSlot(position);
    setBias(50);
    setPhase('spacing');
    setHover(null);
    setError('');
    setNotice('');
  }
  function drop(id: string, displaySlot: number) {
    // Gaps belong to the displayed index, which already excludes the selected card.
    // A different card dragged directly from the list must also be removed before indexing.
    const old = others.findIndex((r) => r.id === id);
    place(id, displaySlot - (old >= 0 && old < displaySlot ? 1 : 0));
  }
  function card(r: Index['ranked'][number]) {
    return (
      <button
        type="button"
        className="ranking-card"
        key={r.id}
        draggable={!busy && !!data?.canRank}
        disabled={busy || !data?.canRank}
        aria-pressed={target === r.id}
        onClick={() => {
          setTarget(r.id);
          setNotice(`Choose a gap in the ranked list for ${r.title}.`);
        }}
        onDragStart={(e) => {
          drag.current = r.id;
          e.dataTransfer.setData('text/plain', r.id);
          e.dataTransfer.effectAllowed = 'move';
        }}
        onDragEnd={() => {
          drag.current = '';
          setHover(null);
        }}
        onPointerDown={(e) => {
          if (e.pointerType !== 'mouse')
            touch.current = { id: r.id, x: e.clientX, y: e.clientY, moved: false };
        }}
        onPointerMove={(e) => {
          const t = touch.current;
          if (!t) return;
          if (Math.hypot(e.clientX - t.x, e.clientY - t.y) > 8) {
            t.moved = true;
            e.currentTarget.setPointerCapture(e.pointerId);
            const el = document
              .elementFromPoint(e.clientX, e.clientY)
              ?.closest<HTMLElement>('[data-rank-slot]');
            setHover(el ? Number(el.dataset.rankSlot) : null);
          }
        }}
        onPointerUp={(e) => {
          const t = touch.current;
          touch.current = null;
          if (t?.moved) {
            const el = document
              .elementFromPoint(e.clientX, e.clientY)
              ?.closest<HTMLElement>('[data-rank-slot]');
            if (el) drop(t.id, Number(el.dataset.rankSlot));
          }
        }}
        onPointerCancel={() => {
          touch.current = null;
          setHover(null);
        }}
      >
        <span aria-hidden="true">⠿ </span>
        {r.title} · {r.score === null ? 'Not ranked' : `${r.score}/5`}
      </button>
    );
  }
  function insertion(i: number) {
    return (
      <button
        type="button"
        className={'ranking-drop-slot' + (hover === i ? ' is-over' : '')}
        data-rank-slot={i}
        aria-label={`Place selected entry at position ${i + 1}`}
        aria-disabled={!chosen || busy || !data?.canRank}
        onClick={() => {
          if (chosen) place(chosen.id, i);
        }}
        onDragOver={(e) => {
          if (data?.canRank && !busy) {
            e.preventDefault();
            setHover(i);
          }
        }}
        onDragLeave={() => setHover(null)}
        onDrop={(e) => {
          e.preventDefault();
          drop(e.dataTransfer.getData('text/plain') || drag.current, i);
        }}
      >
        <span aria-hidden="true">＋</span>{' '}
        {chosen ? `Place ${chosen.title} here` : 'Drop an entry here'}
      </button>
    );
  }
  function spacing(y: number) {
    if (!above || !below || busy) return;
    const rect = gap.current?.getBoundingClientRect();
    if (rect) setBias(Math.max(1, Math.min(99, Math.round(((y - rect.top) / rect.height) * 100))));
  }
  async function save() {
    if (!data || !target || phase !== 'spacing' || busy) return;
    setBusy(true);
    setError('');
    try {
      await request(`admin/sites/${resource.siteId}/resources/${resource.id}/ranking`, {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          revision: data.revision,
          record: target,
          above: above?.id ?? null,
          below: below?.id ?? null,
          closeness: bias,
        }),
      });
      setNotice('Index saved. All relative ratings have been recalculated.');
      setTarget('');
      setPhase('list');
      setEpoch((v) => v + 1);
      onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Placement could not save');
    } finally {
      setBusy(false);
    }
  }
  return (
    <dialog
      ref={ref}
      className="ranking-dialog"
      aria-label="Relative ranking"
      onCancel={(e) => {
        e.preventDefault();
        safeClose();
      }}
    >
      <header className="dialog-toolbar">
        <h2 ref={heading} tabIndex={-1}>
          {phase === 'list' ? `${resource.name} · ranked list` : 'How close does it belong?'}
        </h2>
        <button type="button" disabled={busy} onClick={safeClose}>
          Close ranking
        </button>
      </header>
      <div className="ranking-body" ref={body}>
        {notice && (
          <p role="status" aria-label="Ranking operation">
            {notice}
          </p>
        )}
        {!data && <p role="status">Loading index…</p>}
        {data && phase === 'list' && (
          <>
            <p>
              1. Drag an entry into a gap in your ranked list. 2. Place its card closer to the upper
              or lower neighbour. You can also select an entry, then click a gap.
            </p>
            {!data.canRank && <p>Only owners and editors can change this shared index.</p>}
            <div className="ranking-workspace">
              <aside>
                <h3>Entries to place</h3>
                <label>
                  Find an entry
                  <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} />
                </label>
                <div className="ranking-candidates">
                  {all
                    .filter((r) => r.title.toLowerCase().includes(query.toLowerCase()))
                    .slice(0, 50)
                    .map(card)}
                </div>
                {!all.length && <p>Add an entry to this section before ranking it.</p>}
                <small>
                  {data.ranked.length} ranked · {data.unranked.length} not ranked. Search all
                  entries; up to 50 matches are shown.
                </small>
              </aside>
              <section aria-label="Ranked order">
                <h3>Your ranked list</h3>
                <small>Best at the top</small>
                {insertion(0)}
                <ol className="ranking-order">
                  {others.slice(0, limit).map((r, i) => (
                    <li key={r.id}>
                      <div className="ranking-order-entry">
                        <span>{i + 1}.</span>
                        {card(r)}
                      </div>
                      {insertion(i + 1)}
                    </li>
                  ))}
                </ol>
                {others.length > limit && (
                  <button type="button" onClick={() => setLimit((v) => v + 100)}>
                    Show next 100 ranked entries
                  </button>
                )}
              </section>
            </div>
          </>
        )}
        {data && phase === 'spacing' && chosen && (
          <section className="ranking-spacing" aria-label="Adjust placement">
            <p>
              Drag <strong>{chosen.title}</strong> towards the neighbouring entry it is closer to.
              The gap between its neighbours determines the relative rating.
            </p>
            <div className="ranking-neighbour">
              Above: <strong>{above?.title || 'Top of index'}</strong>
            </div>
            <div
              className="ranking-gap"
              ref={gap}
              onPointerDown={(e) => {
                if (above && below) {
                  e.currentTarget.setPointerCapture(e.pointerId);
                  spacing(e.clientY);
                }
              }}
              onPointerMove={(e) => {
                if (e.buttons === 1) spacing(e.clientY);
              }}
            >
              <div
                className="ranking-position-card"
                style={{ top: above && below ? `${bias}%` : '50%' }}
                role="slider"
                aria-label="Relative closeness"
                aria-valuemin={1}
                aria-valuemax={99}
                aria-valuenow={bias}
                aria-valuetext={
                  above && below
                    ? `${100 - bias}% towards ${above.title}, ${bias}% towards ${below.title}`
                    : 'An end position extends the index'
                }
                aria-disabled={!above || !below || busy}
                tabIndex={0}
                onKeyDown={(e) => {
                  if (!above || !below || busy) return;
                  const step = e.shiftKey ? 10 : 1;
                  const next =
                    e.key === 'ArrowUp'
                      ? bias - step
                      : e.key === 'ArrowDown'
                        ? bias + step
                        : e.key === 'Home'
                          ? 1
                          : e.key === 'End'
                            ? 99
                            : null;
                  if (next !== null) {
                    e.preventDefault();
                    setBias(Math.max(1, Math.min(99, next)));
                  }
                }}
              >
                ⠿ {chosen.title}
              </div>
            </div>
            <div className="ranking-neighbour">
              Below: <strong>{below?.title || 'Bottom of index'}</strong>
            </div>
            <p aria-live="polite">
              {above && below
                ? `${100 - bias}% towards ${above.title} · ${bias}% towards ${below.title}`
                : 'This is an end position; save to extend the index.'}
            </p>
            <small>
              Keyboard: focus the card and use ↑ / ↓ to adjust, or Shift + arrow for larger steps.
            </small>
          </section>
        )}
      </div>
      <footer className="dialog-actions">
        {error && (
          <p role="alert">{error} Reload the index before retrying if another editor changed it.</p>
        )}
        <button
          type="button"
          disabled={busy || phase !== 'spacing'}
          onClick={() => setPhase('list')}
        >
          Change position
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            if (phase === 'spacing' && !window.confirm('Discard this placement and reload?'))
              return;
            setPhase('list');
            setTarget('');
            setEpoch((v) => v + 1);
            setError('');
          }}
        >
          Reload index
        </button>
        <button
          type="button"
          className="button gold"
          disabled={!data?.canRank || busy || phase !== 'spacing'}
          onClick={() => void save()}
        >
          {busy ? 'Saving…' : 'Save position and ratings'}
        </button>
      </footer>
    </dialog>
  );
}
