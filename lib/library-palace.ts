import type { LibraryDocument } from './document-library';
import type { PalaceLayout } from './palace-layout';
import type { PalaceItem } from './palace-items';
import type { SiteDefinition, SitePage } from './site-builder';
import { expandSnippets, walkBlocks } from './site-library';
import { pagePreview } from './page-presentation';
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
export function pageDoors(site: SiteDefinition, id?: string, hall?: number) {
  const current = site.pages.find((p) => p.id === id);
  const blocks = current
    ? expandSnippets(site, [
        ...(site.templates.find((t) => t.id === current.templateId)?.blocks || []),
        ...current.blocks,
      ])
    : [];
  const linked = new Set(
    walkBlocks(blocks)
      .filter((b) => !b.settings.embedSite || b.settings.embedSite === site.id)
      .map((b) => b.settings.pageId),
  );
  for (const block of walkBlocks(blocks)) {
    if (block.settings.embedSite && block.settings.embedSite !== site.id) continue;
    const paths = [
      block.href,
      ...(block.settings.navigationLinks || []).map((n) => n.path),
      ...Array.from(block.text.matchAll(/\]\((\/[^\s)]*)\)/g), (match) => match[1]),
    ];
    for (const path of paths) {
      const target = site.pages.find((p) => p.path === path.split(/[?#]/)[0]);
      if (target) linked.add(target.id);
    }
  }
  const selected = site.pages.filter(
    (p) =>
      p.id !== current?.id &&
      (current
        ? pageParent(site, p)?.id === current.id || linked.has(p.id)
        : p.path === '/' || pageParent(site, p)?.path === '/'),
  );
  const generated = spatialDoors(
    selected.map((p) => {
      const blocks = expandSnippets(site, [
        ...(site.templates.find((t) => t.id === p.templateId)?.blocks || []),
        ...p.blocks,
      ]);
      const preview = pagePreview(p, blocks);
      return {
        key: p.id,
        position: site.pages.indexOf(p),
        title: p.title,
        subtitle: p.path,
        note: preview.description.slice(0, 1000),
        imageUrl: preview.imageUrl,
      };
    }),
    hall,
  );
  // A saved arrangement remains authoritative. Generating a library view never writes it.
  if (
    site.pagePalace &&
    selected.length &&
    selected.every((p) => Object.values(site.pagePalace!.pages).includes(p.id))
  ) {
    const ids = new Map(
      Object.entries(site.pagePalace.pages).map(([object, page]) => [page, object]),
    );
    // Apply saved placement coordinates while retaining the generated address space.
    // Room layouts with custom geometry are used only when every visible page is placed.
    const chosen = selected
      .map((p) => ({ p, object: ids.get(p.id)! }))
      .filter(({ object }) => site.pagePalace!.layout.placements[object]);
    if (chosen.length === selected.length) {
      generated.targets = {};
      generated.layout = structuredClone(site.pagePalace.layout);
      generated.halls = [0];
      generated.hall = 0;
      generated.items = chosen.map(({ p, object }) => {
        const blocks = expandSnippets(site, [
          ...(site.templates.find((t) => t.id === p.templateId)?.blocks || []),
          ...p.blocks,
        ]);
        const preview = pagePreview(p, blocks),
          placement = generated.layout.placements[object];
        generated.targets[object] = p.id;
        return {
          id: object,
          title: p.title,
          note: preview.description.slice(0, 1000),
          imageUrl: preview.imageUrl,
          subtitle: p.path,
          room: generated.layout.rooms.findIndex((r) => r.id === placement.room),
        };
      });
    }
  }
  return generated;
}
export function pageTrail(site: SiteDefinition, page?: SitePage): SitePage[] {
  return page ? [...pageTrail(site, pageParent(site, page)), page] : [];
}
