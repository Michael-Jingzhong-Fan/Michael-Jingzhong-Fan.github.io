'use client';
import { useState } from 'react';
import Link from 'next/link';
import { siteHref, type SiteCollection } from '@/lib/site-builder';
export function SiteCollectionBrowser({
  collection: c,
  base,
  preview = false,
  layout = 'grid',
}: {
  collection: SiteCollection;
  base: string;
  preview?: boolean;
  layout?: 'grid' | 'list';
}) {
  const [q, setQ] = useState('');
  const [order, setOrder] = useState('newest');
  const items = c.items.filter(
    (i) =>
      (preview || i.status === 'published') &&
      `${i.title} ${i.summary} ${Object.values(i.values).join(' ')}`
        .toLowerCase()
        .includes(q.toLowerCase()),
  );
  if (order === 'title') items.sort((a, b) => a.title.localeCompare(b.title));
  else items.reverse();
  return (
    <>
      <div className="browser-toolbar">
        <label>
          Search {c.name}
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} />
        </label>
        <label>
          Sort items
          <select value={order} onChange={(e) => setOrder(e.target.value)}>
            <option value="newest">Newest added</option>
            <option value="title">Title</option>
          </select>
        </label>
      </div>
      <div className={layout === 'grid' ? 'builder-cards' : 'builder-list'}>
        {items.map((i) => (
          <article className="panel" key={i.id}>
            <small>{i.status === 'draft' ? 'PRIVATE DRAFT' : c.name}</small>
            <h2>
              <Link href={siteHref(base, c.path + '/' + i.id)}>{i.title}</Link>
            </h2>
            <p>{i.summary}</p>
            <Link href={siteHref(base, c.path + '/' + i.id)}>Read more ↗</Link>
          </article>
        ))}
      </div>
      {!items.length && <p>No items here yet.</p>}
    </>
  );
}
