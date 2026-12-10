'use client';
import { useUnsavedChanges } from './workspace-context';
import dynamic from 'next/dynamic';
import { PalaceEditor } from './palace-editor';
import { PalaceMap } from './palace-map';
import { request } from '@/lib/api';
import { palaceLayout, defaultPalace, type PalaceLayout } from '@/lib/palace-layout';
import type { Resource } from '@/lib/records';
import { z } from 'zod';
import { useEffect, useState, useRef } from 'react';
import type { PalaceItem } from '@/lib/palace-items';
import type { Memory } from '@/lib/contracts';
import { MemoryDialog } from './content';
import { useEditHistory } from './use-edit-history';
import { sameEditedValue } from '@/lib/edit-history';
import { usePalaceView } from './use-palace-view';
import { useDismissibleMenus } from './use-dismissible-menus';
import type { BuildingNavigation } from './palace-building';
import { PalaceBuildingPlan } from './palace-building-plan';
const Scene = dynamic(() => import('./palace-scene'), {
  ssr: false,
  loading: () => <p className="palace-gate">Opening the palace…</p>,
});

type PalaceProps = {
  building?: BuildingNavigation;
  nativeLinks?: boolean;
  providedLayout?: PalaceLayout;
  mode?: 'gallery' | 'navigation';
  itemStyle?: 'object' | 'door';
  activeRoom?: string;
  onActiveRoom?: (id: string) => void;
  locationLabel?: string;
} & (
  | { memories: Memory[]; resource?: Resource; onSelectPage?: undefined }
  | { memories: PalaceItem[]; resource?: undefined; onSelectPage: (item: PalaceItem) => void }
);
export function Palace(props: PalaceProps) {
  const labelPortal = useRef<HTMLDivElement>(null);
  const viewBar = useRef<HTMLDivElement>(null);
  useDismissibleMenus(viewBar, '.palace-door-directory');
  const {
    memories,
    nativeLinks = true,
    resource,
    providedLayout,
    onSelectPage,
    mode = 'gallery',
    itemStyle = 'object',
    activeRoom,
    onActiveRoom,
    locationLabel,
    building,
  } = props;
  const navigating = mode === 'navigation';
  const [storedLayout, setLayout, layoutEdits] = useEditHistory<PalaceLayout>(
    structuredClone(defaultPalace),
  );
  const { reset: resetLayout, checkpoint: checkpointLayout } = layoutEdits;
  const [savedLayout, setSavedLayout] = useState<PalaceLayout>(structuredClone(defaultPalace));
  const dirty = !sameEditedValue(storedLayout, savedLayout);
  const [revision, setRevision] = useState(0),
    [canEdit, setCanEdit] = useState(false),
    [layoutError, setLayoutError] = useState(''),
    [saving, setSaving] = useState(false),
    [walking, setWalking] = useState(navigating),
    [move, setMove] = useState({ forward: 0, turn: 0 });
  const [roomIndex, setRoom] = useState(0);
  const [page, setPage] = useState(0);
  const path = resource ? `sites/${resource.siteId}/resources/${resource.id}/palace` : '';
  useEffect(() => {
    if (!path) return;
    const c = new AbortController();
    void request(path, { signal: c.signal })
      .then((v) => {
        if (c.signal.aborted) return;
        const data = z
          .object({
            layout: palaceLayout.nullable(),
            revision: z.number(),
            canEdit: z.boolean(),
            draft: z.boolean(),
          })
          .parse(v);
        const loaded = data.layout || structuredClone(defaultPalace);
        resetLayout(loaded);
        setSavedLayout(loaded);
        setRevision(data.revision);
        setCanEdit(data.canEdit);
        setRoom(0);
        setPage(0);
      })
      .catch((e) => {
        if (!c.signal.aborted) setLayoutError(e.message);
      });
    return () => c.abort();
  }, [path, resetLayout]);
  useUnsavedChanges(dirty, saving);
  const layout = providedLayout || storedLayout;
  const rooms = layout.rooms.map((r) => r.name);
  const requested = activeRoom ? layout.rooms.findIndex((r) => r.id === activeRoom) : -1;
  const occupied = layout.rooms.findIndex((r) =>
    memories.some((m) => layout.placements[m.id]?.room === r.id),
  );
  const room =
    navigating && onActiveRoom
      ? requested >= 0
        ? requested
        : Math.max(0, occupied)
      : Math.max(0, Math.min(roomIndex, rooms.length - 1));
  async function saveLayout(publish = false) {
    setSaving(true);
    setLayoutError('');
    try {
      const value = await request(path + (publish ? '/publish' : ''), {
        method: publish ? 'POST' : 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(
          publish ? { revision } : { revision, layout: palaceLayout.parse(layout) },
        ),
      });
      if (publish) setRevision((v) => v + 1);
      else {
        const data = z.object({ revision: z.number(), layout: palaceLayout }).parse(value);
        setRevision(data.revision);
        checkpointLayout(data.layout);
        setSavedLayout(data.layout);
      }
    } catch (e) {
      setLayoutError(e instanceof Error ? e.message : 'Layout could not save');
    } finally {
      setSaving(false);
    }
  }
  const [gateInside, setGateInside] = useState(false);
  const { view, setView, reportUnavailable } = usePalaceView(navigating ? 'room' : 'map');
  const inside = navigating ? view === 'room' : gateInside;
  function setInside(value: boolean) {
    if (navigating) setView(value ? 'room' : 'map');
    else setGateInside(value);
  }
  const [unavailable, setUnavailable] = useState(false);
  const [journey, setJourney] = useState<{ room: string; door: string } | null>(null);
  const roomIdentity = layout.rooms[room].id;
  const activeDoor = journey?.room === roomIdentity ? journey.door : '';
  const travelTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (travelTimer.current) clearTimeout(travelTimer.current);
      travelTimer.current = null;
    },
    [roomIdentity],
  );
  function travel(id: string, enter: () => void) {
    if (travelTimer.current) return;
    if (!inside) {
      enter();
      return;
    }
    setJourney({ room: roomIdentity, door: id });
    setMove({ forward: 0, turn: 0 });
    travelTimer.current = setTimeout(
      () => {
        travelTimer.current = null;
        enter();
        setJourney(null);
      },
      matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 320,
    );
  }
  const [reset, setReset] = useState(0);
  const [animate, setAnimate] = useState(false);
  const [selected, setSelected] = useState<Memory | null>(null);
  function inspect(memory: PalaceItem) {
    if (props.onSelectPage) {
      if (building && inside) props.onSelectPage(memory);
      else travel(memory.id, () => props.onSelectPage?.(memory));
    } else setSelected(props.memories.find((item) => item.id === memory.id) || null);
  }
  const arranged = memories.map((m) => ({
    ...m,
    room: layout.placements[m.id]
      ? layout.rooms.findIndex((r) => r.id === layout.placements[m.id].room)
      : Math.min(m.room, rooms.length - 1),
  }));
  const list = arranged.filter((m) => m.room === room);
  const visible = list.slice(page * 8, page * 8 + 8);
  function change(n: number) {
    const next = (n + rooms.length) % rooms.length;
    travel('room:' + layout.rooms[next].id, () => {
      setRoom(next);
      onActiveRoom?.(layout.rooms[next].id);
      setPage(0);
    });
  }
  return (
    <>
      {canEdit && (
        <PalaceEditor
          value={layout}
          memories={memories}
          change={(v) => {
            setLayout(v);
            if (room >= v.rooms.length) setRoom(0);
          }}
          busy={saving}
          onSave={() => void saveLayout()}
          onPublish={() => void saveLayout(true)}
          error={layoutError}
          dirty={dirty}
          history={{
            canUndo: layoutEdits.canUndo,
            canRedo: layoutEdits.canRedo,
            step: layoutEdits.step,
          }}
        />
      )}
      {navigating && (
        <div className="palace-view-bar" ref={viewBar}>
          <div role="group" aria-label="Palace view">
            <button
              aria-pressed={inside}
              onClick={() => {
                setUnavailable(false);
                setInside(true);
              }}
            >
              3D room
            </button>
            <button
              aria-pressed={!inside}
              onClick={() => {
                if (!activeDoor) setInside(false);
              }}
            >
              Floor plan
            </button>
          </div>
          <details
            className="palace-door-directory"
            onClick={(event) => {
              if ((event.target as Element).closest('nav button')) event.currentTarget.open = false;
            }}
          >
            <summary>
              Door list (
              {list.length +
                layout.doors.filter(
                  (d) => d.from === layout.rooms[room].id || d.to === layout.rooms[room].id,
                ).length}
              )
            </summary>
            <nav aria-label="Room destinations">
              {list.map((item) => (
                <button key={item.id} onClick={() => inspect(item)} disabled={!!activeDoor}>
                  Enter {item.title}
                </button>
              ))}
              {layout.doors
                .filter((d) => d.from === layout.rooms[room].id || d.to === layout.rooms[room].id)
                .map((d) => {
                  const index = layout.rooms.findIndex(
                    (r) => r.id === (d.from === layout.rooms[room].id ? d.to : d.from),
                  );
                  return (
                    <button key={index} onClick={() => change(index)} disabled={!!activeDoor}>
                      Enter {rooms[index]}
                    </button>
                  );
                })}
            </nav>
          </details>
        </div>
      )}
      {unavailable && (
        <p role="status" className="small">
          3D is unavailable here. The floor plan opens the same rooms and pages.
        </p>
      )}
      <div
        className={'palace-stage' + (navigating ? ' immersive-palace' : '')}
        data-traveling={!!activeDoor}
      >
        {inside ? (
          <>
            <Scene
              building={building}
              pageCards={!!onSelectPage}
              itemStyle={itemStyle}
              activeDoor={activeDoor}
              onUnavailable={() => {
                reportUnavailable();
                setGateInside(false);
                setUnavailable(true);
              }}
              labelPortal={labelPortal}
              reset={reset}
              memories={visible}
              room={room}
              animate={animate && !selected}
              inspect={inspect}
              layout={layout}
              onRoom={change}
              walking={walking}
              move={move}
            />
            <div ref={labelPortal} className="scene-label-layer" />
            <div className="scene-hud">
              <div className="eyebrow">
                {locationLabel ||
                  `ROOM ${String(room + 1).padStart(3, '0')} OF ${String(rooms.length).padStart(3, '0')}`}
              </div>
              <h2>{rooms[room]}</h2>
              <p className="small scene-memory-count">
                {list.length}{' '}
                {itemStyle === 'door'
                  ? list.length === 1
                    ? 'door'
                    : 'doors'
                  : onSelectPage
                    ? list.length === 1
                      ? 'page'
                      : 'pages'
                    : list.length === 1
                      ? 'memory'
                      : 'memories'}{' '}
                · {itemStyle === 'door' ? 'choose a door' : 'select an object'}
              </p>
            </div>
            <div className="scene-controls">
              {rooms.length > 1 && (
                <>
                  <button aria-label="Previous room" onClick={() => change(room - 1)}>
                    ←
                  </button>
                  <button aria-label="Next room" onClick={() => change(room + 1)}>
                    Next room →
                  </button>
                </>
              )}
              <button
                aria-pressed={walking}
                onClick={() => {
                  setWalking((v) => !v);
                  setMove({ forward: 0, turn: 0 });
                }}
              >
                {' '}
                {walking ? 'Orbit view' : 'Walk through rooms'}{' '}
              </button>
              {walking && (
                <div className="actions" onPointerLeave={() => setMove({ forward: 0, turn: 0 })}>
                  {[
                    ['Forward', 1, 0],
                    ['Back', -1, 0],
                    ['Turn left', 0, 1],
                    ['Turn right', 0, -1],
                  ].map(([label, forward, turn]) => (
                    <button
                      type="button"
                      key={label}
                      onPointerDown={(e) => {
                        e.currentTarget.setPointerCapture(e.pointerId);
                        setMove({ forward: Number(forward), turn: Number(turn) });
                      }}
                      onPointerUp={() => setMove({ forward: 0, turn: 0 })}
                      onPointerCancel={() => setMove({ forward: 0, turn: 0 })}
                      onLostPointerCapture={() => setMove({ forward: 0, turn: 0 })}
                      onKeyDown={(event) => {
                        if (event.key === ' ' || event.key === 'Enter') {
                          event.preventDefault();
                          setMove({ forward: Number(forward), turn: Number(turn) });
                        }
                      }}
                      onKeyUp={() => setMove({ forward: 0, turn: 0 })}
                      onBlur={() => setMove({ forward: 0, turn: 0 })}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              )}
              {navigating && walking && (
                <span className="palace-walk-hint">Drag to look · WASD / arrow keys to walk</span>
              )}
              {!navigating && (
                <button aria-pressed={animate} onClick={() => setAnimate(!animate)}>
                  {animate ? 'Pause' : 'Animate'}
                </button>
              )}
              {list.length > 8 && (
                <>
                  <button disabled={page === 0} onClick={() => setPage(page - 1)}>
                    Previous {itemStyle === 'door' ? 'doors' : 'objects'}
                  </button>
                  <button
                    disabled={(page + 1) * 8 >= list.length}
                    onClick={() => setPage(page + 1)}
                  >
                    More {itemStyle === 'door' ? 'doors' : 'objects'}
                  </button>
                </>
              )}
              <button onClick={() => setReset(reset + 1)}>Reset view</button>
              {!navigating && (
                <button aria-label="Leave 3D view" onClick={() => setInside(false)}>
                  ×
                </button>
              )}
            </div>
          </>
        ) : navigating || unavailable ? (
          <div className="palace-map-stage">
            <div className="palace-map-actions">
              <span>Choose a door to step into its contents.</span>
              {!navigating && (
                <button className="button outline" onClick={() => setInside(true)}>
                  Explore in 3D
                </button>
              )}
            </div>
            {building ? (
              <PalaceBuildingPlan navigation={building} />
            ) : (
              <PalaceMap
                layout={layout}
                items={memories}
                room={room}
                onRoom={change}
                onSelect={inspect}
              />
            )}
          </div>
        ) : (
          <div className="palace-gate">
            <div className="eyebrow">AN EXPERIMENT IN POSSIBILITY</div>
            <h2>
              A space to get
              <br />
              <em>a little lost in.</em>
            </h2>
            <p>3D loads only when you enter. Drag to orbit, pinch or scroll to zoom.</p>
            <button className="button gold" onClick={() => setInside(true)}>
              Step inside ↗
            </button>
          </div>
        )}
      </div>
      {!navigating && (
        <p className="small">
          Drag or pinch to explore. Focus the 3D scene and use arrow keys to orbit or zoom; Reset
          view restores your bearings.
        </p>
      )}
      {!navigating && (
        <div className="scene-items">
          {(inside ? visible : memories).map((m) => (
            <button
              key={m.id}
              aria-label={`${onSelectPage ? 'Select page' : 'Inspect memory'}: ${m.title}`}
              onClick={() => inspect(m)}
            >
              {m.title} ↗
            </button>
          ))}
        </div>
      )}
      <MemoryDialog memory={selected} close={() => setSelected(null)} link={nativeLinks} />
      {!onSelectPage && (
        <section className="two-columns">
          <div className="panel">
            <h2>
              Not quite a place.
              <br />
              <em>Not just a page.</em>
            </h2>
            <p>
              A first sketch of a navigable memory palace.{' '}
              {nativeLinks
                ? 'Memories remain ordinary accessible pages, too.'
                : 'The same memories remain available as ordinary collection entries, too.'}{' '}
              This gallery has three rooms, bounded object pages and photo previews; it is a
              foundation for a bigger world.
            </p>
          </div>
          <div className="panel">
            <h2>
              The same stories,
              <br />
              <em>a quieter route.</em>
            </h2>
            {rooms.map((name, i) => (
              <button
                key={name}
                className="text-button"
                style={{ display: 'block' }}
                onClick={() => {
                  change(i);
                  setInside(true);
                }}
              >
                {String(i + 1).padStart(2, '0')} / {name} ↗
              </button>
            ))}
          </div>
        </section>
      )}
    </>
  );
}
