import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resourceDefinition, resourcePresets, activityFeatures } from '../lib/records';
import { personalState } from '../lib/record-activity';
import { layoutPresets } from '../lib/page-design';
import { blankSite, siteSchema } from '../lib/site-builder';
test('community recipes use valid existing resources and layouts with compatible behaviour defaults', () => {
  for (const preset of resourcePresets)
    assert.ok(resourceDefinition.safeParse(preset.definition).success, preset.id);
  for (const layout of layoutPresets) {
    const site = blankSite('recipe', 'Recipe');
    Object.assign(site.pages[0], layout.build());
    assert.ok(siteSchema.safeParse(site).success, layout.id);
  }
  for (const id of [
    'books',
    'anime',
    'games',
    'places',
    'forum',
    'questions',
    'events',
    'listings',
    'works',
    'artworks',
    'campaigns',
  ])
    assert.ok(resourcePresets.some((p) => p.id === id));
});
test('features reject unknown and inconsistent combinations while personal state stays bounded', () => {
  const base = resourcePresets[0].definition;
  for (const features of [['answers'], ['annotations'], ['voting', 'voting'], ['payments']])
    assert.equal(resourceDefinition.safeParse({ ...base, features }).success, false);
  assert.ok(resourceDefinition.safeParse({ ...base, features: [...activityFeatures] }).success);
  const valid = {
    revision: 0,
    notes: 'Private context',
    saved: true,
    status: 'planned',
    progress: 12,
    rating: 8.5,
    vote: 1,
    rsvp: false,
  };
  assert.ok(personalState.safeParse(valid).success);
  for (const change of [
    { rating: 11 },
    { progress: -1 },
    { vote: 2 },
    { revision: -1 },
    { status: 'paid' },
    { notes: 'x'.repeat(2001) },
  ])
    assert.equal(personalState.safeParse({ ...valid, ...change }).success, false);
});
