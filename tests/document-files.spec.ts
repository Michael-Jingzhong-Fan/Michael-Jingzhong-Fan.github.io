import { test, expect, type Page } from '@playwright/test';
import { ownerKey } from './support/config';
const origin = 'http://127.0.0.1:3000';
async function file(page: Page, label: string) {
  await page.locator('.document-file-menu > summary').click();
  await page.getByRole('button', { name: label, exact: true }).click();
}
async function nameDocument(page: Page, id: string, name: string) {
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('textbox', { name: 'Document name', exact: true }).fill(name);
  await dialog.getByText('Document address', { exact: true }).click();
  await dialog.getByRole('textbox', { name: 'Document ID', exact: true }).fill(id);
}
async function saveContent(page: Page) {
  await expect(page.locator('.editor-mode-content')).toBeVisible();
  await page.getByRole('button', { name: 'Save & review', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Review & publish', exact: true })).toBeVisible();
}
test('File creates notes, makes private copies, merges page pools and supports keyboard page copy/paste/delete', async ({
  page,
}) => {
  test.setTimeout(120000);
  expect(
    (
      await page.request.post('/api/auth/login', { headers: { origin }, data: { key: ownerKey } })
    ).ok(),
  ).toBe(true);
  const suffix = crypto.randomUUID().slice(0, 8),
    source = 'file-source-' + suffix,
    copy = 'file-copy-' + suffix,
    target = 'file-target-' + suffix;
  try {
    await page.goto('/studio');
    await file(page, 'New document');
    await nameDocument(page, source, 'Source note');
    await page.getByRole('button', { name: 'Create document', exact: true }).click();
    await saveContent(page);
    const original = await (await page.request.get(`/api/admin/sites/${source}`)).json();
    await file(page, 'Make a copy');
    await nameDocument(page, copy, 'Independent note');
    await page.getByRole('button', { name: 'Create private copy', exact: true }).click();
    await saveContent(page);
    const copied = await (await page.request.get(`/api/admin/sites/${copy}`)).json();
    expect(copied.publishedRevision).toBeNull();
    expect(copied.draft.pages[0].blocks[0].title).toBe(original.draft.pages[0].blocks[0].title);
    await file(page, 'New document');
    await nameDocument(page, target, 'Destination note');
    await page.getByRole('button', { name: 'Create document', exact: true }).click();
    await saveContent(page);
    await file(page, 'Merge another document…');
    const merge = page.getByRole('dialog', { name: 'Merge documents' });
    await merge
      .getByRole('combobox', { name: 'Document to add', exact: true })
      .selectOption(source);
    await merge
      .getByRole('textbox', { name: 'Place these pages under', exact: true })
      .fill('collected');
    await merge.getByRole('button', { name: 'Review pages to merge', exact: true }).click();
    await expect(merge.getByRole('region', { name: 'Merge review' })).toContainText('Source note');
    await merge.getByRole('button', { name: 'Merge reviewed pages', exact: true }).click();
    await expect(merge).toHaveCount(0);
    await expect(
      page.getByRole('heading', { name: 'Pages & hierarchy', exact: true }),
    ).toBeVisible();
    const result = await (await page.request.get(`/api/admin/sites/${target}`)).json();
    expect(result.publishedRevision).toBeNull();
    expect(result.draft.pages).toHaveLength(2);
    expect(result.draft.pages[1].path).toBe('/collected');
    expect(result.draft.pages[1].id).not.toBe(original.draft.pages[0].id);
    expect((await (await page.request.get(`/api/admin/sites/${source}`)).json()).revision).toBe(
      original.revision,
    );
    const outline = page.getByRole('navigation', { name: 'Website pages', exact: true });
    await outline.getByRole('button', { name: 'Destination note', exact: true }).focus();
    await page.keyboard.press('ControlOrMeta+c');
    await page.keyboard.press('ControlOrMeta+v');
    await expect(
      outline.getByRole('button', { name: 'Destination note copy', exact: true }),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Save site draft', exact: true }).click();
    await expect(page.getByRole('status', { name: 'Site operation' })).toContainText('Draft saved');
    const pasted = await (await page.request.get(`/api/admin/sites/${target}`)).json();
    expect(pasted.draft.pages).toHaveLength(3);
    expect(pasted.draft.pages[2].formatLink.parentId).toBe(pasted.draft.pages[0].id);
    expect(pasted.draft.pages[2].blocks[0].id).not.toBe(pasted.draft.pages[0].blocks[0].id);
    await outline.getByRole('button', { name: 'Destination note copy', exact: true }).focus();
    page.once('dialog', (d) => d.accept());
    await page.keyboard.press('Backspace');
    await expect(
      outline.getByRole('button', { name: 'Destination note copy', exact: true }),
    ).toHaveCount(0);
    await page.getByRole('button', { name: 'Save site draft', exact: true }).click();
    await expect(page.getByRole('status', { name: 'Site operation' })).toContainText('Draft saved');
    await page.setViewportSize({ width: 390, height: 844 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(
      true,
    );
    await page.screenshot({
      path: test.info().outputPath('merged-document-mobile.png'),
      fullPage: true,
    });
  } finally {
    for (const id of [target, copy, source]) {
      const r = await page.request.get(`/api/admin/sites/${id}`);
      if (r.ok()) {
        const revision = (await r.json()).revision;
        await page.request.post(`/api/admin/sites/${id}/unpublish`, {
          headers: { origin },
          data: { revision },
        });
        await page.request.delete(`/api/admin/sites/${id}?revision=${revision}`, {
          headers: { origin },
        });
      }
    }
  }
});
