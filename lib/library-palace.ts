import type { LibraryDocument } from './document-library';
import type { PalaceLayout } from './palace-layout';
import type { PalaceItem } from './palace-items';
import type { SiteDefinition, SitePage } from './site-builder';
import { navigationRoom } from './page-graph';
import { parentPage } from './workspace-navigation';

const doorsPerRoom = 8,
  roomsPerHall = 12;
/** This is navigation metadata, never a second copy of a page or document. */
export type SpatialDoor = {
  key: string;
  position: number;
  title: string;
  note: string;
  imageUrl: string | null;
  subtitle?: string;
};
export function spatialDoors(doors: SpatialDoor[], hall?: number) {
  if (
    doors.some((d) => !Number.isSafeInteger(d.position) || d.position < 0) ||
    new Set(doors.map((d) => d.position)).size !== doors.length
  )
    throw Error('Spatial addresses must be unique nonnegative safe integers.');
  const halls = [
    ...new Set(doors.map((d) => Math.floor(d.position / (doorsPerRoom * roomsPerHall)))),
  ].sort((a, b) => a - b);
  const selectedHall = hall !== undefined && halls.includes(hall) ? hall : halls[0] || 0;
  const visible = doors.filter(
    (d) => Math.floor(d.position / (doorsPerRoom * roomsPerHall)) === selectedHall,
  );
  const roomIndexes = [...new Set(visible.map((d) => Math.floor(d.position / doorsPerRoom)))].sort(
    (a, b) => a - b,
  );
  const layout: PalaceLayout = {
    rooms: roomIndexes.map((i) => ({
      id: 'room-' + i,
      name: 'Room ' + (i + 1),
      width: 12,
      depth: 12,
      style: 'library',
    })),
    doors: [],
    placements: {},
  };
  if (!layout.rooms.length)
    layout.rooms.push({ id: 'empty', name: 'Your palace', width: 12, depth: 12, style: 'library' });
  for (let i = 1; i < layout.rooms.length; i++)
    layout.doors.push({ from: layout.rooms[i - 1].id, to: layout.rooms[i].id });
  const targets: Record<string, string> = {};
  const items: PalaceItem[] = visible.map((d) => {
    // Numeric addresses are assigned once by PostgreSQL; no hash collisions or shuffled sorting.
    const address = d.position.toString(16).padStart(15, '0');
    const id = '00000000-0000-4000-8' + address.slice(0, 3) + '-' + address.slice(3);
    const room = Math.floor(d.position / doorsPerRoom),
      slot = d.position % doorsPerRoom;
    const wall = Math.floor(slot / 2),
      along = (slot % 2 ? 1 : -1) * (wall % 2 ? 2 : 2.7);
    const [x, z, yaw] = [
      [along, -4.7, 0],
      [4.7, along, -Math.PI / 2],
      [along, 4.7, Math.PI],
      [-4.7, along, Math.PI / 2],
    ][wall];
    layout.placements[id] = { room: 'room-' + room, x, z, yaw };
    targets[id] = d.key;
    return {
      id,
      title: d.title,
      note: d.note,
      imageUrl: d.imageUrl,
      subtitle: d.subtitle,
      room: layout.rooms.findIndex((r) => r.id === 'room-' + room),
    };
  });
  return { layout, items, targets, halls, hall: selectedHall };
}
export function documentPalace(documents: LibraryDocument[], hall?: number) {
  const fallback = [...documents].sort((a, b) => a.id.localeCompare(b.id));
  const used = new Set(
    documents.flatMap((d) => (d.palacePosition === undefined ? [] : [d.palacePosition])),
  );
  const positions = new Map<string, number>();
  let next = 0;
  for (const doc of fallback) {
    if (doc.palacePosition !== undefined) positions.set(doc.id, doc.palacePosition);
    else {
      while (used.has(next)) next++;
      positions.set(doc.id, next);
      used.add(next++);
    }
  }
  return spatialDoors(
    documents.map((d) => ({
      key: d.id,
      position: positions.get(d.id)!,
      title: d.name,
      note: d.description || `${d.pageCount} ${d.pageCount === 1 ? 'page' : 'pages'}`,
      subtitle: d.folder,
      imageUrl: null,
    })),
    hall,
  );
}
export function pageParent(site: SiteDefinition, page: SitePage) {
  return parentPage(site.pages, page.path);
}
/** Compatibility entry point: page browsing uses the same canonical rooms as the editor. */
export function pageDoors(site: SiteDefinition, id?: string, doorPage = 0) {
  return navigationRoom(site, id, doorPage);
}
export function pageTrail(site: SiteDefinition, page?: SitePage): SitePage[] {
  return page ? [...pageTrail(site, pageParent(site, page)), page] : [];
}
