import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  blankSite,
  siteSchema,
  newBlock,
  resolveBlocks,
  siteBase,
  siteHref,
} from '../lib/site-builder';
test('site compiler resolves reusable article templates and scoped routes without evaluating code', () => {
  const site = blankSite('books', 'Reading room');
  const blocks = resolveBlocks(
    site,
    { templateId: 'article' },
    { title: '<script>alert(1)</script>', summary: 'A thought', body: '**Words**' },
  );
  assert.equal(blocks[0].title, '<script>alert(1)</script>');
  assert.equal(blocks[1].text, '**Words**');
  assert.equal(
    siteHref(siteBase('books', true), '/reviews'),
    '/studio/sites/books/preview/reviews',
  );
  assert.equal(siteHref(siteBase('books'), '/'), '/sites/books/');
  assert.equal(siteHref(siteBase('main'), 'https://example.com/'), 'https://example.com/');
});
test('site content rejects missing references, invalid field values and collection path collisions', () => {
  const site = blankSite('reviews', 'Reviews');
  for (const kind of ['image', 'video', 'product', 'collection', 'call'] as const) {
    site.pages[0].blocks = [newBlock(kind)];
    assert.equal(siteSchema.safeParse(site).success, true, `unfinished ${kind} draft`);
  }
  for (const kind of ['collection'] as const) {
    site.pages[0].blocks = [{ ...newBlock(kind), collectionId: 'missing-collection' }];
    assert.equal(siteSchema.safeParse(site).success, false, `missing ${kind} reference`);
  }
  site.pages[0].blocks = [];
  site.collections = [
    {
      id: 'books',
      name: 'Books',
      path: '/books',
      description: '',
      templateId: 'article',
      fields: [{ id: 'rating', label: 'Rating', type: 'number', required: true }],
      items: [
        {
          id: 'one',
          title: 'A book',
          summary: '',
          body: '',
          status: 'draft',
          values: { rating: 5 },
        },
      ],
    },
  ];
  assert.equal(siteSchema.safeParse(site).success, true);
  site.collections[0].items[0].values.rating = 'wrong';
  assert.equal(siteSchema.safeParse(site).success, false);
  site.collections[0].items[0].values.rating = 5;
  site.pages.push({ ...site.pages[0], id: 'shadow', path: '/books/one' });
  assert.equal(siteSchema.safeParse(site).success, false);
});

test('TypeScript and Rust share the same site contract examples', () => {
  const original = JSON.parse(readFileSync('backend/default-site.json', 'utf8'));
  const cases = JSON.parse(readFileSync('tests/fixtures/site-definition-cases.json', 'utf8')) as {
    name: string;
    path: (string | number)[];
    value?: unknown;
    remove?: boolean;
    valid: boolean;
  }[];
  for (const c of cases) {
    const site = structuredClone(original);
    let node = site;
    for (const key of c.path.slice(0, -1)) node = node[key];
    if (c.path.length) {
      const key = c.path.at(-1)!;
      if (c.remove) delete node[key];
      else node[key] = c.value;
    }
    assert.equal(siteSchema.safeParse(site).success, c.valid, c.name);
  }
});
