import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  recordDesignSchema,
  entryTemplate,
  resolveRecordField,
  recordParts,
  entryRegions,
} from '../lib/record-design';
import { RecordCard } from '../components/record-card';
import { resourcePresets, type Resource, type AppRecord } from '../lib/records';
import { blankSite, newBlock } from '../lib/site-builder';
import { captureSnippet } from '../lib/site-library';
import { exportLibrary, installLibrary } from '../lib/library-packs';
test('entry templates complete partial orders without duplicate parts and validate bounded configuration', () => {
  assert.deepEqual(entryTemplate().order, [...recordParts]);
  const t = entryTemplate({ preset: 'compact', order: ['writing', 'heading'] });
  assert.deepEqual(t.order.slice(0, 2), ['writing', 'heading']);
  assert.equal(new Set(t.order).size, 7);
  assert.ok(t.hidden.has('details'));
  for (const v of [
    { order: ['heading', 'heading'] },
    { hidden: ['details', 'details'] },
    { bindings: { sql: 'title' } },
    { preset: 'arbitrary' },
    { composition: 'arbitrary' },
    { regions: { writing: 'unknown' } },
    { regions: { arbitrary: 'aside' } },
  ])
    assert.equal(recordDesignSchema.safeParse(v).success, false);
});
test('explicit bindings select compatible fields and never silently switch missing fields', () => {
  const r = {
    ...resourcePresets.find((p) => p.id === 'films')!.definition,
    fields: [
      { id: 'score', label: 'Score', type: 'number' as const, required: false },
      { id: 'photo', label: 'Photo', type: 'image' as const, required: false },
      ...resourcePresets.find((p) => p.id === 'films')!.definition.fields,
    ],
  };
  assert.equal(resolveRecordField(r, undefined, 'rating')?.id, 'rating');
  assert.equal(resolveRecordField(r, { bindings: { rating: 'score' } }, 'rating')?.id, 'score');
  assert.equal(resolveRecordField(r, { bindings: { rating: 'missing' } }, 'rating'), undefined);
  assert.equal(resolveRecordField(r, { bindings: { rating: 'photo' } }, 'rating'), undefined);
});
test('the shared card renders presets, custom order and bindings while retaining permission checks', () => {
  const resource: Resource = {
    ...resourcePresets.find((p) => p.id === 'films')!.definition,
    id: '00000000-0000-4000-8000-000000000001',
    siteId: 'main',
    revision: 1,
  };
  const record: AppRecord = {
    id: resource.id,
    revision: 1,
    title: 'A film',
    body: 'A personal review',
    values: { rating: 4 },
    author: 'Owner',
    createdAt: '2026-11-30T00:00:00Z',
    updatedAt: '2026-11-30T00:00:00Z',
    canEdit: false,
  };
  const render = (design?: Parameters<typeof RecordCard>[0]['design']) =>
    renderToStaticMarkup(
      createElement(RecordCard, {
        record,
        resource,
        view: 'reviews',
        base: '',
        busy: false,
        onEdit: () => {},
        onDelete: () => {},
        design,
      }),
    );
  const normal = render();
  assert.equal(normal.split('A personal review').length - 1, 1);
  assert.ok(!normal.includes('<button'));
  assert.ok(!render({ preset: 'compact' }).includes('A personal review'));
  const ordered = render({ order: ['writing', 'heading'], hidden: ['rating', 'author'] });
  assert.ok(ordered.indexOf('A personal review') < ordered.indexOf('<h3>'));
  assert.ok(!ordered.includes('Rating 4'));
  const split = render({
    composition: 'split',
    regions: { writing: 'aside', rating: 'main' },
    hidden: ['author'],
  });
  assert.ok(split.includes('entry-region-aside'));
  assert.equal(split.split('A personal review').length - 1, 1);
  assert.ok(split.indexOf('entry-region-main') < split.indexOf('Rating 4'));
  assert.ok(split.indexOf('entry-region-aside') < split.indexOf('A personal review'));
});
test('entry regions share ordering and visibility rules between editor and renderer', () => {
  const regions = entryRegions({
    composition: 'split',
    order: ['audio', 'heading'],
    regions: { audio: 'aside', media: 'main' },
    hidden: ['details'],
  });
  assert.equal(regions.main[0], 'heading');
  assert.ok(regions.main.includes('media'));
  assert.equal(regions.aside[0], 'audio');
  assert.ok(!Object.values(regions).flat().includes('details'));
  assert.equal(new Set(Object.values(regions).flat()).size, 6);
});
test('custom entry designs travel through existing reusable component packs', () => {
  const source = blankSite('source', 'Source');
  const design = {
    preset: 'compact' as const,
    composition: 'split' as const,
    regions: { writing: 'main' as const, rating: 'aside' as const },
    bindings: { rating: 'score' },
    order: ['writing', 'heading'] as ('writing' | 'heading')[],
  };
  source.snippets = [
    captureSnippet(
      { ...newBlock('records'), settings: { recordDesign: design } },
      'My entry layout',
    ),
  ];
  const installed = installLibrary(
    blankSite('target', 'Target'),
    exportLibrary(source, source.snippets[0].id),
  );
  assert.deepEqual(installed.snippets[0].versions[0].root.settings.recordDesign, design);
});
