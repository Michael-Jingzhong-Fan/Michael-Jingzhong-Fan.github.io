import { test } from 'node:test';
import assert from 'node:assert/strict';
import { blankSite, newBlock, siteSchema } from '../lib/site-builder';
import { newText, newSection } from '../lib/section-layout';
import { pageView } from '../lib/magic-box';
import {
  editablePageGroups,
  pageGroupInfo,
  refreshPageGroup,
  pageLinksPreset,
} from '../lib/page-groups';
import { toCanvas, fromCanvas } from '../lib/visual-adapter';
import { captureSnippet } from '../lib/site-library';
const site = () => {
  const s = blankSite('groups', 'Groups');
  s.pages.push({ ...structuredClone(s.pages[0]), id: 'notes', path: '/notes', title: 'Notes' });
  return s;
};
test('legacy menus become editable ordinary children, retaining labels and edge through round trips', () => {
  const s = site(),
    old = {
      ...newBlock('navigation'),
      settings: {
        navigationEdge: 'left' as const,
        navigationLinks: [{ label: 'My notebook', path: '/notes' }],
      },
    };
  const [group] = editablePageGroups([old], s);
  assert.equal(group.kind, 'layout');
  assert.equal(group.id, old.id);
  assert.equal(group.children[0].kind, 'markdown');
  assert.equal(group.children[0].text, 'My notebook');
  assert.equal(group.children[0].settings.linkPageId, 'notes');
  assert.deepEqual(fromCanvas(toCanvas([group]))[0], group);
  assert.throws(() => captureSnippet(group, 'Dock'), /page template/);
  assert.doesNotThrow(() =>
    captureSnippet({ ...group, settings: { ...group.settings, navigationEdge: 'flow' } }, 'Menu'),
  );
  s.pages[0].blocks = [group];
  assert.equal(siteSchema.safeParse(s).success, true);
});
test('link inference never mutates layout; preview tiles refresh without acquiring docking', () => {
  const s = site(),
    group = newSection();
  group.settings.columns = 2;
  group.children = s.pages.map((p) => ({
    ...newText(),
    text: p.title,
    settings: { clickable: true, linkPageId: p.id },
  }));
  const before = JSON.stringify(group);
  assert.equal(pageGroupInfo(group, s)?.dockable, true);
  assert.equal(JSON.stringify(group), before);
  const tiles = { ...group, children: s.pages.map(pageView) };
  assert.equal(pageGroupInfo(tiles, s)?.mode, 'previews');
  assert.equal(pageGroupInfo(tiles, s)?.dockable, false);
  const fresh = refreshPageGroup(tiles, s);
  assert.equal(fresh.settings.navigationEdge, undefined);
  assert.equal(fresh.children[0].kind, 'page-embed');
  const same = newSection();
  same.children = [group.children[0], { ...group.children[0], id: 'second' }];
  assert.equal(pageGroupInfo(same, s), undefined);
});
test('manual refresh follows page changes while keeping existing image and text item identity', () => {
  const s = site();
  let group = pageLinksPreset(s);
  const note = group.children.find((b) => b.settings.linkPageId === 'notes')!;
  note.settings.appearance = { surface: 'accent' };
  const decoration = { ...newText(), text: 'Explore my world' };
  group.children.unshift(decoration);
  s.pages[1].title = 'Journal';
  s.pages[1].path = '/journal';
  s.pages.push({ ...structuredClone(s.pages[1]), id: 'art', path: '/art', title: 'Art' });
  group = refreshPageGroup(group, s);
  const updated = group.children.find((b) => b.settings.linkPageId === 'notes')!;
  assert.equal(updated.id, note.id);
  assert.equal(updated.text, 'Journal');
  assert.equal(updated.href, '/journal');
  assert.equal(updated.settings.appearance?.surface, 'accent');
  assert.equal(group.children[0].id, decoration.id);
  assert.equal(group.children.length, 4);
  s.pages = s.pages.filter((p) => p.id !== 'notes');
  group = refreshPageGroup(group, s);
  assert.equal(
    group.children.some((b) => b.settings.linkPageId === 'notes'),
    false,
  );
  s.pages[0].blocks = [group];
  assert.equal(siteSchema.safeParse(s).success, true);
});
