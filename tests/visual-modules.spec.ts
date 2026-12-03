import { rememberContentView } from './support/editor';
import { test, expect } from '@playwright/test';
import { ownerKey } from './support/config';
import { blankSite, newBlock } from '../lib/site-builder';

test.beforeEach(async ({ page }) => rememberContentView(page));
const origin = 'http://127.0.0.1:3000';
async function remove(request: import('@playwright/test').APIRequestContext, id: string) {
  const r = await request.get('/api/admin/sites/' + id);
  if (!r.ok()) return;
  const revision = (await r.json()).revision;
  await request.post(`/api/admin/sites/${id}/unpublish`, {
    headers: { origin },
    data: { revision },
  });
  await request.delete(`/api/admin/sites/${id}?revision=${revision}`, { headers: { origin } });
}
test('the open-source visual canvas edits a real component and saves it through the site contract', async ({
  page,
}) => {
  test.setTimeout(60000);
  const id = 'visual-' + Date.now();
  await page.route('https://cdn.puck.run/**', (route) => route.abort());
  await page.request.post('/api/auth/login', { headers: { origin }, data: { key: ownerKey } });
  const site = blankSite(id, 'Visual workspace');
  const layout = newBlock('layout');
  layout.children = [
    newBlock('navigation'),
    { ...newBlock('markdown'), title: 'Editable canvas block', text: 'Original canvas paragraph' },
  ];
  site.pages[0].blocks = [layout];
  expect(
    (await page.request.post('/api/admin/sites', { headers: { origin }, data: site })).ok(),
  ).toBe(true);
  try {
    await page.goto('/studio/sites');
    await page.getByRole('combobox', { name: 'Website', exact: true }).selectOption(id);
    await page.goto(`/studio/sites?site=${id}&tool=design&editor=advanced`);
    await expect(
      page.getByRole('region', { name: 'Visual page editor', exact: true }),
    ).toBeVisible();
    await expect(page.frameLocator('iframe').locator('.module-layout')).toBeVisible();
    await page
      .frameLocator('iframe')
      .getByRole('heading', { name: 'Editable canvas block', exact: true })
      .click({ force: true });
    const text = page.getByRole('textbox', { name: 'Text / Markdown', exact: true });
    await expect(page.getByRole('textbox', { name: 'Title', exact: true })).toHaveValue(
      'Editable canvas block',
    );
    await text.focus();
    await text.fill('Changed in the functional visual canvas');
    await expect(page.frameLocator('iframe').locator('.builder-prose')).toContainText(
      'Changed in the functional visual canvas',
    );
    await page.getByText('More actions', { exact: true }).click();
    await page.getByRole('button', { name: 'Keep changes in workshop', exact: true }).click();
    await expect(page.getByRole('status', { name: 'Site operation' })).toContainText(
      'Canvas applied',
    );
    await page.getByRole('button', { name: 'Save site draft', exact: true }).click();
    await expect(page.getByRole('status', { name: 'Site operation' })).toContainText('Draft saved');
    const record = await (await page.request.get('/api/admin/sites/' + id)).json();
    expect(record.draft.pages[0].blocks[0].children[1].text).toBe(
      'Changed in the functional visual canvas',
    );
    expect(record.draft.pages[0].blocks[0].children[0].kind).toBe('navigation');
    expect((await page.request.get('/api/sites/' + id)).status()).toBe(404);
  } finally {
    await remove(page.request, id);
  }
});
test('functional modules stream an uploaded video, calculate tables and require an explicit meeting join', async ({
  page,
  browser,
}) => {
  test.setTimeout(60000);
  const id = 'modules-' + Date.now();
  await page.request.post('/api/auth/login', { headers: { origin }, data: { key: ownerKey } });
  await page.goto('/studio');
  const video = await page.evaluate(async () => {
    const canvas = document.createElement('canvas');
    canvas.width = 160;
    canvas.height = 90;
    const ctx = canvas.getContext('2d')!;
    const stream = canvas.captureStream(10);
    const recorder = new MediaRecorder(stream, { mimeType: 'video/webm;codecs=vp8' });
    const pieces: Blob[] = [];
    const done = new Promise<Blob>((resolve) => {
      recorder.ondataavailable = (e) => pieces.push(e.data);
      recorder.onstop = () => resolve(new Blob(pieces, { type: 'video/webm' }));
    });
    recorder.start();
    for (let i = 0; i < 10; i++) {
      ctx.fillStyle = i % 2 ? '#d8b09b' : '#111113';
      ctx.fillRect(0, 0, 160, 90);
      await new Promise((r) => setTimeout(r, 80));
    }
    recorder.stop();
    const blob = await done;
    stream.getTracks().forEach((t) => t.stop());
    return Array.from(new Uint8Array(await blob.arrayBuffer()));
  });
  const upload = await page.request.post('/api/admin/assets', {
    headers: { origin },
    multipart: {
      file: { name: 'sample.webm', mimeType: 'video/webm', buffer: Buffer.from(video) },
    },
  });
  expect(upload.ok()).toBe(true);
  const asset = (await upload.json()).videoUrl;
  const site = blankSite(id, 'Functional modules');
  site.theme.navigationStyle = 'none';
  const section = newBlock('layout');
  section.settings = { columns: 2, ratio: 'sidebar-left' };
  section.children = [
    newBlock('navigation'),
    {
      ...newBlock('markdown'),
      title: 'A real module page',
      text: 'Composed in the website framework.',
    },
  ];
  const sheet = newBlock('spreadsheet');
  sheet.title = 'A useful table';
  sheet.settings = {
    columnHeaders: ['Item', 'Value'],
    cells: [
      ['One', '2'],
      ['Two', '3'],
      ['Total', '=SUM(B1:B2)'],
    ],
  };
  site.pages[0].blocks = [
    section,
    sheet,
    { ...newBlock('video'), title: 'Uploaded video', settings: { videoUrl: asset } },
    newBlock('call'),
    {
      ...newBlock('product'),
      title: 'Example product',
      settings: { checkoutUrl: 'https://buy.stripe.com/example', amount: 4.99, currency: 'GBP' },
    },
  ];
  expect(
    (await page.request.post('/api/admin/sites', { headers: { origin }, data: site })).ok(),
  ).toBe(true);
  expect(
    (
      await page.request.post(`/api/admin/sites/${id}/publish`, {
        headers: { origin },
        data: { revision: 1 },
      })
    ).ok(),
  ).toBe(true);
  const anon = await browser.newContext();
  const p = await anon.newPage();
  try {
    await p.route('https://meet.jit.si/**', (r) =>
      r.fulfill({ contentType: 'text/html', body: '<h1>Local meeting test</h1>' }),
    );
    await p.goto('/sites/' + id);
    await expect(p.getByRole('heading', { name: 'A real module page', exact: true })).toBeVisible();
    await expect(p.locator('.site-header')).toHaveCount(0);
    await expect(p.getByRole('navigation', { name: 'Page navigation' })).toBeVisible();
    const table = p.getByRole('table');
    await expect(table.getByRole('cell', { name: '5', exact: true })).toBeVisible();
    const downloaded = p.waitForEvent('download');
    await p.getByRole('button', { name: 'Download spreadsheet CSV' }).click();
    expect((await downloaded).suggestedFilename()).toMatch(/\.csv$/);
    const player = p.locator('video');
    await expect
      .poll(() => player.evaluate((v: HTMLVideoElement) => v.readyState))
      .toBeGreaterThan(0);
    await player.evaluate((v: HTMLVideoElement) => {
      v.muted = true;
      return v.play();
    });
    await expect
      .poll(() => player.evaluate((v: HTMLVideoElement) => v.currentTime))
      .toBeGreaterThan(0);
    const range = await anon.request.get(origin + asset, { headers: { range: 'bytes=0-15' } });
    expect(range.status()).toBe(206);
    expect(range.headers()['content-range']).toMatch(/^bytes 0-15\//);
    await expect(p.locator('iframe')).toHaveCount(0);
    await p.getByRole('button', { name: 'Join meeting', exact: true }).click();
    await expect(p.locator('iframe')).toHaveCount(1);
    await p.getByRole('button', { name: 'Leave meeting', exact: true }).click();
    await expect(p.locator('iframe')).toHaveCount(0);
    await expect(
      p.getByRole('link', { name: 'Continue to secure checkout ↗', exact: true }),
    ).toHaveAttribute('href', 'https://buy.stripe.com/example');
    await p.setViewportSize({ width: 390, height: 844 });
    expect(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(
      true,
    );
  } finally {
    await anon.close();
    await remove(page.request, id);
  }
});
