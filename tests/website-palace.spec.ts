import { test, expect } from '@playwright/test';
import { blankSite, newBlock } from '../lib/site-builder';
import { ownerKey } from './support/config';
const origin = 'http://127.0.0.1:3000';
test('page palace and hierarchy share pages, links, saved positions and visitor navigation', async ({
  page,
  browserName,
  browser,
}) => {
  test.setTimeout(90000);
  await page.request.post('/api/auth/login', { headers: { origin }, data: { key: ownerKey } });
  const id = 'page-palace-' + crypto.randomUUID().slice(0, 8),
    site = blankSite(id, 'Spatial notebook');
  site.pages[0].blocks = [
    { ...newBlock('markdown'), title: 'Welcome', text: 'A memory of the first room.' },
  ];
  site.pages.push({
    ...structuredClone(site.pages[0]),
    id: 'review',
    title: 'Review',
    path: '/review',
    blocks: [
      { ...newBlock('markdown'), title: 'Selected excerpt', text: 'Chosen representation' },
      { ...newBlock('markdown'), title: 'Other content', text: 'Must not be embedded' },
    ],
  });
  const created = await page.request.post('/api/admin/sites', { headers: { origin }, data: site });
  expect(created.ok(), await created.text()).toBe(true);
  try {
    await page.goto('/studio/sites?site=' + id + '&tool=pages');
    await page.getByRole('button', { name: 'Memory palace', exact: true }).click();
    const palace = page.getByRole('region', { name: 'Website memory palace' });
    await expect(page.locator('.builder-fields')).toBeHidden();
    await palace.getByRole('button', { name: 'Place unarranged pages', exact: true }).click();
    if (browserName === 'chromium') {
      await palace.getByRole('button', { name: 'Step inside ↗', exact: true }).click();
      await expect(palace.locator('canvas')).toBeVisible();
      await expect(palace.locator('.palace-page-card').first()).toBeVisible();
      await page.screenshot({ path: test.info().outputPath('page-palace-3d.png') });
    }

    await palace
      .getByRole('combobox', { name: 'Link this page to', exact: true })
      .selectOption('review');
    await palace.getByRole('button', { name: 'Add page link', exact: true }).click();
    await palace
      .getByRole('combobox', { name: 'Selected page', exact: true })
      .selectOption('review');
    await palace
      .getByText('What this page shows when embedded or placed in the palace', { exact: true })
      .click();
    await palace
      .getByRole('combobox', { name: 'Default presentation', exact: true })
      .selectOption('component');
    await palace
      .getByRole('combobox', { name: 'Representative component', exact: true })
      .selectOption(site.pages[1].blocks[0].id);

    await page.getByRole('button', { name: 'Save draft', exact: true }).click();
    await expect(page.getByRole('status', { name: 'Site operation' })).toContainText('Draft saved');
    await page.setViewportSize({ width: 390, height: 844 });
    await palace
      .getByRole('combobox', { name: 'Selected page', exact: true })
      .scrollIntoViewIfNeeded();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(
      true,
    );
    await page.screenshot({ path: test.info().outputPath('page-palace-mobile.png') });
    await page.setViewportSize({ width: 1280, height: 720 });
    const saved = await (await page.request.get('/api/admin/sites/' + id)).json();
    expect(Object.keys(saved.draft.pagePalace.layout.placements)).toHaveLength(2);
    expect(saved.draft.pages[0].blocks.at(-1).settings.pageId).toBe('review');
    await page.reload();
    await page.getByRole('button', { name: 'Memory palace', exact: true }).click();
    await palace
      .getByRole('combobox', { name: 'Selected page', exact: true })
      .selectOption('review');
    await palace.getByRole('button', { name: 'Open embedded preview', exact: true }).click();
    const embedded = palace.frameLocator('iframe');
    await expect(embedded.getByText('Chosen representation', { exact: true })).toBeVisible();
    await expect(embedded.getByText('Must not be embedded', { exact: true })).toHaveCount(0);
    await palace.getByRole('button', { name: 'Edit this page', exact: true }).click();
    await expect(
      page.getByRole('navigation', { name: 'Website pages', exact: true }),
    ).toBeVisible();
    const result = await page.request.post(`/api/admin/sites/${id}/publish`, {
      headers: { origin },
      data: { revision: saved.revision },
    });
    expect(result.ok(), await result.text()).toBe(true);
    const privateDraft = structuredClone(saved.draft);
    privateDraft.pages[1].blocks[0].text = 'Private draft marker';
    const changedDraft = await page.request.put('/api/admin/sites/' + id, {
      headers: { origin },
      data: { revision: saved.revision, definition: privateDraft },
    });
    expect(changedDraft.ok(), await changedDraft.text()).toBe(true);
    const visitor = await browser.newContext({ baseURL: origin });
    try {
      const publicPresentation = await visitor.request.get(`/sites/${id}/review?presentation=1`);
      expect(publicPresentation.headers()['x-frame-options']).toBe('SAMEORIGIN');
      expect(await publicPresentation.text()).toContain('Chosen representation');
      expect(await publicPresentation.text()).not.toContain('Private draft marker');
      const privatePresentation = await visitor.request.get(
        `/studio/sites/${id}/preview/review?presentation=1`,
      );
      expect(await privatePresentation.text()).not.toContain('Private draft marker');
      // Async root rendering may stream Next's redirect instead of an HTTP 307.
      // Exercise the actual browser redirect and its final framing policy too.
      const privatePage = await visitor.newPage();
      await privatePage.goto(`/studio/sites/${id}/preview/review?presentation=1`);
      await expect(privatePage).toHaveURL(origin + '/studio');
      expect((await visitor.request.get('/studio')).headers()['x-frame-options']).toBe('DENY');
    } finally {
      await visitor.close();
    }

    await page.goto('/sites/' + id);
    await page.getByText('Explore this website as a memory palace', { exact: true }).click();
    await page.getByRole('button', { name: 'Select page: Review', exact: true }).click();
    await page.getByRole('button', { name: 'Open embedded preview', exact: true }).click();
    await expect(
      page.frameLocator('iframe').getByText('Chosen representation', { exact: true }),
    ).toBeVisible();
    await expect(
      page.frameLocator('iframe').getByText('Must not be embedded', { exact: true }),
    ).toHaveCount(0);
    await page.getByRole('link', { name: 'Open Review ↗', exact: true }).click();
    await expect(page).toHaveURL(new RegExp('/review$'));
  } finally {
    const current = await (await page.request.get('/api/admin/sites/' + id)).json();
    await page.request.post(`/api/admin/sites/${id}/unpublish`, {
      headers: { origin },
      data: { revision: current.revision },
    });
    await page.request.delete(`/api/admin/sites/${id}?revision=${current.revision}`, {
      headers: { origin },
    });
  }
});

test('embedded editors retain unsaved work when closing or switching palace views is cancelled', async ({
  page,
}) => {
  test.setTimeout(90000);
  await page.request.post('/api/auth/login', { headers: { origin }, data: { key: ownerKey } });
  const id = 'palace-work-' + crypto.randomUUID().slice(0, 8),
    site = blankSite(id, 'Editable preview');
  const { arrangeWebsite } = await import('../lib/website-palace');
  site.pages[0].blocks = [
    {
      ...newBlock('text-editor'),
      title: 'Scratch note',
      settings: { editorText: 'Starting text' },
    },
  ];
  site.pages[0].presentation = { mode: 'component', blockId: site.pages[0].blocks[0].id };
  site.pages.push(
    { ...structuredClone(site.pages[0]), id: 'work', title: 'Work', path: '/work' },
    { ...structuredClone(site.pages[0]), id: 'folder', title: 'Folder', path: '/folder' },
  );
  site.pagePalace = arrangeWebsite(site);
  const created = await page.request.post('/api/admin/sites', { headers: { origin }, data: site });
  expect(created.ok(), await created.text()).toBe(true);
  try {
    await page.goto('/studio/sites?site=' + id + '&tool=pages');
    await page.getByRole('button', { name: 'Memory palace', exact: true }).click();
    const palace = page.getByRole('region', { name: 'Website memory palace' });
    await palace.getByRole('combobox', { name: 'Selected page', exact: true }).selectOption('work');
    await page.getByRole('button', { name: 'Open embedded preview', exact: true }).click();
    const frame = page.frameLocator('iframe');
    const editor = frame.getByRole('textbox', { name: 'Text editor', exact: true });
    await editor.click();
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.insertText('Unsaved work');
    await expect(editor).toContainText('Unsaved work');
    const previewUrl = await palace.locator('iframe').getAttribute('src');
    await palace.getByRole('combobox', { name: 'Parent page', exact: true }).selectOption('folder');
    await expect(palace.locator('iframe')).toHaveAttribute('src', previewUrl!);
    await expect(editor).toContainText('Unsaved work');
    page.once('dialog', (dialog) => dialog.dismiss());
    await page.getByRole('button', { name: 'Review & publish', exact: true }).click();
    await expect(editor).toContainText('Unsaved work');
    await page.getByText('File', { exact: true }).click();
    page.once('dialog', (dialog) => dialog.dismiss());
    await page.getByRole('button', { name: 'Review & publish…', exact: true }).click();
    await expect(editor).toContainText('Unsaved work');
    await page.getByText('File', { exact: true }).click();
    page.once('dialog', (dialog) => dialog.dismiss());
    await page.getByRole('button', { name: 'Hierarchy', exact: true }).click();
    await expect(editor).toContainText('Unsaved work');
    page.once('dialog', (dialog) => dialog.accept());
    await page.getByRole('button', { name: 'Close embedded preview', exact: true }).click();
    await expect(page.locator('iframe')).toHaveCount(0);
  } finally {
    const saved = await (await page.request.get('/api/admin/sites/' + id)).json();
    await page.request.delete(`/api/admin/sites/${id}?revision=${saved.revision}`, {
      headers: { origin },
    });
  }
});
