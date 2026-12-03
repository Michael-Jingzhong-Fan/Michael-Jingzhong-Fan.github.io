import test from 'node:test';
import assert from 'node:assert/strict';
import { blankSite, siteSchema } from '../lib/site-builder';
import { arrangeWebsite, palacePages } from '../lib/website-palace';
import { renamePage, removePage } from '../lib/page-navigation';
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

test('application dock presets remain ordinary reusable modules with valid collections', async () => {
  const { libraryForSite, libraryKind } = await import('../lib/page-design');
  const { blockSchema } = await import('../lib/site-builder');
  const { resourcePresets } = await import('../lib/records');
  const applications = libraryForSite(blankSite('apps', 'Apps')).filter((a) =>
    a.type.startsWith('application-'),
  );
  assert.ok(applications.length >= 7);
  for (const item of applications) {
    const block = item.make();
    assert.equal(libraryKind(item.type), block.kind);
    assert.equal(item.kind, block.kind);
    assert.ok(blockSchema.safeParse(block).success);
    for (const part of block.children.length ? block.children : [block])
      assert.ok(resourcePresets.some((p) => p.id === part.settings.resourcePreset));
  }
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
