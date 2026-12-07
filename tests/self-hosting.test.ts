import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  builtinStudioInterface,
  compileStudioInterface,
  interfacePartTitle,
} from '../lib/studio-interface';
import { siteSchema, newBlock, resolveBlocks, siteRecord } from '../lib/site-builder';
import { captureSnippet, linkedInstance } from '../lib/site-library';
import { freshBlocks } from '../lib/page-design';
import { lowerLegacyFeatures, personalTemplate } from '../lib/site-compiler';

test('TypeScript and Rust enforce the same interface activation contract', () => {
  const cases = JSON.parse(readFileSync('tests/fixtures/interface-contracts.json', 'utf8')) as {
    name: string;
    valid: boolean;
    patches: { path: string; value: unknown }[];
  }[];
  for (const c of cases) {
    const site = builtinStudioInterface();
    for (const patch of c.patches) {
      const path = patch.path.slice(1).split('/');
      let parent = site as unknown as Record<string, unknown>;
      for (const key of path.slice(0, -1)) parent = parent[key] as typeof parent;
      parent[path.at(-1)!] = structuredClone(patch.value);
    }
    let valid = true;
    try {
      compileStudioInterface(site);
    } catch {
      valid = false;
    }
    assert.equal(valid, c.valid, c.name);
  }
});
test('the builder compiler uses ordinary pinned reusable components and templates', () => {
  const site = builtinStudioInterface();
  const page = site.pages[0];
  const snippet = captureSnippet(page.blocks[0], 'Documents workspace');
  site.snippets.push(snippet);
  page.blocks = [linkedInstance(snippet)];
  page.blocks[0].settings.overrides = {};
  assert.equal(compileStudioInterface(site).surfaces.documents[0].kind, 'interface-frame');
  page.blocks[0].settings.appearance = { device: 'mobile' };
  assert.throws(() => compileStudioInterface(site));
  delete page.blocks[0].settings.appearance;
  const expanded = resolveBlocks(site, page);
  site.templates.push({
    ...personalTemplate('journal-entry'),
    id: 'workspace',
    name: 'Workspace',
    blocks: freshBlocks(expanded),
  });
  page.blocks = [];
  page.templateId = 'workspace';
  assert.equal(compileStudioInterface(site).surfaces.documents[0].children.length, 3);
  assert.equal(interfacePartTitle(site, 'documents-header'), 'Documents');
});
test('legacy public pages lower deterministically into editable components without mutating snapshots', () => {
  const original = siteSchema.parse(JSON.parse(readFileSync('backend/default-site.json', 'utf8')));
  original.pages[1].blocks = [
    { ...newBlock('feature'), id: 'kept-journal-root', feature: 'journal' },
  ];
  const before = structuredClone(original);
  const compiled = lowerLegacyFeatures(original);
  assert.deepEqual(original, before);
  assert.equal(compiled.pages[1].blocks[0].id, 'kept-journal-root');
  assert.equal(compiled.pages[1].blocks[0].kind, 'layout');
  assert.ok(compiled.pages[1].blocks[0].children.some((b) => b.kind === 'journal-feed'));
  assert.deepEqual(compiled, lowerLegacyFeatures(original));
  assert.equal(lowerLegacyFeatures(compiled), compiled);
  assert.equal(siteSchema.safeParse(compiled).success, true);
  assert.deepEqual(
    siteRecord.parse({ id: 'main', revision: 1, publishedRevision: null, draft: original }).draft,
    compiled,
  );
});
test('personal detail templates bind data while keeping writing and structure separate', () => {
  const site = builtinStudioInterface();
  site.templates = [personalTemplate('journal-entry')];
  const result = resolveBlocks(
    site,
    { templateId: 'journal-entry' },
    { id: 'ordinary-light', title: 'My words', summary: 'A thought', body: '**Kept**' },
  );
  assert.equal(result[0].title, 'My words');
  assert.equal(
    result.find((b) => b.kind === 'personal-entry-tools')?.settings.personalId,
    'ordinary-light',
  );
  assert.equal(result.find((b) => b.kind === 'markdown')?.text, '**Kept**');
  assert.equal(site.templates[0].blocks[0].title, '{{title}}');
  assert.equal(
    resolveBlocks(site, { templateId: 'journal-entry' })[1].settings.personalId,
    '{{id}}',
  );
});
test('custom editor documents keep functional commands above the work without rewriting authored data', () => {
  const site = builtinStudioInterface();
  for (const page of site.pages) page.blocks[0].children.reverse();
  site.pages[1].blocks[0].children.unshift({ ...newBlock('markdown'), text: 'Workspace guidance' });
  const before = structuredClone(site),
    result = compileStudioInterface(site);
  for (const [surface, part] of Object.entries({
    documents: 'documents-header',
    pages: 'pages-commands',
    canvas: 'canvas-workflow',
    entries: 'entries-commands',
  }))
    assert.equal(
      result.surfaces[surface as keyof typeof result.surfaces][0].children[0].settings
        .interfacePart,
      part,
    );
  assert.equal(result.surfaces.pages[0].children[1].settings.interfacePart, 'pages-feedback');
  assert.ok(result.surfaces.pages[0].children.some((b) => b.text === 'Workspace guidance'));
  assert.deepEqual(site, before);
  assert.deepEqual(result.site, before);
});
