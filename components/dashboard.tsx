'use client';
import Link from 'next/link';
import { useId, useState } from 'react';
import { useReading } from './reading';
import type { Entry } from '@/lib/contracts';
import { download } from '@/lib/api';
import { categories } from '@/lib/contracts';
import { EntryCard } from './content';
export function Dashboard({ entries, memories }: { entries: Entry[]; memories: number }) {
  const shelfId = useId();
  const { saved, read, ready, warning, clear } = useReading();
  const [confirm, setConfirm] = useState(false);
  const shelf = entries.filter((e) => saved.includes(e.slug));
  return (
    <>
      {warning && (
        <p className="error" role="alert">
          {warning}
        </p>
      )}
      <div className="stats-grid">
        {[
          ['JOURNAL ENTRIES', entries.length],
          ['COLLECTION PIECES', memories],
          ['SAVED FOR LATER', ready ? shelf.length : '—'],
          ['SPENT TIME WITH', ready ? entries.filter((e) => read.includes(e.slug)).length : '—'],
        ].map(([label, value]) => (
          <div className="stat" key={label}>
            <span className="eyebrow">{label}</span>
            <strong>{value}</strong>
          </div>
        ))}
      </div>
      <section className="panel">
        <h2>The shape of this space</h2>
        <p>
          Your own view, not visitor analytics. Reading activity counts entries opened for eight
          visible seconds.
        </p>
        <div className="category-bars">
          {categories.map((c) => (
            <div key={c}>
              <p>
                {c} · {entries.filter((e) => e.category === c).length}
              </p>
              <div className="bar-track">
                <span
                  style={{
                    width: `${(entries.filter((e) => e.category === c).length / Math.max(1, entries.length)) * 100}%`,
                  }}
                />
              </div>
            </div>
          ))}
        </div>
        <p>
          Your wanderings · {entries.filter((e) => read.includes(e.slug)).length} / {entries.length}{' '}
          entries
        </p>
        <div className="bar-track">
          <span
            style={{
              width: `${(entries.filter((e) => read.includes(e.slug)).length / Math.max(1, entries.length)) * 100}%`,
            }}
          />
        </div>
      </section>
      <section className="panel" aria-labelledby={shelfId}>
        <h2 id={shelfId}>Your reading shelf</h2>
        <p>Personal bookmarks stay in this browser.</p>
        <div className="saved-list">
          {shelf.map((e) => (
            <Link key={e.slug} href={`/journal/${e.slug}`}>
              <span>
                <small>{e.category}</small>
                {e.title}
              </span>
              <span>↗</span>
            </Link>
          ))}
        </div>
        {!shelf.length && <p>A shelf with room to grow. Bookmark an entry to keep it here.</p>}
        <div className="actions">
          <button
            className="text-button"
            onClick={() =>
              download('reading-list.json', {
                saved: shelf.map((e) => ({ title: e.title, path: `/journal/${e.slug}` })),
                read,
              })
            }
          >
            Export your list ↓
          </button>
          <button className="text-button" onClick={() => setConfirm(true)}>
            Reset activity
          </button>
        </div>
        {confirm && (
          <div role="alert">
            <p>Clear bookmarks and reading activity in this browser?</p>
            <div className="actions">
              <button className="button outline" onClick={() => setConfirm(false)}>
                Keep my list
              </button>
              <button
                className="button gold"
                onClick={() => {
                  clear();
                  setConfirm(false);
                }}
              >
                Clear activity
              </button>
            </div>
          </div>
        )}
      </section>
      <div className="section-heading">
        <div className="eyebrow">ANOTHER WAY TO WANDER</div>
        <h2>
          Something to <em>get lost in.</em>
        </h2>
      </div>
      <div className="entries-grid">
        {entries
          .filter((e) => !read.includes(e.slug))
          .slice(0, 3)
          .map((e) => (
            <EntryCard entry={e} key={e.slug} />
          ))}
      </div>
    </>
  );
}
