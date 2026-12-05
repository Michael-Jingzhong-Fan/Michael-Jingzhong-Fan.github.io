import { openBuilderTools } from './support/editor';
import { rememberContentView, saveDesignedPage } from './support/editor';
import { test, expect, type Page } from '@playwright/test';
import { ownerKey } from './support/config';
import { blankSite, newBlock, siteRecord } from '../lib/site-builder';
import { resourcePresets, resourceSchema } from '../lib/records';
test.beforeEach(async ({ page }) => rememberContentView(page));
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
  await openBuilderTools(page);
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
    await openBuilderTools(page);
    await page.getByRole('button', { name: 'Data & apps', exact: true }).click();
    await expect(
      page.getByRole('heading', { name: 'A memory worth keeping', exact: true }),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Layout', exact: true }).click();
    await page.getByRole('button', { name: 'Open visual page canvas', exact: true }).click();
    await page.getByRole('tab', { name: 'Components', exact: true }).click();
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
    await inspector.getByText('Arrange visually', { exact: true }).click();
    const entryLayout = inspector.getByLabel('Entry layout preview', { exact: true });
    await entryLayout
      .getByRole('button', { name: 'Title & author', exact: true })
      .click({ button: 'right' });
    await inspector.getByRole('button', { name: 'Move selected part up', exact: true }).click();
    await expect(entryLayout.getByRole('button').first()).toHaveText('Title & author');
    await inspector.getByRole('button', { name: 'Move selected part down', exact: true }).click();
    await expect(entryLayout.getByRole('button').first()).toHaveText('Cover image or video');
    await inspector
      .getByRole('combobox', { name: 'Entry layout', exact: true })
      .selectOption('split');
    await entryLayout.getByRole('button', { name: 'Writing · hidden', exact: true }).click();
    await inspector
      .getByRole('combobox', { name: 'Place selected part in', exact: true })
      .selectOption('aside');
    await expect(
      entryLayout
        .locator('.entry-region-aside')
        .getByRole('button', { name: 'Writing · hidden', exact: true }),
    ).toBeVisible();
    await inspector
      .getByRole('combobox', { name: 'Place selected part in', exact: true })
      .selectOption('main');
    await entryLayout
      .getByRole('button', { name: 'Writing · hidden', exact: true })
      .dragTo(entryLayout.getByRole('region', { name: 'Side panel', exact: true }));
    await expect(
      inspector.getByRole('combobox', { name: 'Place selected part in', exact: true }),
    ).toHaveValue('aside');
    await inspector.getByText('Choose fields', { exact: true }).click();
    await inspector.getByRole('combobox', { name: 'group', exact: true }).selectOption('stage');
    await inspector.getByText('Arrange entry content', { exact: true }).click();
    await inspector.getByRole('checkbox', { name: 'writing', exact: true }).check();
    await inspector.getByRole('button', { name: 'Move heading up', exact: true }).click();
    await page
      .locator('.design-inspector')
      .getByRole('combobox', { name: 'Presentation', exact: true })
      .selectOption({ label: 'Tier rows / list' });
    await saveDesignedPage(page);
    await expect(page.getByRole('status', { name: 'Site operation' })).toContainText(
      'saved privately',
    );
    const saved = siteRecord.parse(await (await page.request.get('/api/admin/sites/' + id)).json());
    const connected = saved.draft.pages.flatMap((p) => p.blocks).find((b) => b.kind === 'records');
    expect(connected?.settings.recordDesign?.preset).toBe('compact');
    expect(connected?.settings.recordDesign?.composition).toBe('split');
    expect(connected?.settings.recordDesign?.regions?.writing).toBe('aside');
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

test('community recipes compose personal progress, annotations, threaded answers and event responses', async ({
  page,
}) => {
  test.setTimeout(120000);
  const id = 'community-' + Date.now();
  await setup(page, id);
  try {
    await open(page, id);
    const workshop = page.locator('.data-workshop');
    await workshop.getByRole('button', { name: 'Create data source', exact: true }).click();
    await workshop
      .getByRole('combobox', { name: 'Starting point', exact: true })
      .selectOption('questions');
    await workshop.getByText('Community features', { exact: true }).click();
    for (const name of [
      'Personal lists, progress and ratings',
      'Event responses',
      'Inline passage annotations',
    ])
      await workshop.getByRole('checkbox', { name, exact: true }).check();
    await workshop.getByRole('button', { name: 'Save data source', exact: true }).click();
    await expect(workshop.getByRole('status', { name: 'Data operation' })).toContainText(
      'Data source saved',
    );
    await workshop.getByRole('button', { name: 'Add entry', exact: true }).click();
    const form = workshop.getByRole('form', { name: 'Record editor' });
    await form.getByLabel('Title', { exact: true }).fill('A question for our community');
    await form.getByLabel('Writing', { exact: true }).fill('A passage worth discussing.');
    await form.getByRole('combobox', { name: 'Topic', exact: true }).selectOption('Technical');
    await form.getByRole('button', { name: 'Save entry', exact: true }).click();
    await expect(
      workshop.getByRole('heading', { name: 'A question for our community', exact: true }),
    ).toBeVisible();
    await workshop
      .getByRole('combobox', { name: 'Filter Topic', exact: true })
      .selectOption('General');
    await expect(workshop.getByText('No entries yet.', { exact: true })).toBeVisible();
    await workshop
      .getByRole('combobox', { name: 'Filter Topic', exact: true })
      .selectOption('Technical');
    await expect(
      workshop.getByRole('heading', { name: 'A question for our community', exact: true }),
    ).toBeVisible();
    await workshop.getByRole('button', { name: 'Details & activity', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Entry: A question for our community' });
    await expect(dialog.getByRole('heading', { name: 'Your activity', exact: true })).toBeVisible();
    await dialog.getByRole('checkbox', { name: 'Save to my list', exact: true }).check();
    await dialog
      .getByRole('combobox', { name: 'My status', exact: true })
      .selectOption('in-progress');
    await dialog.getByLabel('My progress', { exact: true }).fill('12');
    await dialog.getByLabel('My rating out of ten', { exact: true }).fill('8.5');
    await dialog
      .getByLabel('My private notes', { exact: true })
      .fill('Private context for this entry');
    await dialog.getByRole('combobox', { name: 'My vote', exact: true }).selectOption('1');
    await dialog.getByRole('checkbox', { name: 'I am going', exact: true }).check();
    await dialog.getByRole('button', { name: 'Save my activity', exact: true }).click();
    await expect(dialog.getByText('Going: 1', { exact: true })).toBeVisible();
    await expect(dialog.getByText('Community rating: 8.5/10 (1)', { exact: true })).toBeVisible();
    await dialog.getByText('Annotate a passage', { exact: true }).click();
    await dialog.getByLabel('Quote from this entry', { exact: true }).fill('passage worth');
    await dialog.getByRole('textbox', { name: 'Comment', exact: true }).fill('A considered answer');
    await dialog.getByRole('button', { name: 'Post comment', exact: true }).click();
    const answer = dialog.locator('.activity-comment').filter({ hasText: 'A considered answer' });
    await expect(answer.getByText('passage worth', { exact: true })).toBeVisible();
    await answer.getByRole('button', { name: 'Upvote comment', exact: true }).click();
    await expect(answer.getByText('Score: 1', { exact: true })).toBeVisible();
    await answer.getByRole('button', { name: 'Accept answer', exact: true }).click();
    await expect(answer.getByText('· Accepted answer', { exact: true })).toBeVisible();
    await answer.getByRole('button', { name: 'Reply', exact: true }).click();
    await dialog
      .getByRole('textbox', { name: 'Comment', exact: true })
      .fill('Thank you for explaining');
    await dialog.getByRole('button', { name: 'Post comment', exact: true }).click();
    await expect(dialog.getByText('Thank you for explaining', { exact: true })).toBeVisible();
    await dialog.getByLabel('My progress', { exact: true }).fill('99');
    await dialog.getByRole('button', { name: 'Refresh discussion', exact: true }).click();
    await expect(dialog.getByLabel('My progress', { exact: true })).toHaveValue('99');
    await page.route(
      '**/records/*/state',
      (route) =>
        route.fulfill({
          status: 409,
          contentType: 'application/json',
          body: JSON.stringify({ error: 'This activity changed; reload before saving' }),
        }),
      { times: 1 },
    );
    await dialog.getByRole('button', { name: 'Save my activity', exact: true }).click();
    await expect(dialog.getByRole('alert')).toContainText('activity changed');
    await expect(dialog.getByLabel('My progress', { exact: true })).toHaveValue('99');
    page.once('dialog', (d) => d.accept());
    await dialog.getByRole('button', { name: 'Reload my activity', exact: true }).click();
    await expect(dialog.getByLabel('My progress', { exact: true })).toHaveValue('12');
    await dialog.getByRole('button', { name: 'Close discussion', exact: true }).click();
    await expect(dialog.getByRole('form', { name: 'Add comment' })).toHaveCount(0);
    await dialog.getByRole('button', { name: 'Reopen discussion', exact: true }).click();
    await expect(dialog.getByRole('form', { name: 'Add comment' })).toBeVisible();
    await dialog.evaluate((el) => {
      el.scrollTop = 0;
    });
    await dialog.screenshot({ path: test.info().outputPath('activity-desktop.png') });
    await page.setViewportSize({ width: 390, height: 844 });
    await dialog.evaluate((el) => {
      el.scrollTop = 0;
    });
    await dialog.screenshot({ path: test.info().outputPath('activity-mobile.png') });
    expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
    await dialog.getByRole('button', { name: 'Close entry', exact: true }).click();
    await workshop.getByText('Filter and sort entries', { exact: true }).click();
    await workshop
      .getByRole('combobox', { name: 'Personal list', exact: true })
      .selectOption('saved');
    await expect(
      workshop.getByRole('heading', { name: 'A question for our community', exact: true }),
    ).toBeVisible();
    await page.reload();
    await open(page, id);
    await workshop.getByRole('button', { name: 'Details & activity', exact: true }).click();
    await expect(
      dialog.getByRole('textbox', { name: 'My private notes', exact: true }),
    ).toHaveValue('Private context for this entry', { timeout: 15000 });
    await expect(dialog.getByLabel('My progress', { exact: true })).toHaveValue('12');
    await dialog.getByRole('button', { name: 'Close entry', exact: true }).click();
  } finally {
    await cleanup(page, id);
  }
});
