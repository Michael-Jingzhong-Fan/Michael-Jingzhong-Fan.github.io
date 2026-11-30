import { test, expect, type Page } from '@playwright/test';
import { ownerKey } from './support/config';
import { blankSite, newBlock, siteRecord } from '../lib/site-builder';
import { resourcePresets, resourceSchema } from '../lib/records';
const origin = 'http://127.0.0.1:3000';
test.use({ actionTimeout: 15000 });
async function setup(page: Page, id: string) {
  expect(
    (
      await page.request.post('/api/auth/login', { headers: { origin }, data: { key: ownerKey } })
    ).ok(),
  ).toBe(true);
  expect(
    (
      await page.request.post('/api/admin/sites', {
        headers: { origin },
        data: blankSite(id, 'Application playground'),
      })
    ).ok(),
  ).toBe(true);
}
async function open(page: Page, id: string) {
  await page.goto('/studio/sites');
  await page.getByRole('combobox', { name: 'Website', exact: true }).selectOption(id);
  await page.getByRole('button', { name: 'Data & apps', exact: true }).click();
}
async function cleanup(page: Page, id: string) {
  test.info().setTimeout(test.info().timeout + 10000);
  const response = await page.request.get('/api/admin/sites/' + id);
  if (!response.ok()) return;
  const { revision } = await response.json();
  await page.request.post(`/api/admin/sites/${id}/unpublish`, {
    headers: { origin },
    data: { revision },
  });
  await page.request.delete(`/api/admin/sites/${id}?revision=${revision}`, { headers: { origin } });
}
test('UI-created live ranking data persists, connects to a canvas and stays private until explicitly shared', async ({
  page,
  browser,
}) => {
  test.setTimeout(100000);
  const id = 'app-board-' + Date.now();
  await setup(page, id);
  try {
    await open(page, id);
    const data = page.locator('.data-workshop');
    await data.getByRole('button', { name: 'Create data source', exact: true }).click();
    await data.getByRole('combobox', { name: 'Starting point', exact: true }).selectOption('tiers');
    await data.getByRole('button', { name: 'Save data source', exact: true }).click();
    await expect(data.getByRole('status', { name: 'Data operation' })).toContainText(
      'Data source saved',
    );
    await data.getByRole('button', { name: 'Add entry', exact: true }).click();
    const editor = data.getByRole('form', { name: 'Record editor' });
    await editor.getByLabel('Title', { exact: true }).fill('A memory worth keeping');
    await editor.getByRole('combobox', { name: 'Tier', exact: true }).selectOption('A');
    await editor.getByRole('button', { name: 'Save entry', exact: true }).click();
    await expect(
      data.getByRole('heading', { name: 'A memory worth keeping', exact: true }),
    ).toBeVisible();
    await data.getByRole('combobox', { name: 'View data as', exact: true }).selectOption('board');
    await data
      .getByRole('combobox', { name: 'Move A memory worth keeping', exact: true })
      .selectOption('S');
    await expect(
      data.getByRole('combobox', { name: 'Move A memory worth keeping', exact: true }),
    ).toHaveValue('S');
    await data.getByRole('combobox', { name: 'Board layout', exact: true }).selectOption('grid');
    const laneS = data
      .locator('.record-lane')
      .filter({ has: page.getByRole('heading', { name: 'S', exact: true }) });
    const laneA = data
      .locator('.record-lane')
      .filter({ has: page.getByRole('heading', { name: 'A', exact: true }) });
    await laneS.locator('.board-entry').dragTo(laneA);
    await expect(
      laneA.getByRole('heading', { name: 'A memory worth keeping', exact: true }),
    ).toBeVisible();
    await data
      .getByRole('combobox', { name: 'Move A memory worth keeping', exact: true })
      .selectOption('S');
    await data.getByRole('combobox', { name: 'Board layout', exact: true }).selectOption('list');
    const resource = resourceSchema.parse(
      (await (await page.request.get(`/api/admin/sites/${id}/resources`)).json()).resources[0],
    );
    await page.reload();
    await page.getByRole('combobox', { name: 'Website', exact: true }).selectOption(id);
    await page.getByRole('button', { name: 'Data & apps', exact: true }).click();
    await expect(
      page.getByRole('heading', { name: 'A memory worth keeping', exact: true }),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Design canvas', exact: true }).click();
    await page.getByRole('button', { name: 'Open visual page canvas', exact: true }).click();
    await page.getByRole('tab', { name: '2 · Add', exact: true }).click();
    await page.getByRole('button', { name: 'Data & applications', exact: true }).click();
    await page.getByRole('button', { name: 'Add Live application', exact: true }).click();
    const frame = page.frameLocator('iframe');
    await frame
      .getByRole('heading', { name: 'Live application', exact: true })
      .click({ button: 'right' });
    await page.getByRole('menuitem', { name: 'Configure component', exact: true }).click();
    await page
      .locator('.design-inspector')
      .getByRole('combobox', { name: 'Data source', exact: true })
      .selectOption(resource.id);
    await page
      .locator('.design-inspector')
      .getByRole('combobox', { name: 'Show as', exact: true })
      .selectOption('board');
    const inspector = page.locator('.design-inspector');
    await expect(
      inspector.getByRole('combobox', { name: 'Entry style', exact: true }),
    ).not.toBeVisible();
    await inspector.getByText('Customize entries', { exact: true }).click();
    await inspector
      .getByRole('combobox', { name: 'Entry style', exact: true })
      .selectOption('compact');
    await inspector.getByText('Choose fields', { exact: true }).click();
    await inspector.getByRole('combobox', { name: 'group', exact: true }).selectOption('stage');
    await inspector.getByText('Arrange entry content', { exact: true }).click();
    await inspector.getByRole('checkbox', { name: 'writing', exact: true }).check();
    await inspector.getByRole('button', { name: 'Move heading up', exact: true }).click();
    await page
      .locator('.design-inspector')
      .getByRole('combobox', { name: 'Presentation', exact: true })
      .selectOption({ label: 'Tier rows / list' });
    await page.getByRole('button', { name: 'Save draft', exact: true }).click();
    await expect(page.getByRole('status', { name: 'Site operation' })).toContainText(
      'Design saved privately',
    );
    const saved = siteRecord.parse(await (await page.request.get('/api/admin/sites/' + id)).json());
    const connected = saved.draft.pages.flatMap((p) => p.blocks).find((b) => b.kind === 'records');
    expect(connected?.settings.recordDesign?.preset).toBe('compact');
    expect(connected?.settings.recordDesign?.order?.[0]).toBe('heading');
    expect(connected?.settings.recordDesign?.hidden).not.toContain('writing');
    expect(connected?.settings.recordDesign?.bindings?.group).toBe('stage');
    expect(
      (
        await page.request.post(`/api/admin/sites/${id}/publish`, {
          headers: { origin },
          data: { revision: saved.revision },
        })
      ).ok(),
    ).toBe(true);
    const anon = await browser.newContext();
    try {
      const visitor = await anon.newPage();
      await visitor.goto('/sites/' + id);
      await expect(visitor.getByRole('alert').filter({ hasText: 'Sign in' })).toContainText(
        'Sign in',
      );
      const { id: _id, siteId: _siteId, revision, ...definition } = resource;
      void _id;
      void _siteId;
      expect(
        (
          await page.request.put(`/api/admin/sites/${id}/resources/${resource.id}`, {
            headers: { origin },
            data: { revision, definition: { ...definition, read: 'public' } },
          })
        ).ok(),
      ).toBe(true);
      await visitor.reload();
      await expect(
        visitor.getByRole('heading', { name: 'A memory worth keeping', exact: true }),
      ).toBeVisible();
      await expect(visitor.locator('.live-records.layout-list.view-board')).toHaveCount(1);
      await visitor.setViewportSize({ width: 390, height: 844 });
      expect(
        await visitor.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
      ).toBe(true);
      await expect(visitor.getByRole('button', { name: 'Add entry', exact: true })).toHaveCount(0);
    } finally {
      await anon.close();
    }
  } finally {
    await cleanup(page, id);
  }
});
test('reviewed diary imports retain rewatches and uploaded audio streams only through a published data source', async ({
  page,
  browser,
}) => {
  test.setTimeout(100000);
  const id = 'app-import-' + Date.now();
  await setup(page, id);
  try {
    const resources = [];
    for (const preset of ['films', 'music']) {
      const response = await page.request.post(`/api/admin/sites/${id}/resources`, {
        headers: { origin },
        data: resourcePresets.find((p) => p.id === preset)!.definition,
      });
      expect(response.ok()).toBe(true);
      resources.push(resourceSchema.parse(await response.json()));
    }
    const [films, music] = resources;
    await open(page, id);
    const data = page.locator('.data-workshop');
    await data.getByRole('combobox', { name: 'Data source', exact: true }).selectOption(films.id);
    await data.locator('summary').filter({ hasText: 'Import records with review' }).click();
    await data.getByLabel('Choose CSV', { exact: true }).setInputFiles({
      name: 'diary.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from(
        'Name,Year,Rating,Watched Date,Letterboxd URI\nA Film,2020,4.5,2026-11-29,https://letterboxd.com/film/example/\nA Film,2020,5,2026-11-30,https://letterboxd.com/film/example/',
      ),
    });
    await expect(
      data.getByRole('heading', { name: 'Review 2 entries', exact: true }),
    ).toBeVisible();
    await data.getByRole('button', { name: 'Import reviewed entries', exact: true }).click();
    await expect(data.getByRole('status', { name: 'Data operation' })).toContainText(
      '2 entries imported',
    );
    await expect(data.getByRole('heading', { name: 'A Film', exact: true })).toHaveCount(2);
    await data.getByRole('combobox', { name: 'Data source', exact: true }).selectOption(music.id);
    await data.getByRole('button', { name: 'Add entry', exact: true }).click();
    const editor = data.getByRole('form', { name: 'Record editor' });
    await editor.getByLabel('Title', { exact: true }).fill('A short recording');
    const wav = Buffer.alloc(44 + 4410);
    wav.write('RIFF', 0);
    wav.writeUInt32LE(wav.length - 8, 4);
    wav.write('WAVEfmt ', 8);
    wav.writeUInt32LE(16, 16);
    wav.writeUInt16LE(1, 20);
    wav.writeUInt16LE(1, 22);
    wav.writeUInt32LE(44100, 24);
    wav.writeUInt32LE(88200, 28);
    wav.writeUInt16LE(2, 32);
    wav.writeUInt16LE(16, 34);
    wav.write('data', 36);
    wav.writeUInt32LE(wav.length - 44, 40);
    await editor
      .getByLabel('Audio', { exact: true })
      .setInputFiles({ name: 'test.wav', mimeType: 'audio/wav', buffer: wav });
    await expect(editor.getByText('Uploaded asset attached', { exact: true })).toBeVisible();
    await editor.getByRole('button', { name: 'Save entry', exact: true }).click();
    await expect(
      data.getByRole('heading', { name: 'A short recording', exact: true }),
    ).toBeVisible();
    const audio = data.locator('audio');
    const audioUrl = (await audio.getAttribute('src'))!;
    const range = await page.request.get(audioUrl, { headers: { Range: 'bytes=0-11' } });
    expect(range.status()).toBe(206);
    expect(range.headers()['content-type']).toBe('audio/wav');
    const saved = siteRecord.parse(await (await page.request.get('/api/admin/sites/' + id)).json());
    saved.draft.pages[0].blocks.push(
      { ...newBlock('records'), settings: { resourceId: music.id, recordView: 'cards' } },
      {
        ...newBlock('embed'),
        title: 'External track',
        href: 'https://soundcloud.com/artist/track',
      },
    );
    expect(
      (
        await page.request.put('/api/admin/sites/' + id, {
          headers: { origin },
          data: { revision: saved.revision, definition: saved.draft },
        })
      ).ok(),
    ).toBe(true);
    expect(
      (
        await page.request.post(`/api/admin/sites/${id}/publish`, {
          headers: { origin },
          data: { revision: saved.revision + 1 },
        })
      ).ok(),
    ).toBe(true);
    const { id: _id, siteId: _siteId, revision, ...definition } = music;
    void _id;
    void _siteId;
    expect(
      (
        await page.request.put(`/api/admin/sites/${id}/resources/${music.id}`, {
          headers: { origin },
          data: { revision, definition: { ...definition, read: 'public' } },
        })
      ).ok(),
    ).toBe(true);
    const anon = await browser.newContext();
    try {
      let loaded = 0;
      await anon.route('https://w.soundcloud.com/**', (route) => {
        loaded++;
        return route.fulfill({ contentType: 'text/html', body: '<p>Local player fixture</p>' });
      });
      const visitor = await anon.newPage();
      await visitor.goto('/sites/' + id);
      await expect(
        visitor.getByRole('heading', { name: 'A short recording', exact: true }),
      ).toBeVisible();
      expect(loaded).toBe(0);
      await visitor.getByRole('button', { name: 'Load media player', exact: true }).click();
      await expect(visitor.locator('.provider-embed iframe')).toBeVisible();
      await expect.poll(() => loaded).toBe(1);
      expect(
        (await anon.request.get(audioUrl, { headers: { Range: 'bytes=0-11' } })).status(),
      ).toBe(206);
      await visitor.getByRole('button', { name: 'Unload player', exact: true }).click();
      await expect(visitor.locator('.provider-embed iframe')).toHaveCount(0);
    } finally {
      await anon.close();
    }
  } finally {
    await cleanup(page, id);
  }
});

test('workspace conversation persists and a failed send retains the composed message', async ({
  page,
}) => {
  test.setTimeout(60000);
  const id = 'app-chat-' + Date.now();
  const message = 'a'.repeat(79) + '🌹 kept safely';
  await setup(page, id);
  try {
    const definition = resourcePresets.find((p) => p.id === 'chat')!.definition;
    const response = await page.request.post(`/api/admin/sites/${id}/resources`, {
      headers: { origin },
      data: definition,
    });
    expect(response.ok()).toBe(true);
    const resource = resourceSchema.parse(await response.json());
    const saved = siteRecord.parse(await (await page.request.get('/api/admin/sites/' + id)).json());
    saved.draft.pages[0].blocks.push({
      ...newBlock('records'),
      settings: { resourceId: resource.id, recordView: 'chat' },
    });
    expect(
      (
        await page.request.put('/api/admin/sites/' + id, {
          headers: { origin },
          data: { revision: saved.revision, definition: saved.draft },
        })
      ).ok(),
    ).toBe(true);
    expect(
      (
        await page.request.post(`/api/admin/sites/${id}/publish`, {
          headers: { origin },
          data: { revision: saved.revision + 1 },
        })
      ).ok(),
    ).toBe(true);
    await page.goto('/sites/' + id);
    await page.getByRole('textbox', { name: 'Message', exact: true }).fill(message);
    await page.getByRole('button', { name: 'Send message', exact: true }).click();
    await expect(page.locator('.record-writing').filter({ hasText: message })).toBeVisible();
    await page.reload();
    await expect(page.locator('.record-writing').filter({ hasText: message })).toBeVisible();
    await page.route(`**/api/admin/sites/${id}/resources/${resource.id}/records`, (route) =>
      route.fulfill({
        status: 409,
        contentType: 'application/json',
        body: JSON.stringify({ error: 'Send interrupted; try again' }),
      }),
    );
    await page.getByRole('textbox', { name: 'Message', exact: true }).fill('An unsent thought');
    await page.getByRole('button', { name: 'Send message', exact: true }).click();
    await expect(page.getByRole('alert').filter({ hasText: 'Send interrupted' })).toBeVisible();
    await expect(page.getByRole('textbox', { name: 'Message', exact: true })).toHaveValue(
      'An unsent thought',
    );
  } finally {
    await cleanup(page, id);
  }
});
