import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { walkBlocks } from '../lib/site-library';
import {
  blankSite,
  siteSchema,
  newBlock,
  resolveBlocks,
  siteBase,
  siteHref,
  siteChrome,
} from '../lib/site-builder';
test('the built-in website is itself a valid site document', () => {
  const site = siteSchema.parse(JSON.parse(readFileSync('backend/default-site.json', 'utf8')));
  assert.equal(site.pages.length, 6);
  assert.equal(site.pages[0].blocks[0].kind, 'hero');
  assert.equal(
    walkBlocks(site.pages.find((p) => p.path === '/palace')!.blocks).filter(
      (b) => b.kind === 'memory-palace',
    ).length,
    1,
  );
  assert.ok(site.pages.every((p) => walkBlocks(p.blocks).every((b) => b.kind !== 'feature')));
  assert.equal('collections' in siteChrome(site), false);
});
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
test('site definitions reject route collisions, broken references, unknown fields and executable links', () => {
  for (const mutate of [
    (s: ReturnType<typeof blankSite>) => {
      s.pages.push({ ...s.pages[0], id: 'other' });
    },
    (s: ReturnType<typeof blankSite>) => {
      s.pages[0].path = '/studio';
    },
    (s: ReturnType<typeof blankSite>) => {
      s.pages[0].templateId = 'missing';
    },
    (s: ReturnType<typeof blankSite>) => {
      s.navigation[0].path = 'javascript:alert(1)';
    },
    (s: ReturnType<typeof blankSite>) => {
      s.pages[0].blocks = [newBlock('image')];
    },
    (s: ReturnType<typeof blankSite>) => {
      s.pages[0].blocks = [newBlock('collection')];
    },
  ]) {
    const site = blankSite('example', 'Example');
    mutate(site);
    assert.equal(siteSchema.safeParse(site).success, false);
  }
  assert.equal(
    siteSchema.safeParse({ ...blankSite('safe', 'Safe'), script: 'alert(1)' }).success,
    false,
  );
});
test('typed custom fields reject wrong values and collection paths cannot shadow pages', () => {
  const site = blankSite('reviews', 'Reviews');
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
