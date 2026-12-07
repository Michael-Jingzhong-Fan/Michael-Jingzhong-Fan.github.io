'use client';
import type { PalaceLayout } from '@/lib/palace-layout';
import type { PalaceItem } from '@/lib/palace-items';
/** The same rooms, doors and placements as the 3D renderer, with native buttons and focus. */
export function PalaceMap({
  layout,
  items,
  room,
  onRoom,
  onSelect,
}: {
  layout: PalaceLayout;
  items: PalaceItem[];
  room: number;
  onRoom: (room: number) => void;
  onSelect: (item: PalaceItem) => void;
}) {
  const current = layout.rooms[room] || layout.rooms[0];
  const doors = layout.doors.filter((d) => d.from === current.id || d.to === current.id);
  return (
    <div className="spatial-map">
      <nav aria-label="Palace rooms">
        {layout.rooms.map((r, i) => (
          <button
            key={r.id}
            aria-current={i === room ? 'location' : undefined}
            onClick={() => onRoom(i)}
          >
            {r.name}
          </button>
        ))}
      </nav>
      <div className="spatial-room" role="group" aria-label={current.name}>
        <span className="spatial-room-label" aria-hidden="true">
          {current.name}
        </span>
        {items
          .filter((item) => layout.placements[item.id]?.room === current.id)
          .map((item) => {
            const place = layout.placements[item.id];
            return (
              <button
                key={item.id}
                className="spatial-door"
                aria-label={'Enter ' + item.title}
                title={item.title}
                style={{
                  left: `${50 + (place.x / current.width) * 90}%`,
                  top: `${50 + (place.z / current.depth) * 90}%`,
                }}
                onClick={() => onSelect(item)}
              >
                <span className="spatial-door-shape" aria-hidden="true">
                  ◯
                </span>
                <strong>{item.title}</strong>
                {item.subtitle && <small>{item.subtitle}</small>}
              </button>
            );
          })}
      </div>
      {!!doors.length && (
        <nav aria-label="Connected rooms">
          {doors.map((d) => {
            const target = layout.rooms.findIndex(
              (r) => r.id === (d.from === current.id ? d.to : d.from),
            );
            return (
              <button key={d.from + ':' + d.to} onClick={() => onRoom(target)}>
                Door to {layout.rooms[target].name} →
              </button>
            );
          })}
        </nav>
      )}
    </div>
  );
}
