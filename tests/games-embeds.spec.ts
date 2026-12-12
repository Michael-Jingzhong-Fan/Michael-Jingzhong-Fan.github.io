import { closePageEditor, createLibraryDocument, openBuilderTools } from './support/editor';
import { test, expect, type Page } from '@playwright/test';
import { ownerKey } from './support/config';
import { buildBlogKit } from '../lib/blog-kits';
import { blankSite, newBlock, type SiteDefinition } from '../lib/site-builder';
const origin = 'http://127.0.0.1:3000';
async function login(page: Page) {
  expect(
    (
      await page.request.post('/api/auth/login', { headers: { origin }, data: { key: ownerKey } })
    ).ok(),
  ).toBe(true);
}
async function create(page: Page, site: SiteDefinition) {
  const r = await page.request.post('/api/admin/sites', { headers: { origin }, data: site });
  expect(r.ok(), await r.text()).toBe(true);
  return r.json();
}
async function save(page: Page, site: SiteDefinition, revision: number) {
  const r = await page.request.put('/api/admin/sites/' + site.id, {
    headers: { origin },
    data: { revision, definition: site },
  });
  expect(r.ok(), await r.text()).toBe(true);
  return r.json();
}
async function publish(page: Page, id: string, revision: number) {
  expect(revision).toBeGreaterThan(0);
  expect(
    (
      await page.request.put(`/api/admin/sites/${id}/sharing`, {
        headers: { origin },
        data: { visibility: 'public' },
      })
    ).ok(),
  ).toBe(true);
}
async function cleanup(page: Page, id: string) {
  const r = await page.request.get('/api/admin/sites/' + id);
  if (!r.ok()) return;
  const { revision } = await r.json();
  await page.request.post(`/api/admin/sites/${id}/unpublish`, {
    headers: { origin },
    data: { revision },
  });
  await page.request.delete(`/api/admin/sites/${id}?revision=${revision}`, { headers: { origin } });
}
test('castle and city game templates persist costs, timed actions, inventory and shared views', async ({
  page,
}) => {
  test.setTimeout(90000);
  await login(page);
  for (const type of ['castle-strategy', 'city-rpg']) {
    const id = type + '-' + Date.now(),
      kit = buildBlogKit(id, 'My game', type),
      source = kit.resources[0];
    const game = source.definition.game!;
    for (const r of game.resources) r.perHour = 0;
    for (const a of game.actions) a.seconds = a.category === 'shop' ? 0 : 1;
    const extra = {
      ...structuredClone(kit.site.pages[0]),
      id: 'status',
      path: '/status',
      title: 'Status',
      blocks: [
        {
          ...newBlock('game'),
          title: 'Shared progress',
          settings: { resourceId: source.id, gamePart: 'status' as const },
        },
      ],
    };
    kit.site.pages.push(extra);
    try {
      const created = await page.request.post('/api/admin/site-kits', {
        headers: { origin },
        data: kit,
      });
      expect(created.ok(), await created.text()).toBe(true);
      await page.goto(`/studio/sites/${id}/preview/`);
      await page.getByRole('button', { name: 'Start your adventure', exact: true }).click();
      const action = type === 'castle-strategy' ? 'Recruit company' : 'Work a shift';
      await page
        .getByRole('region', { name: 'Available actions' })
        .getByRole('button', { name: action, exact: true })
        .click();
      await expect(
        page.getByRole('button', { name: 'Collect completion', exact: true }),
      ).toBeVisible();
      await page.getByRole('button', { name: 'Collect completion', exact: true }).click();
      const state = await (
        await page.request.get(`/api/sites/${id}/resources/${source.id}/game`)
      ).json();
      expect(state.player.completed[type === 'castle-strategy' ? 'recruit' : 'shift']).toBe(1);
      expect(state.player.balances[type === 'castle-strategy' ? 'gold' : 'cash']).toBe(110);
      await page.reload();
      await expect(
        page.getByRole('button', { name: 'Start your adventure', exact: true }),
      ).toHaveCount(0);
      await page.getByText('Activity journal', { exact: true }).click();
      await expect(page.getByText('Completed ' + action, { exact: false })).toBeVisible();
      await page.getByRole('combobox', { name: 'Activity category' }).selectOption('train');
      await expect(
        page.getByRole('region', { name: 'Available actions' }).getByRole('button', {
          name: type === 'castle-strategy' ? 'Recruit company' : 'Train at gym',
          exact: true,
        }),
      ).toBeVisible();
      await page.goto(`/studio/sites/${id}/preview/status`);
      await expect(page.getByRole('region', { name: 'Player status' })).toContainText('110');
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto(`/studio/sites/${id}/preview/`);
      await expect(page.getByRole('region', { name: 'World map' })).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
        true,
      );
      await page.screenshot({ path: test.info().outputPath(type + '-mobile.png') });
      await page
        .getByRole('region', { name: 'World map' })
        .screenshot({ path: test.info().outputPath(type + '-map-mobile.png') });
      await page.setViewportSize({ width: 1280, height: 720 });
    } finally {
      await cleanup(page, id);
    }
  }
});
test('native embeds use meaningful components, scoped actions, authorised saved content and cycle fallbacks', async ({
  page,
  browser,
}) => {
  test.setTimeout(90000);
  await login(page);
  const id = 'embed-site-' + Date.now(),
    other = 'embed-target-' + Date.now();
  const target = blankSite(other, 'Target');
  target.pages[0].templateId = '';
  target.pages[0].blocks = [
    { ...newBlock('markdown'), title: 'Exported writing', text: 'Published target content' },
  ];
  const s = blankSite(id, 'Embed tests');
  s.pages[0].templateId = '';
  const article = {
    ...structuredClone(s.pages[0]),
    id: 'article',
    path: '/article',
    title: 'Spreadsheet page',
    description: 'An interactive calculator',
    blocks: [
      { ...newBlock('hero'), title: 'Source page' },
      {
        ...newBlock('spreadsheet'),
        title: 'Embedded calculator',
        settings: {
          columnHeaders: ['Item', 'Value'],
          cells: [
            ['One', '2'],
            ['Two', '=B1*3'],
          ],
        },
      },
    ],
  };
  const hidden = {
    ...structuredClone(article),
    id: 'link-only',
    path: '/link-only',
    title: 'Link-only page',
    presentation: { mode: 'link' as const },
    blocks: [{ ...newBlock('markdown'), text: 'Do not render inline' }],
  };
  const cycle = {
    ...structuredClone(article),
    id: 'cycle',
    path: '/cycle',
    title: 'Cycle',
    blocks: [{ ...newBlock('page-embed'), href: '/', settings: { embedMode: 'page' as const } }],
  };
  s.pages.push(article, hidden, cycle);
  s.pages[0].blocks = [
    { ...newBlock('page-embed'), href: '/article', title: 'Automatic component' },
    { ...newBlock('page-embed'), href: '/article', title: 'Second instance' },
    { ...newBlock('page-embed'), href: '/link-only', settings: { embedMode: 'page' } },
    { ...newBlock('page-embed'), href: '/cycle', settings: { embedMode: 'page' } },
    {
      ...newBlock('page-embed'),
      href: '/',
      title: 'Other site',
      settings: { embedSite: other, embedMode: 'component' },
    },
  ];
  const plainLink = {
    ...newBlock('links'),
    title: 'Plain internal link',
    href: '/sites/' + other,
    settings: { linkPreview: 'custom' as const },
  };
  s.pages[0].blocks.push(plainLink);
  try {
    await create(page, target);
    await create(page, s);
    await page.goto(`/studio/sites/${id}/preview/`);
    await expect(
      page.getByRole('heading', { name: 'Embedded calculator', exact: true }),
    ).toHaveCount(2);
    await expect(page.getByRole('cell', { name: '6', exact: true })).toHaveCount(2);
    await expect(page.getByText('Do not render inline', { exact: true })).toHaveCount(0);
    await expect(
      page.getByText('Open this page to continue exploring.', { exact: true }),
    ).toBeVisible();
    await expect(page.getByText('Published target content', { exact: true })).toBeVisible();
    await publish(page, other, 1);
    await page.reload();
    await expect(page.getByText('Published target content', { exact: true })).toBeVisible();
    target.pages[0].blocks[0].text = 'Latest saved change';
    await save(page, target, 1);
    await page.reload();
    await expect(page.getByText('Latest saved change', { exact: true })).toBeVisible();

    await expect(page.locator('[data-section-id="' + plainLink.id + '"] a')).toHaveAttribute(
      'href',
      '/sites/' + other,
    );
    await page.goto(`/studio/sites?site=${id}&tool=content&editor=content`);
    const canvas = page.frameLocator('iframe');
    await expect(canvas.getByText('Latest saved change', { exact: true })).toBeVisible();

    await expect(canvas.getByText('Do not render inline', { exact: true })).toHaveCount(0);
    await expect(canvas.getByRole('cell', { name: '6', exact: true })).toHaveCount(2);
    await canvas.getByText('Latest saved change', { exact: true }).scrollIntoViewIfNeeded();
    await page.screenshot({ path: test.info().outputPath('embeds-editor.png') });
    await page.goto(`/studio/sites/${id}/preview/`);

    await page.setViewportSize({ width: 390, height: 844 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    const ids = await page
      .locator('[data-section-id]')
      .evaluateAll((nodes) => nodes.map((n) => n.id));
    expect(new Set(ids).size).toBe(ids.length);
    await page.screenshot({ path: test.info().outputPath('embeds-mobile.png') });
    await publish(page, id, 1);
    const context = await browser.newContext();
    try {
      const visitor = await context.newPage();
      await visitor.goto('/sites/' + id);
      await expect(visitor.getByText('Latest saved change', { exact: true })).toBeVisible();
      expect(
        (
          await page.request.put(`/api/admin/sites/${other}/sharing`, {
            headers: { origin },
            data: { visibility: 'restricted' },
          })
        ).ok(),
      ).toBe(true);
      await visitor.reload();
      await expect(visitor.getByText('Latest saved change', { exact: true })).toHaveCount(0);
      await page.reload();
      await expect(page.getByText('Latest saved change', { exact: true })).toBeVisible();
    } finally {
      await context.close();
    }
  } finally {
    await cleanup(page, id);
    await cleanup(page, other);
  }
});
test('external webpage frames connect only on request and use a sandbox with a fallback link', async ({
  page,
}) => {
  test.setTimeout(60000);
  await login(page);
  const id = 'web-frame-' + Date.now();
  const s = blankSite(id, 'External');
  s.pages[0].templateId = '';
  s.pages[0].blocks = [
    { ...newBlock('webpage'), href: 'https://example.org/embedded', title: 'External reference' },
  ];
  let requests = 0;
  await page.route('https://example.org/embedded', async (route) => {
    requests++;
    await route.fulfill({ contentType: 'text/html', body: '<h1>External fixture</h1>' });
  });
  try {
    await create(page, s);
    await page.goto(`/studio/sites/${id}/preview/`);
    await expect(page.getByRole('button', { name: 'Load webpage', exact: true })).toBeVisible();
    expect(requests).toBe(0);
    expect(await page.locator('iframe').count()).toBe(0);
    await page.getByRole('button', { name: 'Load webpage', exact: true }).click();
    await expect(
      page.frameLocator('iframe').getByRole('heading', { name: 'External fixture' }),
    ).toBeVisible();
    expect(requests).toBe(1);
    await expect(page.locator('iframe')).toHaveAttribute(
      'sandbox',
      'allow-scripts allow-forms allow-popups allow-presentation',
    );
    await expect(page.getByRole('link', { name: 'Open webpage ↗' })).toHaveAttribute(
      'href',
      'https://example.org/embedded',
    );
    await page.getByRole('button', { name: 'Unload webpage', exact: true }).click();
    await expect(page.locator('iframe')).toHaveCount(0);
  } finally {
    await cleanup(page, id);
  }
});

test('a game world is created and its rules customised through the normal workshop UI', async ({
  page,
  browser,
}) => {
  test.setTimeout(90000);
  await login(page);
  let id = '';
  try {
    id = await createLibraryDocument(page, 'My castle', 'castle-strategy');
    const savedRevision = (await (await page.request.get('/api/admin/sites/' + id)).json())
      .revision;
    await closePageEditor(page);
    await openBuilderTools(page);
    await page.getByRole('button', { name: 'Sections & apps', exact: true }).click();
    await page.getByRole('button', { name: 'Configure data source', exact: true }).click();
    await page.getByText('Game rules and world design', { exact: true }).click();
    await page.getByLabel('World name', { exact: true }).fill('Custom keep');
    const rules = page.locator('.game-rules');
    await rules.getByText('Actions, buildings and locations', { exact: true }).click();
    await rules.getByText('Build lumberyard', { exact: true }).click();
    const image = Buffer.from(
      await page.evaluate(() => {
        const c = document.createElement('canvas');
        c.width = c.height = 8;
        const g = c.getContext('2d')!;
        g.fillStyle = '#d8b09b';
        g.fillRect(0, 0, 8, 8);
        return c.toDataURL('image/png').split(',')[1];
      }),
      'base64',
    );
    await rules
      .getByLabel('Action artwork', { exact: true })
      .first()
      .setInputFiles({ name: 'keep.png', mimeType: 'image/png', buffer: image });
    await expect(rules.getByRole('img', { name: 'Action artwork', exact: true })).toBeVisible();
    page.once('dialog', (d) => d.accept());
    await page.getByRole('button', { name: 'Save data source', exact: true }).click();
    await expect(page.getByRole('status', { name: 'Data operation' })).toContainText(
      'Data source saved.',
    );
    const source = (await (await page.request.get(`/api/admin/sites/${id}/resources`)).json())
      .resources[0];
    expect(source.game.name).toBe('Custom keep');
    expect((await (await page.request.get('/api/admin/sites/' + id)).json()).revision).toBe(
      savedRevision,
    );
    const imageUrl = source.game.actions[0].imageUrl;
    expect(imageUrl).toMatch(/^\/api\/media\//);
    const anon = await browser.newContext();
    try {
      expect((await anon.request.get(imageUrl)).status()).toBe(404);
      const revision = (await (await page.request.get('/api/admin/sites/' + id)).json()).revision;
      await publish(page, id, revision);
      expect((await anon.request.get(imageUrl)).status()).toBe(200);
      expect(
        (
          await page.request.put(`/api/admin/sites/${id}/sharing`, {
            headers: { origin },
            data: { visibility: 'restricted' },
          })
        ).ok(),
      ).toBe(true);
      expect((await anon.request.get(imageUrl)).status()).toBe(404);
    } finally {
      await anon.close();
    }

    await page.goto(`/studio/sites/${id}/preview/`);
    await expect(
      page.getByRole('button', { name: 'Start your adventure', exact: true }),
    ).toBeVisible();
  } finally {
    await cleanup(page, id);
  }
});
