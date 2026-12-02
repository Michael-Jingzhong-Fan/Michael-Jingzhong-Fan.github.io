import test from 'node:test';
import assert from 'node:assert/strict';
import { buildBlogKit } from '../lib/blog-kits';
import { contentPackageSchema, rewriteContentPackage } from '../lib/content-package';
import { defaultPalace, palaceLayout } from '../lib/palace-layout';
import { recordInput } from '../lib/records';
import { siteSchema, newBlock } from '../lib/site-builder';
import { libraryForSite } from '../lib/page-design';

test('content transport clones identities, internal navigation, inline uploads, connections and palace placements', () => {
  const kit = buildBlogKit('original', 'My private home', 'personal-space');
  const old = crypto.randomUUID(),
    next = crypto.randomUUID(),
    asset = '/api/media/' + crypto.randomUUID(),
    newAsset = '/api/media/' + crypto.randomUUID();
  const resources = kit.resources.map((r, i) => ({
    ...r,
    recordIds: i ? [old] : [],
    records: i
      ? [recordInput.parse({ title: 'A memory', body: `![My photo](${asset})`, values: {} })]
      : [],
  }));
  const pack = contentPackageSchema.parse({
    format: 'in-between-content',
    schemaVersion: 1,
    site: kit.site,
    resources,
    links: [],
    palaces: [
      {
        resourceId: resources[1].id,
        layout: { ...defaultPalace, placements: { [old]: { room: 'atrium', x: 1, z: 2, yaw: 0 } } },
      },
    ],
    assets: [],
  });
  pack.site.navigation.push({ label: 'Internal link', path: '/sites/original/keepsakes' });
  const replacements = Object.fromEntries(resources.map((r) => [r.id, crypto.randomUUID()]));
  replacements[old] = next;
  replacements[asset] = newAsset;
  const copy = rewriteContentPackage(pack, 'reviewed', replacements) as {
    site: typeof kit.site;
    resources: typeof resources;
    palaces: typeof pack.palaces;
  };
  assert.equal(siteSchema.parse(copy.site).id, 'reviewed');
  assert.equal(copy.site.navigation.at(-1)!.path, '/sites/reviewed/keepsakes');
  assert.equal(copy.resources[1].id, replacements[resources[1].id]);
  assert.equal(copy.resources[1].recordIds[0], next);
  assert.ok(copy.resources[1].records[0].body.includes(newAsset));
  assert.equal(copy.palaces[0].layout.placements[next].room, 'atrium');
  assert.equal(pack.resources[1].recordIds[0], old);
  assert.throws(() =>
    rewriteContentPackage(
      { ...pack, resources: [...pack.resources, pack.resources[0]] },
      'reviewed',
      replacements,
    ),
  );
});

test('palace layouts reject duplicate doors, missing rooms and out-of-room placements', () => {
  const good = { ...structuredClone(defaultPalace), doors: [{ from: 'atrium', to: 'ideas' }] };
  assert.ok(palaceLayout.safeParse(good).success);
  assert.equal(
    palaceLayout.safeParse({ ...good, doors: [...good.doors, { from: 'ideas', to: 'atrium' }] })
      .success,
    false,
  );
  for (const p of [
    { room: 'missing', x: 0, z: 0, yaw: 0 },
    { room: 'atrium', x: 8, z: 0, yaw: 0 },
  ])
    assert.equal(
      palaceLayout.safeParse({ ...good, placements: { [crypto.randomUUID()]: p } }).success,
      false,
    );
});

test('authoring and management are atomic reusable builder components in the tool dock', () => {
  const site = buildBlogKit('self-hosted', 'My tools', 'personal-space').site;
  for (const kind of [
    'authoring',
    'site-workshop',
    'content-search',
    'media-library',
    'personal-inbox',
  ] as const) {
    assert.ok(libraryForSite(site).some((i) => i.kind === kind && i.category === 'tools'));
    site.pages[0].blocks.push(newBlock(kind));
  }
  assert.ok(siteSchema.safeParse(site).success);
});

test('task authoring creates one source-bound draft page and reuses reachable template instances', async () => {
  const { placeAuthoringSource } = await import('../lib/authoring-page');
  const kit = buildBlogKit('notes', 'My notes', 'journal-blog');
  const source = {
    ...kit.resources[0].definition,
    id: kit.resources[0].id,
    siteId: kit.site.id,
    revision: 1,
  };
  assert.equal(placeAuthoringSource(kit.site, source, 'feed'), kit.site);
  const other = { ...source, id: crypto.randomUUID(), name: 'Fresh thoughts' };
  const copy = placeAuthoringSource(kit.site, other, 'feed');
  assert.equal(copy.pages.length, kit.site.pages.length + 1);
  assert.equal(copy.pages.at(-1)!.blocks[1].settings.resourceId, other.id);
  assert.equal(placeAuthoringSource(copy, other, 'feed'), copy);
  assert.ok(siteSchema.safeParse(copy).success);
});
