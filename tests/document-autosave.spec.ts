import { expect } from './support/fields';
import { test } from '@playwright/test';
import { blankSite, newBlock } from '../lib/site-builder';
import { ownerKey } from './support/config';
import { rememberContentView } from './support/editor';
const origin = 'http://127.0.0.1:3000';
test('documents are home; writing autosaves, sharing restricts the saved link, and themes apply without replacing content', async ({
  page,
  browser,
}) => {
  test.setTimeout(120000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await rememberContentView(page);
  expect(
    (
      await page.request.post('/api/auth/login', { headers: { origin }, data: { key: ownerKey } })
    ).ok(),
  ).toBe(true);
  const site = blankSite('autosave-' + crypto.randomUUID().slice(0, 8), 'Autosaved document');
  site.pages[0].blocks = [
    {
      ...newBlock('markdown'),
      title: '',
      text: 'Starting writing',
      settings: { textStyle: 'body' },
    },
  ];
  expect(
    (await page.request.post('/api/admin/sites', { headers: { origin }, data: site })).ok(),
  ).toBe(true);
  const anonymous = await browser.newContext();
  const reader = await anonymous.newPage();
  let themeId = '';
  try {
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'All documents', exact: true })).toBeVisible();
    await expect(page).toHaveURL(origin + '/');
    await page.screenshot({ path: test.info().outputPath('documents-home.png') });
    await page.goto(`/studio/sites?site=${site.id}&tool=content&editor=content`);
    await expect(page.locator('.design-workbench')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Review & publish', exact: true })).toHaveCount(
      0,
    );
    const frame = page.frameLocator('iframe'),
      field = frame
        .locator('.canvas-module[data-canvas-component="' + site.pages[0].blocks[0].id + '"]')
        .getByRole('button', { name: 'Edit text directly', exact: true });
    await field.dblclick();
    const input = frame.getByRole('textbox', { name: 'Edit text directly', exact: true });
    await input.fill('Writing saved without pressing Save');
    await expect
      .poll(
        async () =>
          (await (await page.request.get('/api/admin/sites/' + site.id)).json()).draft.pages[0]
            .blocks[0].text,
      )
      .toBe('Writing saved without pressing Save');
    await expect(page.locator('.canvas-save-state')).toHaveText('All changes saved');
    await expect(input).toBeFocused();
    let delayed = false;
    await page.route('**/api/admin/sites/' + site.id, async (route) => {
      if (route.request().method() === 'PUT' && !delayed) {
        delayed = true;
        await new Promise((resolve) => setTimeout(resolve, 700));
      }
      await route.continue();
    });
    const sending = page.waitForRequest(
      (r) => r.method() === 'PUT' && r.url().endsWith('/api/admin/sites/' + site.id),
    );
    const acknowledged = page.waitForResponse(
      (r) =>
        r.request().method() === 'PUT' &&
        r.url().endsWith('/api/admin/sites/' + site.id) &&
        !!r.request().postData()?.includes('First edit while saving'),
    );
    await input.fill('First edit while saving');
    await sending;
    await input.fill('Writing saved without pressing Save');
    await acknowledged;
    await expect
      .poll(
        async () =>
          (await (await page.request.get('/api/admin/sites/' + site.id)).json()).draft.pages[0]
            .blocks[0].text,
      )
      .toBe('Writing saved without pressing Save');
    await page.context().setOffline(true);
    await input.fill('Offline writing survives reconnect');
    await expect(page.locator('.design-error[role=alert]')).toBeVisible();
    await page.context().setOffline(false);
    await expect
      .poll(
        async () =>
          (await (await page.request.get('/api/admin/sites/' + site.id)).json()).draft.pages[0]
            .blocks[0].text,
        { timeout: 15000 },
      )
      .toBe('Offline writing survives reconnect');
    await input.fill('Writing saved without pressing Save');
    await expect
      .poll(
        async () =>
          (await (await page.request.get('/api/admin/sites/' + site.id)).json()).draft.pages[0]
            .blocks[0].text,
      )
      .toBe('Writing saved without pressing Save');
    await input.fill('Immediate return to Documents');
    await page.getByRole('link', { name: 'Back to document library' }).click();
    await expect(page.locator('.library-main')).toBeVisible();
    expect(
      (await (await page.request.get('/api/admin/sites/' + site.id)).json()).draft.pages[0]
        .blocks[0].text,
    ).toBe('Immediate return to Documents');
    await page.goto(`/studio/sites?site=${site.id}&tool=content&editor=content`);
    await field.dblclick();
    await input.fill('Writing saved without pressing Save');
    await expect(page.locator('.canvas-save-state')).toHaveText('All changes saved');
    await input.press('Escape');
    await page.reload();
    await expect(
      frame.locator('[data-section-id="' + site.pages[0].blocks[0].id + '"] .text-object'),
    ).toContainText('Writing saved without pressing Save');
    expect((await reader.request.get('/api/sites/' + site.id)).status()).toBe(404);
    await page.getByRole('button', { name: 'Share', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Share document' });
    await expect(dialog).toBeVisible();
    await page.screenshot({ path: test.info().outputPath('sharing.png') });
    page.once('dialog', (d) => d.accept());
    await dialog.getByLabel('General access').selectOption('public');
    await expect
      .poll(async () => (await reader.request.get('/api/sites/' + site.id)).status())
      .toBe(200);
    await reader.goto('/sites/' + site.id + '/');
    await expect(
      reader.locator('[data-section-id="' + site.pages[0].blocks[0].id + '"] .text-object'),
    ).toContainText('Writing saved without pressing Save');
    await dialog.getByLabel('General access').selectOption('restricted');
    await expect
      .poll(async () => (await reader.request.get('/api/sites/' + site.id)).status())
      .toBe(404);
    await dialog.getByRole('button', { name: 'Close sharing' }).click();
    await page.goto('/studio/themes');
    await page.getByLabel('Theme name', { exact: true }).fill('Autosave test theme');
    await page.getByLabel('Start from a preset').selectOption('forest');
    await expect(page.getByRole('combobox', { name: 'Font', exact: true })).toHaveFieldValue(
      'sans',
    );
    await expect(page.getByLabel('surface', { exact: true })).toHaveFieldValue('#1a2c24');
    await page.getByLabel('background', { exact: true }).fill('#182736');
    const part = page.getByRole('combobox', { name: 'Part', exact: true });
    await part.selectOption('text');
    await page.locator('.theme-workshop-preview [data-part="header"] strong').click();
    await expect(part).toHaveFieldValue('header');
    await page.getByLabel('header background', { exact: true }).fill('#112233');
    const preview = page.locator('.theme-workshop-preview .site-frame > header');
    await expect(preview).toHaveCSS('background-color', 'rgb(17, 34, 51)');
    await page.getByRole('button', { name: 'Use default header background' }).click();
    await expect(preview).toHaveCSS('background-color', 'rgb(24, 39, 54)');
    const image = await preview.screenshot();
    await page
      .locator('input[type=file]')
      .setInputFiles({ name: 'sample.png', mimeType: 'image/png', buffer: image });
    await expect(preview).toHaveCSS('background-image', /api\/media\//);
    const imageUrl = await preview.evaluate((el) =>
      getComputedStyle(el).backgroundImage.slice(5, -2),
    );
    expect((await reader.request.get(imageUrl)).status()).toBe(404);
    await page.screenshot({ path: test.info().outputPath('theme-workshop.png') });
    await page.getByRole('button', { name: 'Save theme', exact: true }).click();
    await expect(page.getByRole('status')).toContainText('Theme saved');
    await page.setViewportSize({ width: 390, height: 844 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      390,
    );
    await page.screenshot({ path: test.info().outputPath('theme-workshop-mobile.png') });
    await page.setViewportSize({ width: 1280, height: 720 });
    const themes = (await (await page.request.get('/api/themes')).json()).themes;
    themeId = themes.find((t: { name: string }) => t.name === 'Autosave test theme').id;
    await page.goto(`/studio/sites?site=${site.id}&tool=appearance`);
    await page.getByLabel('Apply saved theme').selectOption(themeId);
    await expect
      .poll(
        async () =>
          (await (await page.request.get('/api/admin/sites/' + site.id)).json()).draft.theme
            .background,
      )
      .toBe('#182736');
    await page.goto('/sites/' + site.id + '/');
    await expect(
      page.locator('[data-section-id="' + site.pages[0].blocks[0].id + '"] .text-object'),
    ).toContainText('Writing saved without pressing Save');
    await expect(page.locator('.site-frame [data-site-header]')).toHaveCSS(
      'background-image',
      /api\/media\//,
    );
    expect((await reader.request.get(imageUrl)).status()).toBe(404);
    await page.goto('/');
    const tile = page.locator('[data-document-id="' + site.id + '"]');
    await tile.getByRole('button', { name: 'Actions for ' + site.name }).click();
    await page.getByRole('menuitem', { name: 'Share…', exact: true }).click();
    page.once('dialog', (d) => d.accept());
    await dialog.getByLabel('General access').selectOption('public');
    await expect(dialog.getByLabel('General access')).toHaveFieldValue('public');
    expect((await reader.request.get(imageUrl)).status()).toBe(200);
    await dialog.getByLabel('General access').selectOption('restricted');
    await expect(dialog.getByLabel('General access')).toHaveFieldValue('restricted');
    expect((await reader.request.get(imageUrl)).status()).toBe(404);
    expect(errors).toEqual([]);
  } finally {
    await anonymous.close();
    if (themeId) await page.request.delete('/api/admin/themes/' + themeId, { headers: { origin } });
    const record = await (await page.request.get('/api/admin/sites/' + site.id)).json();
    await page.request.delete(`/api/admin/sites/${site.id}?revision=${record.revision}`, {
      headers: { origin },
    });
  }
});
