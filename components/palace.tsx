'use client';
import dynamic from 'next/dynamic';
import { useState } from 'react';
import type { Memory } from '@/lib/contracts';
import { MemoryDialog } from './content';
const Scene = dynamic(() => import('./palace-scene'), {
  ssr: false,
  loading: () => <p className="palace-gate">Opening the palace…</p>,
});
const rooms = ['The quiet atrium', 'The memory room', 'The idea garden'];
export function Palace({
  memories,
  nativeLinks = true,
}: {
  memories: Memory[];
  nativeLinks?: boolean;
}) {
  const [inside, setInside] = useState(false);
  const [reset, setReset] = useState(0);
  const [room, setRoom] = useState(0);
  const [page, setPage] = useState(0);
  const [animate, setAnimate] = useState(false);
  const [selected, setSelected] = useState<Memory | null>(null);
  const list = memories.filter((m) => m.room === room);
  const visible = list.slice(page * 8, page * 8 + 8);
  function change(n: number) {
    setRoom((n + 3) % 3);
    setPage(0);
  }
  return (
    <>
      <div className="palace-stage">
        {inside ? (
          <>
            <Scene
              reset={reset}
              memories={visible}
              room={room}
              animate={animate && !selected}
              inspect={setSelected}
            />
            <div className="scene-hud">
              <div className="eyebrow">ROOM {String(room + 1).padStart(3, '0')} OF 003</div>
              <h2>{rooms[room]}</h2>
              <p className="small scene-memory-count">{list.length} memories · select an object</p>
            </div>
            <div className="scene-controls">
              <button aria-label="Previous room" onClick={() => change(room - 1)}>
                ←
              </button>
              <button aria-label="Next room" onClick={() => change(room + 1)}>
                Next room →
              </button>
              <button aria-pressed={animate} onClick={() => setAnimate(!animate)}>
                {animate ? 'Pause' : 'Animate'}
              </button>
              {list.length > 8 && (
                <>
                  <button disabled={page === 0} onClick={() => setPage(page - 1)}>
                    Previous objects
                  </button>
                  <button
                    disabled={(page + 1) * 8 >= list.length}
                    onClick={() => setPage(page + 1)}
                  >
                    More objects
                  </button>
                </>
              )}
              <button onClick={() => setReset(reset + 1)}>Reset view</button>
              <button aria-label="Leave 3D view" onClick={() => setInside(false)}>
                ×
              </button>
            </div>
          </>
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
      <p className="small">
        Drag or pinch to explore. Focus the 3D scene and use arrow keys to orbit or zoom; Reset view
        restores your bearings.
      </p>
      <div className="scene-items">
        {(inside ? visible : memories).map((m) => (
          <button
            key={m.id}
            aria-label={`Inspect memory: ${m.title}`}
            onClick={() => setSelected(m)}
          >
            {m.title} ↗
          </button>
        ))}
      </div>
      <MemoryDialog memory={selected} close={() => setSelected(null)} link={nativeLinks} />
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
    </>
  );
}
