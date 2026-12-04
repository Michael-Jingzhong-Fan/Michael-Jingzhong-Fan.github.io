'use client';
import { useRef, useState } from 'react';
import type { PalaceItem } from '@/lib/palace-items';
import { palaceLayout, type PalaceLayout } from '@/lib/palace-layout';
import { historyKey, modifierKey, nativeUndoTarget } from '@/lib/editor-shortcuts';
import { EditHistoryControls } from './edit-history-controls';
export function PalaceEditor({
  value,
  memories,
  change,
  busy,
  onSave,
  onPublish,
  error,
  dirty,
  itemLabel = 'memory',
  history,
}: {
  itemLabel?: 'memory' | 'page';
  value: PalaceLayout;
  memories: PalaceItem[];
  change: (v: PalaceLayout) => void;
  busy: boolean;
  onSave: () => void;
  onPublish?: () => void;
  error: string;
  dirty: boolean;
  history?: { canUndo: boolean; canRedo: boolean; step: (direction: 'undo' | 'redo') => unknown };
}) {
  const [room, setRoom] = useState(value.rooms[0].id),
    [memory, setMemory] = useState(memories[0]?.id || '');
  const grid = useRef<HTMLDivElement>(null);
  const current = value.rooms.find((r) => r.id === room) || value.rooms[0];
  function place(id: string, x: number, z: number) {
    if (!memories.some((m) => m.id === id)) return;
    const maxX = Math.min(9, current.width / 2 - 0.5),
      maxZ = Math.min(9, current.depth / 2 - 0.5);
    change({
      ...value,
      placements: {
        ...value.placements,
        [id]: {
          room: current.id,
          x: Math.max(-maxX, Math.min(maxX, Math.round(x * 2) / 2)),
          z: Math.max(-maxZ, Math.min(maxZ, Math.round(z * 2) / 2)),
          yaw: value.placements[id]?.yaw || 0,
        },
      },
    });
  }
  function point(id: string, x: number, y: number) {
    const bounds = grid.current?.getBoundingClientRect();
    if (bounds)
      place(
        id,
        ((x - bounds.left) / bounds.width - 0.5) * current.width,
        ((y - bounds.top) / bounds.height - 0.5) * current.depth,
      );
  }
  function saveDraft() {
    if (busy || !dirty) return;
    const parsed = palaceLayout.safeParse(value);
    if (parsed.success) onSave();
    else window.alert(parsed.error.issues[0].message);
  }
  return (
    <details
      className="panel palace-editor"
      onKeyDown={(event) => {
        if (event.defaultPrevented || event.nativeEvent.isComposing) return;
        if (modifierKey(event.nativeEvent, 's')) {
          event.preventDefault();
          event.stopPropagation();
          if (!event.repeat) saveDraft();
        }
        const direction = historyKey(event.nativeEvent);
        if (direction && history && !nativeUndoTarget(event.target)) {
          event.preventDefault();
          event.stopPropagation();
          event.nativeEvent.stopImmediatePropagation();
          if (!busy && !event.repeat) history.step(direction);
        }
      }}
    >
      <summary>Design my palace</summary>
      <p>
        Create rooms, connect doorways and drag {itemLabel === 'page' ? 'pages' : 'memories'} onto
        the floor plan. Keyboard and touch users can select a {itemLabel} and set its position
        below. Layout drafts are private until published.
      </p>
      {error && <p role="alert">{error}</p>}
      <fieldset disabled={busy}>
        <label>
          Room
          <select value={current.id} onChange={(e) => setRoom(e.target.value)}>
            {value.rooms.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Room name
          <input
            value={current.name}
            maxLength={80}
            onChange={(e) =>
              change({
                ...value,
                rooms: value.rooms.map((r) =>
                  r.id === current.id ? { ...r, name: e.target.value } : r,
                ),
              })
            }
          />
        </label>
        <label>
          Style
          <select
            value={current.style}
            onChange={(e) =>
              change({
                ...value,
                rooms: value.rooms.map((r) =>
                  r.id === current.id ? { ...r, style: e.target.value as typeof r.style } : r,
                ),
              })
            }
          >
            {['gallery', 'garden', 'library'].map((v) => (
              <option key={v}>{v}</option>
            ))}
          </select>
        </label>
        <details>
          <summary>Room dimensions</summary>
          {(['width', 'depth'] as const).map((axis) => (
            <label key={axis}>
              Room {axis}
              <input
                type="range"
                min={6}
                max={20}
                step={1}
                value={current[axis]}
                onChange={(e) => {
                  const room = { ...current, [axis]: Number(e.target.value) };
                  change({
                    ...value,
                    rooms: value.rooms.map((r) => (r.id === room.id ? room : r)),
                    placements: Object.fromEntries(
                      Object.entries(value.placements).map(([id, p]) => [
                        id,
                        p.room === room.id
                          ? {
                              ...p,
                              x: Math.max(
                                -Math.min(9, room.width / 2 - 0.5),
                                Math.min(Math.min(9, room.width / 2 - 0.5), p.x),
                              ),
                              z: Math.max(
                                -Math.min(9, room.depth / 2 - 0.5),
                                Math.min(Math.min(9, room.depth / 2 - 0.5), p.z),
                              ),
                            }
                          : p,
                      ]),
                    ),
                  });
                }}
              />
              {current[axis]} metres
            </label>
          ))}
        </details>
        <div className="actions">
          <button
            type="button"
            disabled={value.rooms.length >= 12}
            onClick={() => {
              const id = 'room-' + crypto.randomUUID().slice(0, 8);
              change({
                ...value,
                rooms: [
                  ...value.rooms,
                  { id, name: 'New room', width: 10, depth: 10, style: 'gallery' },
                ],
              });
              setRoom(id);
            }}
          >
            Add room
          </button>
          <button
            type="button"
            disabled={value.rooms.length <= 1}
            onClick={() => {
              if (
                !window.confirm(
                  'Remove this room? Its memories are moved to the first remaining room.',
                )
              )
                return;
              const rooms = value.rooms.filter((r) => r.id !== current.id),
                fallback = rooms[0].id;
              change({
                ...value,
                rooms,
                doors: value.doors.filter((d) => d.from !== current.id && d.to !== current.id),
                placements: Object.fromEntries(
                  Object.entries(value.placements).map(([id, p]) => [
                    id,
                    p.room === current.id ? { ...p, room: fallback, x: 0, z: 0 } : p,
                  ]),
                ),
              });
              setRoom(fallback);
            }}
          >
            Remove room
          </button>
        </div>
        <details>
          <summary>Doorways from this room</summary>
          {value.rooms
            .filter((r) => r.id !== current.id)
            .map((r) => (
              <label key={r.id}>
                <input
                  type="checkbox"
                  disabled={
                    value.doors.length >= 24 &&
                    !value.doors.some(
                      (d) =>
                        (d.from === current.id && d.to === r.id) ||
                        (d.to === current.id && d.from === r.id),
                    )
                  }
                  checked={value.doors.some(
                    (d) =>
                      (d.from === current.id && d.to === r.id) ||
                      (d.to === current.id && d.from === r.id),
                  )}
                  onChange={(e) =>
                    change({
                      ...value,
                      doors: e.target.checked
                        ? [...value.doors, { from: current.id, to: r.id }]
                        : value.doors.filter(
                            (d) =>
                              !(
                                (d.from === current.id && d.to === r.id) ||
                                (d.to === current.id && d.from === r.id)
                              ),
                          ),
                    })
                  }
                />
                {r.name}
              </label>
            ))}
        </details>
        <label>
          {itemLabel === 'page' ? 'Page' : 'Memory'} to place
          <select value={memory} onChange={(e) => setMemory(e.target.value)}>
            <option value="">Choose {itemLabel}</option>
            {memories.map((m) => (
              <option key={m.id} value={m.id}>
                {m.title}
              </option>
            ))}
          </select>
        </label>
        <div className="palace-memory-dock">
          {memories.map((m) => (
            <button
              key={m.id}
              type="button"
              draggable
              onDragStart={(e) => e.dataTransfer.setData('text/plain', m.id)}
              aria-pressed={memory === m.id}
              onClick={() => setMemory(m.id)}
            >
              {m.title}
            </button>
          ))}
        </div>
        <div
          ref={grid}
          className="palace-plan"
          aria-label={'Floor plan: ' + current.name}
          role="group"
          style={{ aspectRatio: `${current.width}/${current.depth}` }}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            point(e.dataTransfer.getData('text/plain'), e.clientX, e.clientY);
          }}
          onClick={(e) => {
            if (memory && e.target === e.currentTarget) point(memory, e.clientX, e.clientY);
          }}
        >
          {memories
            .filter((m) => value.placements[m.id]?.room === current.id)
            .map((m) => {
              const p = value.placements[m.id];
              return (
                <button
                  type="button"
                  key={m.id}
                  className="palace-plan-memory"
                  aria-label={'Move ' + m.title}
                  style={{
                    left: (p.x / current.width + 0.5) * 100 + '%',
                    top: (p.z / current.depth + 0.5) * 100 + '%',
                  }}
                  onPointerDown={(e) => {
                    setMemory(m.id);
                    e.currentTarget.setPointerCapture(e.pointerId);
                  }}
                  onPointerMove={(e) => {
                    if (e.buttons === 1) point(m.id, e.clientX, e.clientY);
                  }}
                >
                  {m.title}
                </button>
              );
            })}
        </div>
        {memory && (
          <div className="form-grid">
            <button type="button" onClick={() => place(memory, 0, 0)}>
              Place selected {itemLabel} in this room
            </button>
            {(['x', 'z'] as const).map((axis) => (
              <label key={axis}>
                Position {axis}
                <input
                  type="range"
                  min={-Math.min(9, current[axis === 'x' ? 'width' : 'depth'] / 2 - 0.5)}
                  max={Math.min(9, current[axis === 'x' ? 'width' : 'depth'] / 2 - 0.5)}
                  step={0.5}
                  value={value.placements[memory]?.[axis] || 0}
                  onChange={(e) => {
                    const p = value.placements[memory];
                    place(
                      memory,
                      axis === 'x' ? Number(e.target.value) : p?.x || 0,
                      axis === 'z' ? Number(e.target.value) : p?.z || 0,
                    );
                  }}
                />
              </label>
            ))}
            <label>
              Facing
              <input
                type="range"
                min={-180}
                max={180}
                step={5}
                value={Math.round(((value.placements[memory]?.yaw || 0) * 180) / Math.PI)}
                onChange={(e) => {
                  const p = value.placements[memory];
                  if (p)
                    change({
                      ...value,
                      placements: {
                        ...value.placements,
                        [memory]: { ...p, yaw: (Number(e.target.value) * Math.PI) / 180 },
                      },
                    });
                }}
              />
            </label>
          </div>
        )}
        <div className="actions">
          <button type="button" disabled={!dirty} onClick={saveDraft}>
            Save layout draft
          </button>
          {history && <EditHistoryControls action="layout edit" {...history} disabled={busy} />}
          {onPublish && (
            <button type="button" disabled={dirty} onClick={onPublish}>
              Publish saved layout
            </button>
          )}
        </div>
      </fieldset>
    </details>
  );
}
