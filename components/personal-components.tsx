'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { request } from '@/lib/api';
import {
  entrySchema,
  memorySchema,
  fullEntrySchema,
  formatDate,
  type Entry,
  type FullEntry,
  type Memory,
} from '@/lib/contracts';
import type { SiteBlock } from '@/lib/site-builder';
import { EntryCard, JournalBrowser, CollectionBrowser } from './content';
import { Workshop } from './workshop';
import { Dashboard } from './dashboard';
import { NotificationSettings } from './notifications';
import { Palace } from './palace';
import { Art } from './art';
import { ReadTracker, SaveButton, CopyLink } from './reading';
import { z } from 'zod';
async function list<T>(path: string, key: string, schema: z.ZodType<T>, signal: AbortSignal) {
  const all: T[] = [];
  for (let offset = 0; offset < 100000; offset += 60) {
    const r = z
      .object({ [key]: z.array(schema), total: z.number() })
      .parse(await request(path + '?limit=60&offset=' + offset, { signal }));
    const rows = r[key] as T[];
    all.push(...rows);
    if (all.length >= Number(r.total)) return all;
    if (!rows.length) throw Error('The collection could not be loaded completely');
  }
  throw Error('Collection limit exceeded');
}
export function PersonalComponent({
  block,
  editing = false,
  initialEntries,
  initialMemories,
  initialItem,
  initialDay,
}: {
  block: SiteBlock;
  editing?: boolean;
  initialEntries?: Entry[];
  initialMemories?: Memory[];
  initialItem?: FullEntry | Memory | null;
  initialDay?: number;
}) {
  const kind = block.kind,
    source = block.settings.personalSource || 'journal',
    id = block.settings.personalId || '',
    key = source + ':' + id;
  const [loaded, setLoaded] = useState<{
      entries?: Entry[];
      memories?: Memory[];
      item?: FullEntry | Memory | null;
      key?: string;
      day?: number;
    }>({}),
    [error, setError] = useState('');
  const wantEntries = ['journal-feed', 'personal-dashboard'].includes(kind),
    wantMemories = ['keepsake-feed', 'personal-dashboard', 'memory-palace'].includes(kind),
    wantItem = ['personal-entry-tools', 'personal-artwork'].includes(kind);
  useEffect(() => {
    if (editing) return;
    const c = new AbortController();
    void (async () => {
      const entries =
        wantEntries && initialEntries === undefined
          ? await list('entries', 'entries', entrySchema, c.signal)
          : undefined;
      const memories =
        wantMemories && initialMemories === undefined
          ? await list('keepsakes', 'keepsakes', memorySchema, c.signal)
          : undefined;
      let item: FullEntry | Memory | null | undefined;
      if (wantItem && initialItem === undefined && id && id !== '{{id}}') {
        const raw = await request((source === 'journal' ? 'entries/' : 'keepsakes/') + id, {
          signal: c.signal,
        });
        item = source === 'journal' ? fullEntrySchema.parse(raw) : memorySchema.parse(raw);
      }
      if (!c.signal.aborted) {
        setLoaded({ entries, memories, item, key, day: Math.floor(Date.now() / 86400000) });
        setError('');
      }
    })().catch((e) => {
      if (!c.signal.aborted) setError(e.message);
    });
    return () => c.abort();
  }, [
    editing,
    initialEntries,
    initialMemories,
    initialItem,
    wantEntries,
    wantMemories,
    wantItem,
    id,
    source,
    key,
  ]);
  if (editing)
    return (
      <section className="container panel">
        <h2>{block.title || kind.replaceAll('-', ' ')}</h2>
        <p>
          Connected personal publishing component. Its real entries appear in the saved preview.
        </p>
      </section>
    );
  if (error) return <p role="alert">{error}</p>;
  const entries = initialEntries ?? loaded.entries,
    memories = initialMemories ?? loaded.memories,
    item = initialItem !== undefined ? initialItem : loaded.key === key ? loaded.item : undefined;
  if ((wantEntries && !entries) || (wantMemories && !memories))
    return <p role="status">Opening collection…</p>;
  if (wantItem) {
    if (!item)
      return (
        <p className="container">
          This component displays the entry selected by its page template.
        </p>
      );
    if (kind === 'personal-artwork')
      return (
        <div className="container">
          {item.imageUrl ? (
            <img className="article-cover" src={item.imageUrl} alt={item.title} />
          ) : (
            <Art kind={item.art} />
          )}
        </div>
      );
    if ('slug' in item)
      return (
        <div className="container">
          <ReadTracker slug={item.slug} />
          <div className="eyebrow">
            {item.category} · {item.minutes} MIN READ
          </div>
          <div className="article-toolbar">
            <time>{formatDate(item.date)}</time>
            <SaveButton slug={item.slug} />
            <CopyLink />
          </div>
          {item.sample && (
            <p className="sample-notice">
              Sample writing · replace this entry with your own in Documents.
            </p>
          )}
          <div className="pills">
            {item.tags.map((t) => (
              <span key={t}>#{t}</span>
            ))}
          </div>
        </div>
      );
    return (
      <div className="container">
        <div className="eyebrow">
          {item.category} · KEEPSAKE {item.mark}
        </div>
        {item.sample && (
          <p className="sample-notice">An imagined sample keepsake. Replace it with your own.</p>
        )}
        <Link className="button outline" href="/palace">
          Find a room in the palace ↗
        </Link>
      </div>
    );
  }
  return (
    <div className="container personal-component">
      {block.title && <h2>{block.title}</h2>}
      {kind === 'journal-feed' ? (
        block.settings.contentLimit ? (
          <>
            <div className="entries-grid">
              {[...(entries || [])]
                .sort((a, b) =>
                  block.settings.contentFeatured ? Number(b.featured) - Number(a.featured) : 0,
                )
                .slice(0, block.settings.contentLimit)
                .map((e) => (
                  <EntryCard key={e.slug} entry={e} />
                ))}
            </div>
            {!entries?.length && <p>The first page is still being written.</p>}
          </>
        ) : (
          <JournalBrowser entries={entries || []} />
        )
      ) : kind === 'keepsake-feed' ? (
        <CollectionBrowser memories={memories || []} />
      ) : kind === 'memory-palace' ? (
        <>
          <Palace memories={memories || []} />
          <div className="scene-items">
            {memories?.map((m) => (
              <Link key={m.id} href={'/memories/' + m.id}>
                {m.title} ↗
              </Link>
            ))}
          </div>
        </>
      ) : (
        <>
          <Workshop />
          <NotificationSettings />
          {!!memories?.length && (
            <article className="panel">
              <h2>A daily rediscovery</h2>
              <Link
                href={'/memories/' + memories[(initialDay ?? loaded.day ?? 0) % memories.length].id}
              >
                {memories[(initialDay ?? loaded.day ?? 0) % memories.length].title} ↗
              </Link>
            </article>
          )}
          <Dashboard entries={entries || []} memories={memories?.length || 0} />
        </>
      )}
    </div>
  );
}
