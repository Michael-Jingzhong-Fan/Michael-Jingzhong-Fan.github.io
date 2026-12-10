'use client';
import { useMemo, useState, useRef, useEffect } from 'react';
import type { SiteDefinition } from '@/lib/site-builder';
import { navigationRoom } from '@/lib/page-graph';
import { Palace } from './palace';
import { PalaceWallPage } from './palace-wall-page';
import { siteBase } from '@/lib/site-builder';
import { EditorDialog } from './editor-dialog';
/** Pages are rooms, and their shared embed descriptions are the views through their doors. */
export function PageRooms({
  site,
  pageId,
  onEnter,
  showExcerpt = true,
  base,
  draftDirty = false,
}: {
  site: SiteDefinition;
  pageId?: string;
  onEnter: (id: string) => void;
  showExcerpt?: boolean;
  base?: string;
  draftDirty?: boolean;
}) {
  const [request, setRequest] = useState<{ id: string; serial: number }>();
  const [traveling, setTraveling] = useState(false);
  const [choice, setChoice] = useState<{ pageId: string; ids: string[] }>({ pageId: '', ids: [] });
  const labels = useMemo(
    () => Object.fromEntries(site.pages.map((p) => [p.id, p.title])),
    [site.pages],
  );
  const root = useRef<HTMLElement>(null),
    caption = useRef<HTMLDivElement>(null),
    focusOnEnter = useRef(false);
  const room = useMemo(() => navigationRoom(site, pageId), [site, pageId]);
  const destinations = room.graph.nodes
    .filter((n) =>
      Object.hasOwn(room.space.rooms.find((r) => r.id === room.current.page.id)!.ports, n.page.id),
    )
    .map((n) => ({
      id: n.page.id,
      title: n.page.title,
      note: n.preview.description,
      imageUrl: n.preview.imageUrl,
      room: 0,
    }));
  const choices = choice.pageId === room.current.page.id ? choice.ids : [];
  useEffect(() => {
    if (focusOnEnter.current) {
      focusOnEnter.current = false;
      caption.current?.focus({ preventScroll: true });
      caption.current?.scrollIntoView({ block: 'nearest', behavior: 'instant' });
    }
  }, [room.current.page.id]);
  return (
    <section className="page-rooms" aria-label="Page rooms" ref={root} aria-busy={traveling}>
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
        building={{
          space: room.space,
          currentId: room.current.page.id,
          labels,
          request,
          onBusy: setTraveling,
          choices,
          onChoose: (ids) => setChoice({ pageId: room.current.page.id, ids }),
          onEnter: (id) => {
            focusOnEnter.current = !root.current?.querySelector('canvas');
            setRequest(undefined);
            onEnter(id);
          },
          wall: (
            <PalaceWallPage
              key={room.current.page.id}
              siteId={site.id}
              page={room.current.page}
              base={base ?? siteBase(site.id, true)}
              dirty={draftDirty}
              summary={room.current.preview.description}
              mode={room.current.preview.presentation.mode}
            />
          ),
        }}
        memories={destinations}
        providedLayout={room.layout}
        mode="navigation"
        itemStyle="door"
        locationLabel={'LEVEL ' + room.current.depth + ' · WEBSITE ROOM'}
        onSelectPage={(item) => {
          // Keep keyboard map navigation in the new room, rather than jumping to its preview below.
          focusOnEnter.current = !root.current?.querySelector('canvas');
          if (root.current?.querySelector('canvas'))
            setRequest({ id: item.id, serial: Date.now() });
          else onEnter(item.id);
        }}
      />
      {!!choices.length && (
        <EditorDialog
          compact
          label="Choose a room"
          close={() => setChoice({ pageId: room.current.page.id, ids: [] })}
        >
          <div className="record-editor">
            <header className="editor-toolbar">
              <h3>Shared passage</h3>
              <button onClick={() => setChoice({ pageId: room.current.page.id, ids: [] })}>
                Stay here
              </button>
            </header>
            <div className="editor-body form-grid">
              {choices.map((id) => (
                <button key={id} onClick={() => setRequest({ id, serial: Date.now() })}>
                  {labels[id]} · floor {room.space.rooms.find((r) => r.id === id)!.level}
                </button>
              ))}
            </div>
          </div>
        </EditorDialog>
      )}
    </section>
  );
}
