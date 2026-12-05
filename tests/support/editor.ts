import { blogKits, templateGroup } from '../../lib/blog-kits';
import { expect, type Page } from '@playwright/test';
/** These scenarios inspect the content preview while testing advanced layout tools. */
export async function rememberContentView(page: Page) {
  await page.addInitScript(() => {
    try {
      if (!localStorage.getItem('test-content-preview')) {
        localStorage.setItem('in-between:canvas-structure', 'false');
        localStorage.setItem('test-content-preview', 'true');
      }
    } catch {}
  });
}
export async function saveDesignedPage(page: Page) {
  await savePageDraft(page);
  await page.getByRole('button', { name: '3 · Content', exact: true }).click();
  await expect(page.locator('.editor-mode-content')).toBeVisible();
  await saveContentAndReview(page);
}

/** Advanced tools are intentionally disclosed only when needed. */
export async function openBuilderTools(page: Page) {
  const tools = page.locator('.builder-utility-menu');
  await expect(tools.or(page.locator('.design-workbench'))).toBeVisible();
  if (await page.locator('.design-workbench').isVisible()) await closePageEditor(page);
  await expect(tools).toBeVisible();
  if (!(await tools.evaluate((el) => (el as HTMLDetailsElement).open)))
    await tools.locator(':scope > summary').click();
}

/** Saving and workflow navigation are deliberately separate actions. */
export async function savePageDraft(page: Page) {
  const save = page.getByRole('button', { name: 'Save draft', exact: true });
  await expect(save).toBeVisible();
  if (await save.isEnabled()) {
    await save.click();
    await expect(page.locator('.canvas-save-state')).toHaveText('Saved private draft');
  }
}
export async function saveLayoutAndContinue(page: Page) {
  await savePageDraft(page);
  await page.getByRole('button', { name: '3 · Content', exact: true }).click();
}
export async function saveContentAndReview(page: Page) {
  await savePageDraft(page);
  const stage = page.getByRole('button', { name: '4 · Review & publish', exact: true });
  if (await stage.isVisible()) await stage.click();
  else {
    await page.getByRole('button', { name: 'Done', exact: true }).click();
    await page.getByRole('button', { name: 'Review & publish', exact: true }).click();
  }
}
export async function closePageEditor(page: Page) {
  const done = page.getByRole('button', { name: 'Done', exact: true });
  if (await done.isVisible()) await done.click();
  else await page.getByRole('button', { name: '1 · Pages', exact: true }).click();
}

/** Exercise the public creation path, including naming a file from its editor header. */
export async function createLibraryDocument(
  page: Page,
  name: string,
  template = '',
  website = true,
) {
  await page.goto('/studio');
  await page.getByRole('button', { name: 'New document', exact: true }).click();
  if (website || template) {
    await page.getByRole('menuitem', { name: 'Website or template…', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Choose a starting point', exact: true });
    if (template) {
      await dialog.getByRole('button', { name: templateGroup(template), exact: true }).click();
      const title = blogKits.find((k) => k.id === template)!.name.split(' · ')[0];
      await dialog
        .locator('.library-template-grid > button')
        .filter({ has: page.getByText(title, { exact: true }) })
        .click();
    } else await dialog.getByRole('button', { name: /^Blank website/ }).click();
  } else await page.getByRole('menuitem', { name: 'Blank note', exact: true }).click();
  await expect(page.locator('.design-workbench')).toBeVisible();
  const id = new URL(page.url()).searchParams.get('site')!;
  await page.getByRole('button', { name: /^Rename document:/ }).click();
  const rename = page.getByRole('dialog', { name: 'Rename document', exact: true });
  await rename.getByRole('textbox', { name: 'Document name', exact: true }).fill(name);
  await rename.getByRole('button', { name: 'Use this name', exact: true }).click();
  await savePageDraft(page);
  return id;
}

export async function openPageCanvas(page: Page) {
  const editor = page.locator('.design-workbench'),
    launch = page.getByRole('button', { name: 'Open visual page canvas', exact: true });
  await expect(editor.or(launch)).toBeVisible();
  if (!(await editor.isVisible())) await launch.click();
  await expect(editor).toBeVisible();
}
