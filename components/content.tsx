'use client';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { ArrowUpRight, X, Grid2X2, List } from 'lucide-react';
import type { Entry, Memory } from '@/lib/contracts';
import { categories, memoryCategories, filterEntries, formatDate } from '@/lib/contracts';
import { Art } from './art';
import { SaveButton } from './reading';
export function EntryCard({ entry: e }: { entry: Entry }) {
  return (
    <article className="entry-card">
      <Link href={`/journal/${e.slug}`} aria-label={`Read ${e.title}`}>
        {e.imageUrl ? (
          <img className="entry-cover" src={`${e.imageUrl}?thumb=true`} alt="" loading="lazy" />
        ) : (
          <Art kind={e.art} />
        )}
      </Link>
      <div className="entry-meta">
        <span>{e.category}</span>
        <span>{e.minutes} MIN READ</span>
      </div>
      <h3>
        <Link href={`/journal/${e.slug}`}>{e.title}</Link>
      </h3>
      <p>{e.excerpt}</p>
      <div className="entry-footer">
        <small>
          {formatDate(e.date)}
          {e.sample ? ' · SAMPLE' : ''}
        </small>
        <SaveButton slug={e.slug} />
      </div>
    </article>
  );
}
export function JournalBrowser({ entries }: { entries: Entry[] }) {
  const [q, setQ] = useState('');
  const [category, setCategory] = useState('');
  const [list, setList] = useState(false);
  const filtered = filterEntries(entries, q, category);
  return (
    <>
      <div className="browser-toolbar">
        <div className="pills">
          {['', ...categories].map((c) => (
            <button key={c} aria-pressed={category === c} onClick={() => setCategory(c)}>
              {c || 'Everything'}
            </button>
          ))}
        </div>
        <div className="browser-tools">
          <label className="sr-only" htmlFor="filter-journal">
            Filter journal entries
          </label>
          <input
            id="filter-journal"
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Find a thread…"
          />
          <button
            className="icon-button"
            aria-label={list ? 'Grid view' : 'List view'}
            onClick={() => setList(!list)}
          >
            {list ? <Grid2X2 size={18} /> : <List size={18} />}
          </button>
        </div>
      </div>
      <p className="eyebrow result-count">{filtered.length} ENTRIES · FOLLOW YOUR CURIOSITY</p>
      <div className={list ? 'entries-grid journal-list' : 'entries-grid'}>
        {filtered.map((e) => (
          <EntryCard key={e.slug} entry={e} />
        ))}
      </div>
      {!filtered.length && (
        <div className="empty">
          <h2>No threads found.</h2>
          <p>Try another word or category.</p>
        </div>
      )}
    </>
  );
}
export function MemoryDialog({
  memory,
  close,
  link = true,
}: {
  memory: Memory | null;
  close: () => void;
  link?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (memory && !ref.current?.open) ref.current?.showModal();
    if (!memory) ref.current?.close();
  }, [memory]);
  return (
    <dialog
      ref={ref}
      className="memory-dialog"
      aria-label={memory ? `Memory: ${memory.title}` : 'Memory'}
      onCancel={close}
      onClose={close}
      onClick={(e) => {
        if (e.currentTarget === e.target) close();
      }}
    >
      {memory && (
        <>
          <button
            className="icon-button dialog-close"
            aria-label="Close memory"
            onClick={() => {
              ref.current?.close();
              close();
            }}
          >
            <X />
          </button>
          {memory.imageUrl ? (
            <img src={memory.imageUrl} alt={memory.title} />
          ) : (
            <Art kind={memory.art} />
          )}
          <div className="dialog-copy">
            <div className="eyebrow">
              {memory.category}
              {memory.sample ? ' · SAMPLE MEMORY' : ''}
            </div>
            <h2>{memory.title}</h2>
            <p>{memory.note}</p>
            {link && (
              <Link
                href={`/memories/${memory.id}`}
                onClick={() => {
                  ref.current?.close();
                  close();
                }}
              >
                Open memory page ↗
              </Link>
            )}
          </div>
        </>
      )}
    </dialog>
  );
}
export function CollectionBrowser({ memories }: { memories: Memory[] }) {
  const [category, setCategory] = useState('');
  const [selected, setSelected] = useState<Memory | null>(null);
  const filtered = memories.filter((m) => !category || m.category === category);
  return (
    <>
      <div className="pills">
        {['', ...memoryCategories].map((c) => (
          <button aria-pressed={category === c} key={c} onClick={() => setCategory(c)}>
            {c || 'All keepsakes'}
          </button>
        ))}
      </div>
      <div className="memories-grid">
        {filtered.map((m) => (
          <button key={m.id} className="memory-card" onClick={() => setSelected(m)}>
            {m.imageUrl ? (
              <img src={`${m.imageUrl}?thumb=true`} alt="" loading="lazy" />
            ) : (
              <Art kind={m.art} />
            )}
            <span className="eyebrow">
              {m.mark} / {m.category}
            </span>
            <h3>{m.title}</h3>
            <p>{m.subtitle}</p>
            <ArrowUpRight size={18} />
          </button>
        ))}
      </div>
      {!filtered.length && (
        <div className="empty">
          <h2>A cabinet with room to grow.</h2>
          <p>No keepsakes in this view yet.</p>
        </div>
      )}
      <MemoryDialog memory={selected} close={() => setSelected(null)} />
    </>
  );
}
