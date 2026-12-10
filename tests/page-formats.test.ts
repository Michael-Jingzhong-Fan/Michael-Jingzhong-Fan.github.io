import test from 'node:test';
import assert from 'node:assert/strict';
import { blankSite, newBlock, siteSchema } from '../lib/site-builder';
import { duplicatePage, reviewFormats, changedFormat, detachPage } from '../lib/page-formats';
function fixture() {
  const site = blankSite('formats', 'Formats');
  site.pages[0].spatial = { x: 0, z: 0, ports: {} };
  site.pages[0].blocks = [
    {
      ...newBlock('layout'),
      children: [{ ...newBlock('markdown'), title: 'Original', text: 'Original copy' }],
    },
  ];
  const child = duplicatePage(site, site.pages[0]);
  child.title = 'Second article';
  child.blocks[0].children[0].text = 'Independent article';
  site.pages.push(child);
  return site;
}
test('copying a page preserves nesting and links its format while giving every component fresh identity', () => {
  const site = fixture(),
    p = site.pages[1];
  assert.ok(siteSchema.safeParse(site).success);
  assert.notEqual(p.blocks[0].id, site.pages[0].blocks[0].id);
  assert.equal(p.spatial, undefined, 'A copied page must receive its own room placement.');
  assert.equal(p.formatLink?.parentId, site.pages[0].id);
  assert.equal(p.formatLink?.map[site.pages[0].blocks[0].id], p.blocks[0].id);
});
test('content edits never propagate; reviewed format changes preserve each article copy', () => {
  const before = fixture(),
    next = structuredClone(before);
  next.pages[0].blocks[0].children[0].text = 'Base text changed';
  assert.deepEqual(changedFormat(before.pages[0], next.pages[0]), []);
  next.pages[0].blocks[0].children.unshift({
    ...newBlock('heading'),
    title: 'A local section',
    settings: { authoringLayer: 'content' },
  });
  assert.deepEqual(changedFormat(before.pages[0], next.pages[0]), []);
  assert.equal(reviewFormats(before, next).site.pages[1].blocks[0].children.length, 1);
  next.pages[0].blocks[0].settings.columns = 3;
  const plan = reviewFormats(before, next);
  assert.equal(plan.impacts.length, 1);
  assert.equal(plan.site.pages[1].blocks[0].settings.columns, 3);
  assert.equal(plan.site.pages[1].blocks[0].children[0].text, 'Independent article');
  // A content section copied later still shares its design, without sharing
  // writing or rearranging the copy's independently ordered content.
  const local = fixture();
  local.pages = [local.pages[0]];
  local.pages[0].blocks[0].children[0].settings.authoringLayer = 'content';
  local.pages[0].blocks[0].children.push({
    ...newBlock('heading'),
    title: 'Another note',
    settings: { authoringLayer: 'content' },
  });
  const copy = duplicatePage(local, local.pages[0]);
  copy.blocks[0].children.reverse();
  copy.blocks[0].children[1].text = 'Private writing';
  local.pages.push(copy);
  const styled = structuredClone(local);
  styled.pages[0].blocks[0].children[0].settings.appearance = { align: 'center' };
  const inherited = reviewFormats(local, styled);
  assert.equal(inherited.impacts.length, 1);
  assert.equal(inherited.site.pages[1].blocks[0].children[1].text, 'Private writing');
  assert.equal(inherited.site.pages[1].blocks[0].children[1].settings.appearance?.align, 'center');
  assert.equal(inherited.site.pages[1].blocks[0].children[0].title, 'Another note');
});
test('declining one component remembers that exception but still reviews a later different component', () => {
  const before = fixture(),
    next = structuredClone(before),
    base = next.pages[0];
  base.blocks[0].settings.columns = 3;
  const kept = reviewFormats(before, next, [{ pageId: before.pages[1].id, units: [] }], false).site;
  assert.equal(
    kept.pages[1].blocks[0].settings.columns,
    before.pages[1].blocks[0].settings.columns,
  );
  const again = structuredClone(kept);
  again.pages[0].blocks[0].settings.columns = 1;
  assert.equal(reviewFormats(kept, again).impacts.length, 0);
  const other = structuredClone(kept);
  other.pages[0].blocks[0].children[0].layout = 'list';
  assert.equal(reviewFormats(kept, other).impacts[0].units[0].id, base.blocks[0].children[0].id);
});
test('format graphs propagate transitively and detached pages become independent bases', () => {
  const before = fixture();
  const grand = duplicatePage(before, before.pages[1]);
  before.pages.push(grand);
  const next = structuredClone(before);
  next.pages[0].frame.navigationStyle = 'none';
  const plan = reviewFormats(before, next);
  assert.equal(plan.impacts.length, 2);
  assert.equal(plan.site.pages[2].frame.navigationStyle, 'none');
  const detached = detachPage(before, before.pages[1].id);
  const changed = structuredClone(detached);
  changed.pages[0].frame.navigationStyle = 'none';
  assert.equal(reviewFormats(detached, changed).impacts.length, 0);
});
test('graph contracts reject missing bases, cycles and aliasing a component to two source components', () => {
  const site = fixture();
  site.pages[0].formatLink = { parentId: site.pages[1].id, map: {}, fragments: [] };
  assert.equal(siteSchema.safeParse(site).success, false);
  delete site.pages[0].formatLink;
  site.pages[1].formatLink!.parentId = 'missing';
  assert.equal(siteSchema.safeParse(site).success, false);
  site.pages[1].formatLink!.parentId = site.pages[0].id;
  site.pages[1].formatLink!.map.second = site.pages[1].blocks[0].id;
  assert.equal(siteSchema.safeParse(site).success, false);
});
test('adding and removing sections transfers identities safely while kept local content survives', () => {
  const before = fixture(),
    next = structuredClone(before);
  next.pages[0].blocks.push({ ...newBlock('image'), title: 'New image' });
  const plan = reviewFormats(before, next);
  assert.equal(plan.site.pages[1].blocks.length, 2);
  assert.notEqual(plan.site.pages[1].blocks[1].id, next.pages[0].blocks[1].id);
  const next2 = structuredClone(plan.site);
  next2.pages[0].blocks.pop();
  assert.equal(reviewFormats(plan.site, next2).site.pages[1].blocks.length, 1);
});
test('review plans allocate stable descendant identities across repeated reviews', () => {
  const before = fixture();
  before.pages.push(duplicatePage(before, before.pages[1]));
  const next = structuredClone(before);
  next.pages[0].blocks.push({ ...newBlock('markdown'), title: 'Added' });
  const a = reviewFormats(before, next),
    b = reviewFormats(before, next);
  assert.deepEqual(a.site, b.site);
  assert.deepEqual(a.impacts, b.impacts);
});
test('local structural edits fragment only the corresponding shared component', () => {
  const before = fixture(),
    next = structuredClone(before);
  next.pages[1].blocks[0].settings.columns = 3;
  const local = reviewFormats(before, next).site;
  assert.ok(local.pages[1].formatLink!.fragments.includes(before.pages[0].blocks[0].id));
  const again = structuredClone(local);
  again.pages[0].blocks[0].settings.columns = 1;
  assert.equal(reviewFormats(local, again).impacts.length, 0);
});

test('shared text-editor formatting preserves local writing and language rather than treating them as layout', () => {
  const before = blankSite('editor-formats', 'Editor formats');
  before.pages[0].blocks = [
    {
      ...newBlock('text-editor'),
      settings: { editorText: 'Base note', editorSyntax: 'markdown', editorWrap: true },
    },
  ];
  const child = duplicatePage(before, before.pages[0]);
  child.blocks[0].settings.editorText = 'My independent Python solution';
  child.blocks[0].settings.editorSyntax = 'python';
  before.pages.push(child);
  const after = structuredClone(before);
  after.pages[0].blocks[0].settings.editorText = 'New base text';
  assert.deepEqual(changedFormat(before.pages[0], after.pages[0]), []);
  after.pages[0].blocks[0].settings.editorWrap = false;
  const plan = reviewFormats(before, after);
  assert.equal(plan.impacts.length, 1);
  assert.equal(plan.site.pages[1].blocks[0].settings.editorText, 'My independent Python solution');
  assert.equal(plan.site.pages[1].blocks[0].settings.editorSyntax, 'python');
  assert.equal(plan.site.pages[1].blocks[0].settings.editorWrap, false);
});
