import { canvasFrame, toCanvas } from '../lib/visual-adapter';
import test from 'node:test';
import assert from 'node:assert/strict';
import { blankSite, newBlock, siteSchema, siteChrome } from '../lib/site-builder';
import { duplicatePage, reviewFormats } from '../lib/page-formats';
import { mergeDocument } from '../lib/document-operations';
import { renamePage, removePage, movePage } from '../lib/page-navigation';
import { rewriteContentPackage, type ContentPackage } from '../lib/content-package';
function packageFixture(): ContentPackage {
  const site = blankSite('source', 'Source');
  site.pages[0].spatial = { x: 0, z: 0, ports: { article: 1 } };
  site.pages[0].blocks = [
    {
      ...newBlock('markdown'),
      text: 'A local [article](/article) and [external](https://example.com/article)',
    },
    { ...newBlock('button'), title: 'Read', href: '/article', settings: { pageId: 'article' } },
  ];
  site.pages.push({
    ...structuredClone(site.pages[0]),
    id: 'article',
    path: '/article',
    title: 'Article',
    blocks: [{ ...newBlock('markdown'), text: 'Its own words.' }],
  });
  site.pages.push(duplicatePage(site, site.pages[1]));
  return {
    format: 'in-between-content',
    schemaVersion: 1,
    site,
    resources: [],
    links: [],
    assets: [],
    palaces: [],
  };
}
test('merging namespaces internal identities and links while preserving the destination and source', () => {
  const pack = packageFixture(),
    target = blankSite('destination', 'Destination'),
    original = JSON.stringify(pack),
    prior = structuredClone(target.pages[0]);
  const kit = mergeDocument(pack, target, 'notes');
  assert.ok(siteSchema.safeParse(kit.site).success);
  assert.equal(JSON.stringify(pack), original);
  assert.deepEqual(kit.site.pages[0], prior);
  assert.equal(kit.site.theme.background, target.theme.background);
  assert.equal(kit.site.pages.length, 4);
  const added = kit.site.pages[1],
    article = kit.site.pages[2],
    copy = kit.site.pages[3];
  assert.equal(added.path, '/notes');
  assert.equal(article.path, '/notes/article');
  assert.equal(added.blocks[1].settings.pageId, article.id);
  assert.deepEqual(added.spatial?.ports, { [article.id]: 1 });
  assert.equal(added.blocks[1].href, '/notes/article');
  assert.match(added.blocks[0].text, /\]\(\/notes\/article\)/);
  assert.match(added.blocks[0].text, /https:\/\/example.com\/article/);
  assert.equal(copy.formatLink!.parentId, article.id);
  assert.equal(copy.formatLink!.map[article.blocks[0].id], copy.blocks[0].id);
});
test('merges refuse collisions and keep imported formats independent from destination formats', () => {
  const pack = packageFixture(),
    target = blankSite('target', 'Target');
  target.pages.push({
    ...structuredClone(target.pages[0]),
    id: 'existing',
    path: '/notes',
    title: 'Existing',
  });
  assert.throws(() => mergeDocument(pack, target, 'notes'), /already in use/);
});
test('stable destinations and legacy internal links survive renaming a parent with subpages', () => {
  const site = packageFixture().site;
  site.pages.push({
    ...structuredClone(site.pages[1]),
    id: 'child',
    path: '/article/chapter',
    title: 'Chapter',
  });
  const renamed = renamePage(site, 'article', '/writing');
  assert.equal(renamed.pages.find((p) => p.id === 'child')!.path, '/writing/chapter');
  assert.equal(renamed.pages[0].blocks[1].settings.pageId, 'article');
  assert.equal(renamed.pages[0].blocks[1].href, '/writing');
  assert.match(renamed.pages[0].blocks[0].text, /\]\(\/writing\)/);
  assert.ok(siteSchema.safeParse(renamed).success);
});
test('moving and deleting pages never leaves an invalid format parent or stable destination', () => {
  const site = packageFixture().site,
    copy = site.pages[2];
  const moved = movePage(site, copy.id, 'article');
  assert.equal(moved.pages[2].path, '/article/article-copy');
  const removed = removePage(moved, 'article');
  assert.equal(removed.pages[0].blocks[1].settings.pageId, undefined);
  assert.equal(removed.pages[2 - 1].formatLink, undefined);
  assert.ok(siteSchema.safeParse(removed).success);
  assert.throws(() => movePage(moved, 'article', copy.id), /own parent/);
});
test('legacy page templates materialise independent content but continue following their format', () => {
  const pack = packageFixture(),
    site = pack.site;
  site.templates[0].blocks = [{ ...newBlock('heading'), title: 'Shared starting title' }];
  site.pages[1].templateId = site.templates[0].id;
  const copy = duplicatePage(site, site.pages[1]);
  site.pages.push(copy);
  assert.equal(copy.templateId, '');
  copy.blocks[0].title = 'Own title';
  const next = structuredClone(site);
  next.templates[0].blocks[0].settings.width = 'reading';
  const updated = reviewFormats(site, next);
  assert.ok(updated.impacts.some((i) => i.pageId === copy.id));
  assert.equal(updated.site.pages.at(-1)!.blocks[0].title, 'Own title');
  assert.equal(updated.site.pages.at(-1)!.blocks[0].settings.width, 'reading');
});
test('content transport preserves authored words and rewrites owned entry links only inside local URLs', () => {
  const pack = packageFixture();
  const old = crypto.randomUUID(),
    next = crypto.randomUUID();
  pack.site.name = 'constructor';
  pack.site.pages[0].blocks[0].title = old;
  pack.site.pages[0].blocks[0].text = `constructor [entry](/sites/source/article?entry=${old}) [external](https://example.com/${old})`;
  const transported = rewriteContentPackage(pack, 'copy', { [old]: next }) as {
    site: typeof pack.site;
  };
  assert.equal(transported.site.name, 'constructor (transferred)');
  assert.equal(transported.site.pages[0].blocks[0].title, old);
  assert.match(
    transported.site.pages[0].blocks[0].text,
    new RegExp('/sites/copy/article\\?entry=' + next),
  );
  assert.match(transported.site.pages[0].blocks[0].text, new RegExp('https://example.com/' + old));
});
test('custom inherited menus survive page copying, renaming, canvas round trips and document merging', () => {
  const pack = packageFixture();
  pack.site.templates[0].navigation = [{ label: 'The article', path: '/article' }];
  pack.site.pages[1].templateId = pack.site.templates[0].id;
  const copied = duplicatePage(pack.site, pack.site.pages[1]);
  pack.site.pages.push(copied);
  assert.equal(copied.templateId, '');
  assert.equal(copied.frame.navigation![0].path, '/article');
  assert.deepEqual(siteChrome(pack.site).rules.at(-1)!.navigation, copied.frame.navigation);
  const emptyMenu = structuredClone(pack.site);
  emptyMenu.pages.at(-1)!.frame.navigation = [];
  assert.deepEqual(siteChrome(emptyMenu).rules.at(-1)!.navigation, []);
  assert.deepEqual(
    canvasFrame(toCanvas(copied.blocks, copied.frame)).navigation,
    copied.frame.navigation,
  );
  const moved = renamePage(pack.site, 'article', '/new-article');
  assert.equal(moved.pages.at(-1)!.frame.navigation![0].path, '/new-article');
  const merged = mergeDocument(pack, blankSite('target-menu', 'Target'), 'folder');
  assert.equal(merged.site.pages.at(-1)!.frame.navigation![0].path, '/folder/article');
});
test('merging remaps page directories and in-page actions targeting inherited template sections', () => {
  const pack = packageFixture(),
    section = { ...newBlock('heading'), title: 'Inherited target' };
  pack.site.templates[0].blocks = [section];
  pack.site.pages[1].templateId = pack.site.templates[0].id;
  pack.site.pages[1].blocks = [
    { ...newBlock('button'), settings: { action: 'scroll', targetId: section.id } },
    { ...newBlock('pages'), settings: { parentPath: '/article' } },
  ];
  const merged = mergeDocument(pack, blankSite('target-links', 'Target'), 'notes');
  const article = merged.site.pages.find((p) => p.path === '/notes/article')!,
    template = merged.site.templates.find((t) => t.id === article.templateId)!;
  assert.equal(article.blocks[0].settings.targetId, template.blocks[0].id);
  assert.equal(article.blocks[1].settings.parentPath, '/notes/article');
});
