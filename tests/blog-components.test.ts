import { tierForRating } from '../lib/record-design';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { blogKits, buildBlogKit } from '../lib/blog-kits';
import {
  resourceDefinition,
  resourcePresets,
  validateRecord,
  toggleActivityFeature,
} from '../lib/records';
import { scaleQuantity, structuredSchemas, geniusLink } from '../lib/structured-records';
import { siteSchema } from '../lib/site-builder';
import { applicationRecipes } from '../lib/application-recipes';
test('all blog kits have connected source identities, valid pages and safe diary visibility', () => {
  const workspaceKits = new Set<string>(applicationRecipes.map((recipe) => recipe.id));
  for (const preset of resourcePresets)
    assert.ok(resourceDefinition.safeParse(preset.definition).success, preset.id);
  for (const kit of blogKits) {
    const built = buildBlogKit('blog', 'My blog', kit.id);
    assert.ok(siteSchema.safeParse(built.site).success);
    if (['film-ranked', 'ranked-tiers', 'music-review'].includes(kit.id))
      assert.ok(built.resources[0].definition.features?.includes('ranking'), kit.id);
    for (const r of built.resources) {
      assert.ok(resourceDefinition.safeParse(r.definition).success);
      if (workspaceKits.has(kit.id)) assert.equal(r.definition.read, 'workspace', kit.id);
    }
    for (const p of built.site.pages)
      for (const b of p.blocks)
        if (b.kind === 'records')
          assert.ok(built.resources.some((r) => r.id === b.settings.resourceId));
  }
  const mixed = buildBlogKit('mixed', 'Mixed', 'personal-blog');
  assert.equal(new Set(mixed.resources.map((r) => r.id)).size, mixed.resources.length);
  const diary = mixed.resources.find((r) => r.definition.name === 'Private diary')!;
  assert.equal(diary.definition.scope, 'own');
  assert.equal(diary.definition.read, 'workspace');
});
test('structured content is bounded and portions scale without changing original values', () => {
  assert.equal(scaleQuantity(125, 2, 6), 375);
  assert.equal(scaleQuantity(null, 2, 6), null);
  const recipe = resourcePresets.find((p) => p.id === 'recipe-blog')!.definition;
  const values = {
    ingredients: [{ quantity: 125, unit: 'g', item: 'flour' }],
    steps: [{ text: 'Mix', seconds: 60 }],
    servings: 2,
  };
  const parsed = validateRecord(recipe, { title: 'Bread', body: 'A recipe', values });
  assert.deepEqual(parsed.values, values);
  for (const ingredients of [
    [],
    [{ quantity: -1, unit: 'g', item: 'salt' }],
    [{ quantity: 1, unit: 'g', item: 'x', script: 'no' }],
  ])
    assert.throws(() =>
      validateRecord(recipe, { title: 'Bad', body: '', values: { ...values, ingredients } }),
    );
  assert.equal(
    structuredSchemas.steps.safeParse([{ text: 'Wait', seconds: 86401 }]).success,
    false,
  );
  assert.equal(
    structuredSchemas.gallery.safeParse([
      { imageUrl: 'https://elsewhere.test/a.png', caption: 'x' },
    ]).success,
    false,
  );
  assert.equal(
    geniusLink('https://genius.com/Example-lyrics'),
    'https://genius.com/Example-lyrics',
  );
  assert.equal(geniusLink('https://genius.com.evil.test/a'), null);
});

test('automatic tiers use rating bands and leave unranked items unassigned', () => {
  const tiers = ['S', 'A', 'B', 'C', 'D'];
  assert.equal(tierForRating(5, tiers), 'S');
  assert.equal(tierForRating(4, tiers), 'S');
  assert.equal(tierForRating(3.75, tiers), 'A');
  assert.equal(tierForRating(0, tiers), 'D');
  assert.equal(tierForRating(null, tiers), '');
});

test('timestamp options enable discussion and disabling discussion removes dependent options', () => {
  const enabled = toggleActivityFeature([], 'timestamps', true);
  assert.ok(enabled.includes('discussion'));
  const removed = toggleActivityFeature(
    ['discussion', 'timestamps', 'annotations', 'answers', 'ranking'],
    'discussion',
    false,
  );
  assert.deepEqual(removed, ['ranking']);
});
