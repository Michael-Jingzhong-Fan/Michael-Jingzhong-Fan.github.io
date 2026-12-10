'use client';
import { useId, useState } from 'react';
import type { BuildingNavigation } from './palace-building';
import { floorSpacing } from '@/lib/palace-space';
import { confirmEmbeddedLeave } from '@/lib/embedded-work';
export function PalaceBuildingPlan({ navigation }: { navigation: BuildingNavigation }) {
  const descriptions = useId();
  const { space, currentId, labels } = navigation,
    current = space.rooms.find((r) => r.id === currentId)!;
  const [selected, setSelected] = useState({ id: currentId, level: current.level });
  const level = selected.id === currentId ? selected.level : current.level;
  const rooms = space.rooms.filter((r) => r.level === level),
    levels = [
      ...new Set([
        ...space.rooms.map((r) => r.level),
        ...space.connections.flatMap((c) => c.points.map((p) => p.y / floorSpacing)),
      ]),
    ].sort((a, b) => a - b);
  const floorPoints = [
    ...rooms,
    ...space.connections.flatMap((c) => c.points.filter((p) => p.y === level * floorSpacing)),
  ];
  const minX = Math.min(...floorPoints.map((r) => r.x)) - 10,
    maxX = Math.max(...floorPoints.map((r) => r.x)) + 10,
    minZ = Math.min(...floorPoints.map((r) => r.z)) - 10,
    maxZ = Math.max(...floorPoints.map((r) => r.z)) + 10;
  const enter = (id: string) => {
    if (id !== currentId && confirmEmbeddedLeave()) navigation.onEnter(id);
  };
  return (
    <section className="building-floor-plan" aria-label="Spatial floor plan">
      <header>
        <label>
          Floor{' '}
          <select
            value={level}
            onChange={(e) => setSelected({ id: currentId, level: Number(e.target.value) })}
          >
            {levels.map((l) => (
              <option key={l} value={l}>
                {l}
                {l === current.level ? ' · current room' : ''}
              </option>
            ))}
          </select>
        </label>
        <span>North ↑ · same positions as the 3D palace</span>
      </header>
      <div className="building-plan-workspace">
        <svg
          viewBox={`${minX} ${minZ} ${maxX - minX} ${maxZ - minZ}`}
          role="group"
          aria-label={'Rooms and passages on floor ' + level}
        >
          {space.connections.flatMap((c) =>
            c.points.slice(1).map((p, i) => {
              const previous = c.points[i];
              return p.y === previous.y && p.y === level * floorSpacing ? (
                <line
                  key={c.id + ':' + i}
                  x1={previous.x}
                  y1={previous.z}
                  x2={p.x}
                  y2={p.z}
                  stroke="#986f60"
                  strokeWidth=".6"
                />
              ) : null;
            }),
          )}

          {rooms.map((r) => (
            <g
              key={r.id}
              role={r.id === currentId ? 'group' : 'link'}
              tabIndex={r.id === currentId ? undefined : 0}
              aria-label={
                r.id === currentId ? 'Current room: ' + labels[r.id] : 'Go to ' + labels[r.id]
              }
              onClick={() => enter(r.id)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  enter(r.id);
                }
              }}
              style={{ cursor: r.id === currentId ? 'default' : 'pointer' }}
            >
              <rect
                x={r.x - 6}
                y={r.z - 6}
                width="12"
                height="12"
                rx=".3"
                fill={r.id === currentId ? '#6b4b46' : '#2c2631'}
                stroke={r.id === currentId ? '#ebc0a0' : '#8c7180'}
                strokeWidth=".4"
              />
              <text x={r.x} y={r.z} textAnchor="middle" fill="#f0d8c6" fontSize="1.15">
                {labels[r.id].slice(0, 18)}
              </text>
            </g>
          ))}
        </svg>
        <nav aria-label="Connected rooms">
          <strong>Passages from {labels[currentId]}</strong>
          {Object.keys(current.ports).map((id) => {
            const r = space.rooms.find((r) => r.id === id)!;
            const detail =
              r.level === current.level
                ? 'Same floor'
                : r.level > current.level
                  ? 'Stairs up to floor ' + r.level
                  : 'Stairs down to floor ' + r.level;
            return (
              <button
                key={id}
                aria-label={'Enter ' + labels[id]}
                aria-describedby={descriptions + '-' + id}
                onClick={() => enter(id)}
              >
                Enter {labels[id]}
                <small id={descriptions + '-' + id}>{detail}</small>
              </button>
            );
          })}
          {!Object.keys(current.ports).length && <p>No connecting pages yet.</p>}
        </nav>
      </div>
    </section>
  );
}
