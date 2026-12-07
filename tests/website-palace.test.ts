import test from 'node:test';
import assert from 'node:assert/strict';
import { blankSite, siteSchema } from '../lib/site-builder';
import { arrangeWebsite, palacePages } from '../lib/website-palace';
import { renamePage, removePage } from '../lib/page-navigation';
import {
  pageGraph,
  navigationRoom,
  connectPages,
  disconnectPages,
  graphPositions,
} from '../lib/page-graph';
import { movePage } from '../lib/page-navigation';
import { newBlock } from '../lib/site-builder';
import { palaceLayout } from '../lib/palace-layout';
import { roomArchitecture, doorwayWidth } from '../lib/palace-architecture';

test('page graph edits change real links and hierarchy while preserving page identity, writing and shared designs', () => {
  const site = blankSite('rooms', 'Rooms');
  site.pages[0].blocks = [];
  for (const [id, path] of [
    ['notes', '/notes'],
    ['film', '/film'],
    ['child', '/film/notes'],
  ])
    site.pages.push({
      ...structuredClone(site.pages[0]),
      id,
      path,
      title: id,
      blocks: [{ ...newBlock('markdown'), text: 'Kept writing' }],
    });
  const before = structuredClone(site);
  const connected = connectPages(site, 'notes', 'film');
  assert.equal(connected.pages[1].blocks.at(-1)!.settings.pageId, 'film');
  const moved = movePage(connected, 'film', 'notes');
  assert.equal(moved.pages[2].path, '/notes/film');
  assert.equal(moved.pages[3].path, '/notes/film/notes');
  assert.equal(moved.pages[1].blocks.at(-1)!.href, '/notes/film');
  const graph = pageGraph(moved);
  assert.equal(graph.nodes.find((n) => n.page.id === 'child')!.depth, 3);
  assert.ok(graph.edges.some((e) => e.kind === 'child' && e.from === 'notes' && e.to === 'film'));
  assert.ok(graph.edges.some((e) => e.kind === 'link' && e.from === 'notes' && e.to === 'film'));
  const disconnected = disconnectPages(moved, 'notes', 'film');
  assert.ok(
    !pageGraph(disconnected).edges.some(
      (e) => e.kind === 'link' && e.from === 'notes' && e.to === 'film',
    ),
  );
  assert.equal(disconnected.pages[1].blocks[0].text, 'Kept writing');
  assert.ok(siteSchema.safeParse(disconnected).success);
  assert.deepEqual(site, before);
  assert.throws(() => movePage(moved, 'notes', 'child'), /own parent/);
  const shared = structuredClone(before);
  shared.pages[1].templateId = 'article';
  shared.templates[0].blocks = [{ ...newBlock('button'), href: '/film' }];
  assert.throws(() => disconnectPages(shared, 'notes', 'film'), /shared design/);
  const text = structuredClone(before);
  text.pages[1].blocks[0].text =
    'See [film](/film#part), keep [elsewhere](https://example.com/film) and ![photo](/film).';
  const unlinked = disconnectPages(text, 'notes', 'film');
  assert.equal(
    unlinked.pages[1].blocks[0].text,
    'See film, keep [elsewhere](https://example.com/film) and ![photo](/film).',
  );
  const reference = structuredClone(before);
  reference.pages[1].blocks[0].text =
    'Read [**this review**][film]. `Example [code](/film/notes)`\n\n[film]: </film#section> "Keep the title"\n\n```md\n[example](/film/notes)\n```';
  assert.deepEqual(
    pageGraph(reference)
      .edges.filter((e) => e.kind === 'link' && e.from === 'notes')
      .map((e) => e.to),
    ['film'],
  );
  const rewritten = renamePage(reference, 'film', '/reviews');
  assert.ok(
    rewritten.pages[1].blocks[0].text.includes('[film]: </reviews#section> "Keep the title"'),
  );
  assert.ok(rewritten.pages[1].blocks[0].text.includes('`Example [code](/film/notes)`'));
  assert.ok(rewritten.pages[1].blocks[0].text.includes('```md\n[example](/film/notes)\n```'));
  assert.ok(
    disconnectPages(reference, 'notes', 'film').pages[1].blocks[0].text.startsWith(
      'Read **this review**.',
    ),
  );
  reference.pages[1].blocks[0].text = '[Review][film] and ![Poster][film]\n\n[film]: /film';
  assert.equal(
    renamePage(reference, 'film', '/reviews').pages[1].blocks[0].text,
    '[Review](</reviews>) and ![Poster][film]\n\n[film]: /film',
  );
  assert.equal(
    disconnectPages(reference, 'notes', 'film').pages[1].blocks[0].text,
    'Review and ![Poster][film]\n\n[film]: /film',
  );
});

test('automatic rooms and graph positions are deterministic views of the same page connections, with bounded door rendering', () => {
  const site = blankSite('room-map', 'Rooms');
  site.pages[0].blocks = [];
  for (let i = 0; i < 20; i++)
    site.pages.push({
      ...structuredClone(site.pages[0]),
      id: 'p' + i,
      path: '/page-' + i,
      title: 'Page ' + i,
    });
  const before = structuredClone(site);
  const room = navigationRoom(site);
  assert.equal(room.count, 20);
  assert.equal(room.items.length, 8);
  assert.equal(room.layout.rooms.length, 1);
  assert.ok(palaceLayout.safeParse(room.layout).success);
  const architecture = roomArchitecture(room.layout, 0, room.items, true);
  assert.deepEqual(
    new Set(architecture.portals.map((p) => p.id)),
    new Set(room.items.map((i) => i.id)),
  );
  for (const [index, wall] of architecture.walls.entries()) {
    const openings = architecture.portals.filter((p) => p.wall === index);
    for (const segment of wall.segments) {
      assert.ok(segment.width > 0);
      for (const door of openings)
        assert.ok(
          segment.x + segment.width / 2 <= door.along - doorwayWidth / 2 + 0.001 ||
            segment.x - segment.width / 2 >= door.along + doorwayWidth / 2 - 0.001,
        );
    }
    assert.ok(
      Math.abs(
        wall.segments.reduce((sum, segment) => sum + segment.width, 0) +
          openings.length * doorwayWidth -
          wall.length,
      ) < 0.001,
    );
  }
  assert.deepEqual(room, navigationRoom(site));
  const reached = new Set<string>();
  for (let page = 0; page < 3; page++)
    for (const id of Object.values(navigationRoom(site, undefined, page).targets)) reached.add(id);
  assert.equal(reached.size, 20);
  const child = navigationRoom(site, 'p1');
  assert.deepEqual(Object.values(child.targets), [site.pages[0].id]);
  const moved = movePage(site, 'p1', 'p0');
  assert.equal(navigationRoom(moved, 'p1').current.depth, 2);
  assert.ok(Object.values(navigationRoom(moved, 'p0').targets).includes('p1'));
  const positions = graphPositions(pageGraph(moved));
  assert.ok(positions.get('p1')!.y > positions.get('p0')!.y);
  assert.equal(
    new Set([...positions.values()].map((p) => p.x + ':' + p.y)).size,
    moved.pages.length,
  );
  assert.deepEqual(
    [...positions],
    [...graphPositions(pageGraph(siteSchema.parse(JSON.parse(JSON.stringify(moved)))))],
  );
  assert.deepEqual(site, before);
});
test('palace page identity survives moving URLs and deletion cleans placements', () => {
  const site = blankSite('spatial', 'Spatial');
  site.pages.push({
    ...structuredClone(site.pages[0]),
    id: 'article',
    path: '/article',
    title: 'Article',
  });
  site.pagePalace = arrangeWebsite(site);
  const object = Object.keys(site.pagePalace.pages).find(
    (k) => site.pagePalace!.pages[k] === 'article',
  )!;
  site.pagePalace.layout.placements[object] = { room: 'atrium', x: 1, z: 2, yaw: 0 };
  assert.ok(siteSchema.safeParse(site).success);
  const moved = renamePage(site, 'article', '/renamed');
  assert.equal(
    palacePages(moved, moved.pagePalace!).find((m) => m.id === object)!.subtitle,
    '/renamed',
  );
  const removed = removePage(moved, 'article');
  assert.equal(removed.pagePalace!.pages[object], undefined);
  assert.equal(removed.pagePalace!.layout.placements[object], undefined);
  const bad = structuredClone(site);
  bad.pagePalace!.pages[object] = 'missing';
  assert.equal(siteSchema.safeParse(bad).success, false);
});

test('merging namespaces page palace objects and retains destination room locations', async () => {
  const { mergeDocument } = await import('../lib/document-operations');
  const source = blankSite('incoming', 'Incoming');
  source.pagePalace = arrangeWebsite(source);
  const object = Object.keys(source.pagePalace.pages)[0];
  source.pagePalace.layout.placements[object] = { room: 'atrium', x: 2, z: 1, yaw: 0 };
  const target = blankSite('destination', 'Destination');
  target.pagePalace = arrangeWebsite(target);
  const merged = mergeDocument(
    {
      format: 'in-between-content',
      schemaVersion: 1,
      site: source,
      resources: [],
      links: [],
      palaces: [],
      assets: [],
    },
    target,
    'notes',
  ).site;
  assert.equal(merged.pagePalace!.layout.rooms.length, 6);
  const incoming = merged.pages.find((p) => p.path === '/notes')!;
  const mapped = Object.entries(merged.pagePalace!.pages).find(([, id]) => id === incoming.id)!;
  assert.notEqual(mapped[0], object);
  assert.equal(merged.pagePalace!.layout.placements[mapped[0]].x, 2);
  assert.ok(siteSchema.safeParse(merged).success);
});

test('palace objects use the same presentation resolver as ordinary embeds', async () => {
  const { pagePreview } = await import('../lib/page-presentation');
  const { newBlock } = await import('../lib/site-builder');
  const site = blankSite('presentations', 'Presentations'),
    page = site.pages[0];
  const first = { ...newBlock('markdown'), text: 'Representative writing' },
    other = { ...newBlock('markdown'), text: 'Other writing' };
  page.blocks = [first, other];
  page.presentation = { mode: 'component', blockId: first.id };
  const objects = arrangeWebsite(site);
  assert.equal(palacePages(site, objects)[0].note, pagePreview(page, page.blocks).description);
  assert.equal(palacePages(site, objects)[0].note, 'Representative writing');
  page.presentation = { mode: 'link' };
  assert.equal(palacePages(site, objects)[0].imageUrl, null);
  assert.equal(palacePages(site, objects)[0].note, 'Open this page');
});

test('disconnecting page links preserves a linked section rather than deleting its content', async () => {
  const { disconnectPageLink } = await import('../lib/page-navigation');
  const { newBlock } = await import('../lib/site-builder');
  const site = blankSite('edges', 'Edges');
  const section = {
    ...newBlock('hero'),
    title: 'Keep me',
    href: '/',
    settings: { pageId: site.pages[0].id },
  };
  site.pages[0].blocks = [section];
  const changed = disconnectPageLink(site, site.pages[0].id, section.id);
  assert.equal(changed.pages[0].blocks[0].title, 'Keep me');
  assert.equal(changed.pages[0].blocks[0].settings.pageId, undefined);
  assert.equal(site.pages[0].blocks[0].settings.pageId, site.pages[0].id);
});

test('automatic embeds retain whole application groups and deleted display references recover safely', async () => {
  const { libraryForSite } = await import('../lib/page-design');
  const { presentationBlocks, reconcilePagePresentations } =
    await import('../lib/page-presentation');
  const site = blankSite('groups', 'Groups'),
    page = site.pages[0];
  const group = libraryForSite(site)
    .find((item) => item.type === 'application-shop')!
    .make();
  group.title = 'My renamed shop';
  page.blocks = [group];
  const invalid = structuredClone(site);
  invalid.pages[0].blocks[0].kind = 'tabs';
  assert.equal(siteSchema.safeParse(invalid).success, false);
  assert.equal(presentationBlocks(page, page.blocks).blocks[0].id, group.id);
  page.presentation = { mode: 'component', blockId: group.children[0].id };
  group.children.shift();
  assert.equal(siteSchema.safeParse(site).success, false);
  reconcilePagePresentations(site);
  assert.equal(page.presentation.blockId, undefined);
  assert.ok(siteSchema.safeParse(site).success);
});
