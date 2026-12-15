import { test } from 'node:test';
import assert from 'node:assert/strict';
import { blankSite, newBlock, siteSchema, siteChrome, themePackSchema } from '../lib/site-builder';
import {
  layoutPresets,
  pageRegions,
  libraryForSite,
  freshBlocks,
  capturePagePreset,
} from '../lib/page-design';
import { toCanvas, fromCanvas, canvasFrame, encodeCanvasBlocks } from '../lib/visual-adapter';

test('all quick-start layouts produce valid sites with independent frame choices', () => {
  const shapes = new Set<string>();
  for (const preset of layoutPresets) {
    const site = blankSite('layout-test', 'Layout test');
    const design = preset.build();
    site.pages[0].blocks = design.blocks;
    site.pages[0].frame = design.frame;
    assert.equal(siteSchema.safeParse(site).success, true, preset.id);
    const data = toCanvas(design.blocks, design.frame);
    assert.deepEqual(canvasFrame(data), design.frame);
    assert.deepEqual(pageRegions(fromCanvas(data)), pageRegions(design.blocks), preset.id);
    const shape = (blocks: typeof design.blocks): unknown[] =>
      blocks.map((b) => ({ kind: b.kind, settings: b.settings, children: shape(b.children) }));
    shapes.add(JSON.stringify({ frame: design.frame, blocks: shape(design.blocks) }));
    const independent = preset.build();
    assert.notEqual(independent.frame, design.frame);
  }
  assert.equal(
    shapes.size,
    layoutPresets.length,
    'Content changes must not create duplicate page shapes',
  );
});
test('frame edges survive canvas round trips and movement back into content clears docking', () => {
  const nav = {
    ...newBlock('navigation'),
    settings: { navigationEdge: 'left' as const, navigationMode: 'collapsible' as const },
  };
  const data = toCanvas([nav]);
  assert.equal(data.content.length, 0);
  assert.equal((data.root.props!.left as unknown[]).length, 1);
  const saved = fromCanvas(data)[0];
  assert.equal(saved.settings.navigationEdge, 'left');
  const flow = fromCanvas({ root: { props: {} }, content: encodeCanvasBlocks([nav]) })[0];
  assert.equal(flow.settings.navigationEdge, 'flow');
  const invalid = toCanvas([]);
  invalid.root.props!.top = encodeCanvasBlocks([newBlock('markdown')]);
  assert.throws(() => fromCanvas(invalid), /Only link groups/);
});
test('reusable components preserve type, clone nested identities, and page frames override templates', () => {
  const site = blankSite('presets', 'Presets');
  const layout = layoutPresets
    .find((p) => p.id === 'magazine')!
    .build()
    .blocks.find((b) => b.kind === 'layout')!;
  site.templates[0].blocks = [layout];
  const entry = libraryForSite(site).find((p) => p.category === 'saved')!;
  const first = entry.make(),
    second = entry.make();
  assert.notEqual(first.id, second.id);
  assert.notEqual(first.children[0].id, second.children[0].id);
  const { kind: _kind, ...props } = first;
  void _kind;
  const data = {
    root: { props: {} },
    content: [
      { type: entry.type, props: { ...props, children: encodeCanvasBlocks(first.children) } },
    ],
  };
  const result = fromCanvas(data)[0];
  assert.equal(result.kind, 'layout');
  assert.equal(result.children.length, 2);
  assert.notEqual(freshBlocks([layout])[0].id, layout.id);
  site.pages[0].templateId = site.templates[0].id;
  site.templates[0].navigationStyle = 'sidebar';
  site.pages[0].frame.navigationStyle = 'bottom';
  assert.equal(siteChrome(site).rules[0].navigationStyle, 'bottom');
});

test('page presets capture inherited sections, menu links and page-specific frame choices', () => {
  const site = blankSite('sharing', 'Sharing');
  const page = site.pages[0];
  page.templateId = 'article';
  page.frame = { navigationStyle: 'none', composition: 'dashboard' };
  const preset = capturePagePreset(site, page, 'Reusable page', 'shared-page');
  assert.equal(preset.blocks.length, site.templates[0].blocks.length + page.blocks.length);
  assert.equal(preset.navigationStyle, 'none');
  assert.equal(preset.composition, 'dashboard');
  assert.deepEqual(preset.navigation, site.navigation);
  assert.notEqual(preset.blocks[0].id, site.templates[0].blocks[0].id);
  site.templates.push(preset);
  site.pages[0].templateId = preset.id;
  site.pages[0].blocks = [];
  site.pages[0].frame = { navigationStyle: 'inherit', composition: 'inherit' };
  assert.equal(siteSchema.safeParse(site).success, true);
});

test('theme sharing contains appearance only and rejects executable or private extras', () => {
  const site = blankSite('theme', 'Theme');
  const pack = { format: 'in-between-theme', schemaVersion: 1, theme: site.theme };
  assert.equal(themePackSchema.safeParse(pack).success, true);
  assert.equal(themePackSchema.safeParse({ ...pack, posts: [{ body: 'private' }] }).success, false);
  assert.equal(
    themePackSchema.safeParse({
      ...pack,
      theme: { ...site.theme, background: 'url(javascript:alert(1))' },
    }).success,
    false,
  );
});
