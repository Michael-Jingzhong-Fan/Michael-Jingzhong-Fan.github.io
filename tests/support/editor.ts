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
  await page.getByRole('button', { name: 'Content', exact: true }).click();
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

/** Wait for persistence; optional Ctrl-S remains useful for deterministic structural checks. */
export async function savePageDraft(page: Page) {
  await page.keyboard.press('ControlOrMeta+s');
  await expect(page.locator('.canvas-save-state')).toHaveText('All changes saved', {
    timeout: 15000,
  });
}
export async function sharePublic(page: Page) {
  await page.getByRole('button', { name: 'Share', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Share document' });
  page.once('dialog', (d) => d.accept());
  await dialog.getByLabel('General access').selectOption('public');
  await expect(dialog.getByLabel('General access')).toHaveValue('public');
  await dialog.getByRole('button', { name: 'Close sharing' }).click();
}
export async function saveLayoutAndContinue(page: Page) {
  await savePageDraft(page);
  await page.getByRole('button', { name: 'Content', exact: true }).click();
}
/** Historical helper name: saves and returns to Pages; publishing is now a Share action. */
export async function saveContentAndReview(page: Page) {
  await savePageDraft(page);
  await closePageEditor(page);
  await expect(page.locator('.builder-save-state')).toContainText('All changes saved');
}
export async function closePageEditor(page: Page) {
  const done = page.getByRole('button', { name: 'Done', exact: true });
  if (await done.isVisible()) await done.click();
  else await page.getByRole('button', { name: 'Pages', exact: true }).click();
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
