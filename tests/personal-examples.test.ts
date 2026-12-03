import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildExampleSite, examplePages } from '../lib/template-examples';
import { resourceDefinition, validateRecord } from '../lib/records';
import {
  filePath,
  fileInput,
  pathsConflict,
  afterFileSaved,
  moveFileTab,
} from '../lib/project-files';
import { siteSchema } from '../lib/site-builder';
test('filled personal examples use ordinary valid private sources and one shared cabinet/palace', () => {
  const kit = buildExampleSite('examples-test', {
    images: ['/api/media/00000000-0000-4000-8000-000000000001'],
    audio: '/api/assets/00000000-0000-4000-8000-000000000002',
  });
  assert.ok(siteSchema.safeParse(kit.site).success);
  assert.equal(kit.site.pages.length, examplePages.length + 1);
  assert.equal(Object.keys(kit.site.pagePalace!.pages).length, kit.site.pages.length);
  assert.equal(Object.keys(kit.site.pagePalace!.layout.placements).length, kit.site.pages.length);
  assert.equal(
    kit.site.pages.find((p) => p.path === '/film-note')!.blocks[1].settings.recordDesign
      ?.composition,
    'split',
  );
  for (const s of kit.resources) {
    assert.equal(s.definition.read, 'workspace');
    assert.ok(resourceDefinition.safeParse(s.definition).success);
    for (const r of s.records) assert.doesNotThrow(() => validateRecord(s.definition, r));
  }
  const cabinet = kit.site.pages.find((p) => p.path === '/keepsakes')!.blocks[1],
    palace = kit.site.pages.find((p) => p.path === '/palace')!.blocks[1];
  assert.equal(cabinet.settings.resourceId, palace.settings.resourceId);
  assert.equal(
    kit.site.pages.some((p) => p.blocks.some((b) => b.kind === 'feature')),
    false,
  );
  assert.equal(kit.resources.find((r) => r.definition.project)?.records.length, 3);
});
test('project paths prevent ambiguous trees and file tabs move without duplication', () => {
  for (const path of ['README.md', 'src/hello.ts', 'notes/a thought.md'])
    assert.ok(filePath.safeParse(path).success);
  for (const path of ['/absolute', '../escape', 'a/../b', 'a//b', 'a/', 'a\\b', 'a\0b', 'a/ . '])
    assert.equal(filePath.safeParse(path).success, false, path);
  assert.ok(pathsConflict('src', 'src/a.ts'));
  assert.equal(pathsConflict('a', 'ab'), false);
  assert.equal(fileInput('src/main.rs').values.syntax, 'rust');
  assert.deepEqual(moveFileTab([['a', 'b'], ['c']], 'b', 1, 'c'), [['a'], ['b', 'c']]);
});
test('save and rename acknowledgements retain newer local edits with the new base revision', () => {
  const base = {
    id: '00000000-0000-4000-8000-000000000001',
    baseRevision: 1,
    path: 'a.txt',
    body: 'sent',
    syntax: 'text' as const,
  };
  assert.equal(afterFileSaved(base, base, 2), undefined);
  assert.deepEqual(afterFileSaved({ ...base, body: 'typed later' }, base, 2), {
    ...base,
    body: 'typed later',
    baseRevision: 2,
  });
  assert.deepEqual(
    afterFileSaved({ ...base, body: 'typed later' }, { ...base, path: 'b.txt' }, 2, 'a.txt'),
    { ...base, path: 'b.txt', body: 'typed later', baseRevision: 2 },
  );
});
