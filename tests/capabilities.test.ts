import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { capabilityKinds } from '../lib/capabilities';
import { siteSchema, blockSchema, blankSite, newBlock, resolveBlocks } from '../lib/site-builder';
import { resourcePresets } from '../lib/records';
import {
  captureSnippet,
  linkedInstance,
  nextSnippetVersion,
  detachInstance,
  walkBlocks,
  instanceUpdates,
  upgradeInstances,
} from '../lib/site-library';
import {
  exportLibrary,
  exportPageTemplate,
  installLibrary,
  reviewLibrary,
} from '../lib/library-packs';
import { libraryForSite, libraryKind, freshBlocks } from '../lib/page-design';
test('shared capability documents agree with Rust validation fixtures', () => {
  const cases = JSON.parse(readFileSync('tests/fixtures/capability-sites.json', 'utf8')) as {
    name: string;
    valid: boolean;
    site: unknown;
  }[];
  for (const c of cases) assert.equal(siteSchema.safeParse(c.site).success, c.valid, c.name);
});
test('editor catalog factories retain canvas types and valid application connections, including saved presets', () => {
  const site = blankSite('registry', 'Registry');
  site.snippets = [captureSnippet({ ...newBlock('markdown'), title: 'Reusable' }, 'Reusable')];
  for (const kind of ['game', 'page-embed', 'webpage'] as const)
    site.templates.push({
      id: 'preset-' + kind,
      name: kind,
      composition: 'stack',
      navigationStyle: 'inherit',
      navigation: [],
      blocks: [newBlock(kind)],
    });
  const library = libraryForSite(site);
  const interfaceLibrary = libraryForSite({ ...site, id: 'studio-interface' });
  for (const kind of capabilityKinds) {
    // Entry fragments and legacy navigation remain decoder capabilities; new menus are composed groups.
    if (['personal-entry-tools', 'personal-artwork', 'navigation'].includes(kind)) {
      assert.ok(!library.some((i) => i.kind === kind));
      continue;
    }
    assert.ok(
      (kind.startsWith('interface-') ? interfaceLibrary : library).some((i) => i.kind === kind),
      kind,
    );
    if (kind.startsWith('interface-')) assert.ok(!library.some((i) => i.kind === kind));
  }
  for (const item of [
    ...library,
    ...interfaceLibrary.filter((i) => i.kind.startsWith('interface-')),
  ]) {
    const block = item.make();
    assert.equal(libraryKind(item.type), block.kind, item.type);
    assert.equal(item.kind, block.kind, item.type);
    if (item.type.startsWith('application-')) {
      assert.ok(blockSchema.safeParse(block).success, item.type);
      for (const part of walkBlocks([block]).filter((b) => b.kind === 'records'))
        assert.ok(
          resourcePresets.some((p) => p.id === part.settings.resourcePreset),
          item.type,
        );
    }
  }
});
test('pinned versions, overrides, detach and duplication preserve independent identities and actions', () => {
  const site = blankSite('reuse', 'Reuse');
  const root = newBlock('layout'),
    heading = { ...newBlock('heading'), title: 'Original' };
  root.children = [
    heading,
    { ...newBlock('button'), settings: { action: 'scroll', targetId: heading.id } },
  ];
  const component = captureSnippet(root, 'Section');
  component.versions[0].inputs = [
    { id: 'heading', label: 'Heading', targetId: heading.id, property: 'title' },
  ];
  site.snippets = [component];
  const first = linkedInstance(component),
    second = linkedInstance(component);
  first.settings.overrides = { heading: 'First instance' };
  site.pages[0].blocks = [first, second];
  const changed = structuredClone(root);
  changed.children[0].title = 'Updated default';
  component.versions.push(nextSnippetVersion(component, changed, component.versions[0].inputs));
  const rendered = resolveBlocks(site, site.pages[0]);
  assert.equal(rendered[0].children[0].title, 'First instance');
  assert.equal(rendered[1].children[0].title, 'Original');
  second.settings.snippetVersion = 2;
  assert.equal(resolveBlocks(site, site.pages[0])[1].children[0].title, 'Updated default');
  const detached = detachInstance(site, first);
  assert.equal(detached.kind, 'layout');
  assert.equal(detached.children[1].settings.targetId, detached.children[0].id);
  const duplicate = freshBlocks([detached])[0];
  assert.equal(duplicate.children[1].settings.targetId, duplicate.children[0].id);
  assert.notEqual(duplicate.children[0].id, detached.children[0].id);
  assert.equal(instanceUpdates(site, component).length, 1);
  upgradeInstances(site, component);
  assert.equal(first.settings.snippetVersion, 2);
  assert.equal(first.settings.overrides?.heading, 'First instance');
  assert.equal(component.versions[0].root.children[0].title, 'Original');
  assert.equal(new Set(walkBlocks(rendered).map((b) => b.id)).size, walkBlocks(rendered).length);
});
test('library packs carry transitive dependencies, remap IDs on repeated installation and report missing assets', () => {
  const site = blankSite('packs', 'Packs');
  const leaf = captureSnippet({ ...newBlock('markdown'), title: 'Inner' }, 'Inner');
  site.snippets = [leaf];
  const parent = captureSnippet(linkedInstance(leaf), 'Outer');
  site.snippets.push(parent);
  leaf.versions.push(
    nextSnippetVersion(
      leaf,
      { ...structuredClone(leaf.versions[0].root), text: 'Unreferenced later version' },
      leaf.versions[0].inputs,
    ),
  );
  const pack = exportLibrary(site, parent.id);
  assert.equal(pack.snippets.length, 2);
  assert.equal(pack.snippets.find((s) => s.id === leaf.id)!.versions.length, 1);
  assert.equal(JSON.stringify(pack).includes('Unreferenced later version'), false);
  const target = blankSite('target', 'Target');
  const first = installLibrary(target, pack),
    second = installLibrary(first, pack);
  assert.equal(second.snippets.length, 4);
  assert.equal(new Set(second.snippets.map((s) => s.id)).size, 4);
  assert.equal(siteSchema.safeParse(second).success, true);
  const image = captureSnippet(
    { ...newBlock('image'), imageUrl: '/api/media/00000000-0000-4000-8000-000000000001' },
    'Photo',
  );
  site.snippets.push(image);
  assert.equal(reviewLibrary(target, exportLibrary(site, image.id)).media.length, 1);
  const template = {
    ...structuredClone(site.templates[0]),
    blocks: [linkedInstance(leaf, 1), linkedInstance(leaf, 2)],
  };
  const templatePack = exportPageTemplate(site, template);
  assert.deepEqual(
    templatePack.snippets[0].versions.map((v) => v.version),
    [1, 2],
  );
  const installed = installLibrary(target, templatePack);
  assert.notEqual(installed.templates.at(-1)!.id, template.id);
  assert.equal(installed.templates.at(-1)!.blocks[0].settings.snippetId, installed.snippets[0].id);
});
