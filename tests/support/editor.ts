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
  await page.getByRole('button', { name: 'Save & add content', exact: true }).click();
  await expect(page.locator('.editor-mode-content')).toBeVisible();
  await page.getByRole('button', { name: 'Save & review', exact: true }).click();
}

/** Advanced tools are intentionally disclosed only when needed. */
export async function openBuilderTools(page: Page) {
  const tools = page.locator('.builder-utility-menu');
  await expect(tools).toBeVisible();
  if (!(await tools.evaluate((el) => (el as HTMLDetailsElement).open)))
    await tools.locator(':scope > summary').click();
}
