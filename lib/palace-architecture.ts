import type { PalaceLayout } from './palace-layout';
import type { PalaceItem } from './palace-items';
export const doorwayWidth = 1.7,
  doorwayHeight = 2.75,
  roomHeight = 3.7;
export type RoomPortal = {
  id: string;
  title: string;
  note: string;
  imageUrl?: string | null;
  wall: number;
  along: number;
  x: number;
  z: number;
  yaw: number;
  target: { kind: 'item'; id: string } | { kind: 'room'; index: number };
};
/** Display geometry only. Page links and stored room relationships remain authoritative. */
export function roomArchitecture(
  layout: PalaceLayout,
  index: number,
  items: PalaceItem[],
  doorsForItems: boolean,
) {
  const room = layout.rooms[index] || layout.rooms[0];
  const walls = [
    { x: 0, z: -room.depth / 2, yaw: 0, length: room.width },
    { x: room.width / 2, z: 0, yaw: -Math.PI / 2, length: room.depth },
    { x: 0, z: room.depth / 2, yaw: Math.PI, length: room.width },
    { x: -room.width / 2, z: 0, yaw: Math.PI / 2, length: room.depth },
  ];
  const portals: RoomPortal[] = [];
  function portal(spec: Omit<RoomPortal, 'x' | 'z' | 'yaw'>) {
    const wall = walls[spec.wall];
    const along = Math.max(-wall.length / 2 + 1.1, Math.min(wall.length / 2 - 1.1, spec.along));
    portals.push({
      ...spec,
      along,
      x: wall.x + Math.cos(wall.yaw) * along,
      z: wall.z - Math.sin(wall.yaw) * along,
      yaw: wall.yaw,
    });
  }
  if (doorsForItems)
    items.forEach((item, slot) => {
      const place = layout.placements[item.id];
      const yaw = place?.yaw || 0;
      const wall = ((Math.round(-yaw / (Math.PI / 2)) % 4) + 4) % 4;
      const along = place ? [place.x, place.z, -place.x, -place.z][wall] : slot % 2 ? 2.3 : -2.3;
      portal({
        id: item.id,
        title: item.title,
        note: item.subtitle || item.note,
        imageUrl: item.imageUrl,
        wall,
        along,
        target: { kind: 'item', id: item.id },
      });
    });
  const connections = layout.doors.filter((d) => d.from === room.id || d.to === room.id);
  connections.forEach((door, i) => {
    const target = layout.rooms.findIndex(
      (r) => r.id === (door.from === room.id ? door.to : door.from),
    );
    const wall = i % 4,
      count = Math.ceil((connections.length - wall) / 4);
    const along =
      ((Math.floor(i / 4) + 1) / (count + 1)) * (walls[wall].length - 2) -
      (walls[wall].length - 2) / 2;
    portal({
      id: 'room:' + layout.rooms[target].id,
      title: layout.rooms[target].name,
      note: 'Connected room',
      wall,
      along,
      target: { kind: 'room', index: target },
    });
  });
  return architecturalRoom(room, portals);
}

export function architecturalRoom(room: PalaceLayout['rooms'][number], portals: RoomPortal[]) {
  const walls = [
    { x: 0, z: -room.depth / 2, yaw: 0, length: room.width },
    { x: room.width / 2, z: 0, yaw: -Math.PI / 2, length: room.depth },
    { x: 0, z: room.depth / 2, yaw: Math.PI, length: room.width },
    { x: -room.width / 2, z: 0, yaw: Math.PI / 2, length: room.depth },
  ];
  return {
    room,
    portals,
    walls: walls.map((wall, index) => {
      const gaps = portals
        .filter((p) => p.wall === index)
        .map((p) => [p.along - doorwayWidth / 2, p.along + doorwayWidth / 2])
        .sort((a, b) => a[0] - b[0]);
      const segments: { x: number; width: number }[] = [];
      let edge = -wall.length / 2;
      for (const [start, end] of gaps) {
        if (start > edge) segments.push({ x: (edge + start) / 2, width: start - edge });
        edge = Math.max(edge, end);
      }
      if (edge < wall.length / 2)
        segments.push({ x: (edge + wall.length / 2) / 2, width: wall.length / 2 - edge });
      return { ...wall, segments };
    }),
  };
}
