'use client';
import { useMemo, useState, useRef, useEffect } from 'react';
import type { SiteDefinition } from '@/lib/site-builder';
import { navigationRoom } from '@/lib/page-graph';
import { Palace } from './palace';
/** Pages are rooms, and their shared embed descriptions are the views through their doors. */
export function PageRooms({
  site,
  pageId,
  onEnter,
  showExcerpt = true,
}: {
  site: SiteDefinition;
  pageId?: string;
  onEnter: (id: string) => void;
  showExcerpt?: boolean;
}) {
  const [paging, setPaging] = useState({ pageId, offset: 0 });
  const root = useRef<HTMLElement>(null),
    caption = useRef<HTMLDivElement>(null),
    focusOnEnter = useRef(false);
  const room = useMemo(
    () => navigationRoom(site, pageId, paging.pageId === pageId ? paging.offset : 0),
    [site, pageId, paging],
  );
  useEffect(() => {
    if (focusOnEnter.current) {
      focusOnEnter.current = false;
      caption.current?.focus({ preventScroll: true });
      caption.current?.scrollIntoView({ block: 'nearest', behavior: 'instant' });
    }
  }, [room.current.page.id]);
  return (
    <section className="page-rooms" aria-label="Page rooms" ref={root}>
      <div className="page-room-caption" tabIndex={-1} ref={caption}>
        <strong>{room.current.page.title}</strong>
        <span>
          Level {room.current.depth} · {room.count} {room.count === 1 ? 'door' : 'doors'}
        </span>
      </div>
      {showExcerpt && (room.current.preview.description || room.current.preview.imageUrl) && (
        <details className="room-page-excerpt">
          <summary>Page excerpt</summary>
          <article className="room-excerpt" aria-label="From this page">
            {room.current.preview.imageUrl && <img src={room.current.preview.imageUrl} alt="" />}
            <p>{room.current.preview.description}</p>
          </article>
        </details>
      )}
      <Palace
        memories={room.items}
        providedLayout={room.layout}
        mode="navigation"
        itemStyle="door"
        locationLabel={'LEVEL ' + room.current.depth + ' · WEBSITE ROOM'}
        onSelectPage={(item) => {
          // Keep keyboard map navigation in the new room, rather than jumping to its preview below.
          focusOnEnter.current = !root.current?.querySelector('canvas');
          onEnter(room.targets[item.id]);
        }}
      />
      {room.count > 8 && (
        <nav className="actions" aria-label="Room doors">
          <button
            disabled={!room.offset}
            onClick={() => setPaging({ pageId, offset: room.offset - 1 })}
          >
            Previous doors
          </button>
          <span>
            Doors {room.offset * 8 + 1}–{Math.min(room.count, room.offset * 8 + 8)} of {room.count}
          </span>
          <button
            disabled={(room.offset + 1) * 8 >= room.count}
            onClick={() => setPaging({ pageId, offset: room.offset + 1 })}
          >
            More doors
          </button>
        </nav>
      )}
    </section>
  );
}
