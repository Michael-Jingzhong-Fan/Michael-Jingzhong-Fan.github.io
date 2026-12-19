import { expect, fieldValue } from './support/fields';
import { test, type Page } from '@playwright/test';
import { ownerKey } from './support/config';
import { deliverPasteEvent } from './support/clipboard';
import { walkBlocks } from '../lib/site-library';
import { blankSite, newBlock, type SiteDefinition } from '../lib/site-builder';
const origin = 'http://127.0.0.1:3000';
async function make(page: Page) {
  page.setDefaultTimeout(10000);
  expect(
    (
      await page.request.post('/api/auth/login', { headers: { origin }, data: { key: ownerKey } })
    ).ok(),
  ).toBe(true);
  const site = blankSite('keyboard-' + crypto.randomUUID().slice(0, 8), 'Keyboard editing');
  site.theme.navigationStyle = 'none';
  site.pages[0].title = 'Home';
  site.pages[0].blocks = [
    { ...newBlock('hero'), title: 'Initial heading', text: 'Keep this writing.' },
  ];
  site.pages.push({
    ...structuredClone(site.pages[0]),
    id: 'appendix',
    title: 'Appendix',
    path: '/appendix',
    blocks: [],
  });
  expect(
    (await page.request.post('/api/admin/sites', { headers: { origin }, data: site })).ok(),
  ).toBe(true);
  return site;
}
async function remove(page: Page, site: SiteDefinition) {
  const result = await page.request.get('/api/admin/sites/' + site.id);
  if (result.ok())
    await page.request.delete(
      `/api/admin/sites/${site.id}?revision=${(await result.json()).revision}`,
      { headers: { origin } },
    );
}
test('outline keyboard edits undo across saves while native text history remains separate', async ({
  page,
}) => {
  test.setTimeout(90000);
  const site = await make(page);
  let releaseSave = () => {};
  try {
    await page.goto(`/studio/sites?site=${site.id}&tool=pages`);
    const outline = page.getByRole('navigation', { name: 'Website pages', exact: true });
    const home = outline.getByRole('button', { name: 'Home', exact: true });
    await home.click();
    await expect(home).toBeFocused();
    await page.keyboard.press('ControlOrMeta+z');
    await expect(page.getByText('No document edits to undo.', { exact: true })).toBeVisible();
    await page.keyboard.press('End');
    await expect(outline.getByRole('button', { name: 'Appendix', exact: true })).toBeFocused();
    await page.keyboard.press('Home');
    await expect(home).toBeFocused();
    await page.keyboard.press('ControlOrMeta+d');
    await expect(outline.getByRole('button', { name: 'Home copy', exact: true })).toBeVisible();
    await page.keyboard.press('ControlOrMeta+z');
    await expect(outline.getByRole('button', { name: 'Home copy', exact: true })).toHaveCount(0);
    await page.keyboard.press('ControlOrMeta+Shift+z');
    await expect(outline.getByRole('button', { name: 'Home copy', exact: true })).toBeVisible();
    const saveReady = new Promise<void>((resolve) => {
      releaseSave = resolve;
    });
    await page.route(`**/api/admin/sites/${site.id}`, async (route) => {
      if (route.request().method() === 'PUT') await saveReady;
      await route.continue();
    });
    await page.keyboard.press('ControlOrMeta+s');
    await expect(
      page.getByRole('button', { name: 'Undo document edit', exact: true }),
    ).toBeDisabled();
    await page.keyboard.press('ControlOrMeta+d');
    await expect(outline.locator('[data-page-index]')).toHaveCount(3);
    releaseSave();
    await expect(page.locator('.builder-save-state')).toContainText('All changes saved');
    let saved = await (await page.request.get('/api/admin/sites/' + site.id)).json();
    expect(saved.draft.pages).toHaveLength(3);
    expect(saved.publishedRevision).toBeNull();
    await outline.getByRole('button', { name: 'Home copy', exact: true }).click();
    page.once('dialog', (dialog) => dialog.accept());
    await page.keyboard.press('Delete');
    await expect(outline.getByRole('button', { name: 'Home copy', exact: true })).toHaveCount(0);
    await page.keyboard.press('ControlOrMeta+z');
    await expect(outline.getByRole('button', { name: 'Home copy', exact: true })).toBeVisible();
    await home.click();
    await page.keyboard.press('ControlOrMeta+z');
    await expect(outline.getByRole('button', { name: 'Home copy', exact: true })).toHaveCount(0);
    await page.keyboard.press('ControlOrMeta+s');
    await expect
      .poll(
        async () =>
          (await (await page.request.get('/api/admin/sites/' + site.id)).json()).draft.pages.length,
      )
      .toBe(2);
    const title = page.getByRole('textbox', { name: 'Page name', exact: true });
    await title.click();
    await title.press('End');
    await title.pressSequentially(' with typing');
    await expect(title).toHaveFieldValue('Home with typing');
    await title.press('ControlOrMeta+z');
    await expect(title).toHaveFieldValue('Home');
    await title.press('ControlOrMeta+Shift+z');
    await expect(title).toHaveFieldValue('Home with typing');
    await page.getByRole('button', { name: 'Undo document edit', exact: true }).click();
    await expect(title).toHaveFieldValue('Home');
    await page.keyboard.press('ControlOrMeta+s');
    saved = await (await page.request.get('/api/admin/sites/' + site.id)).json();
    expect(saved.publishedRevision).toBeNull();
    await home.focus();
    await page.keyboard.press('Shift+F10');
    const menu = page.getByRole('menu', { name: 'Page actions' });
    await expect(menu).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(menu).toHaveCount(0);
    await expect(home).toBeFocused();
  } finally {
    releaseSave();
    await remove(page, site);
  }
});
test('native page paste takes precedence over a previous builder copy and text copy clears fallback', async ({
  page,
}) => {
  const site = await make(page);
  try {
    await page.goto(`/studio/sites?site=${site.id}&tool=pages`);
    const outline = page.getByRole('navigation', { name: 'Website pages', exact: true });
    await outline.getByRole('button', { name: 'Home', exact: true }).click();
    await page.keyboard.press('ControlOrMeta+c');
    await deliverPasteEvent(
      outline,
      JSON.stringify({ format: 'in-between-page', siteId: site.id, page: site.pages[1] }),
    );
    await expect(outline.getByRole('button', { name: 'Appendix copy', exact: true })).toBeVisible();
    await expect(outline.locator('[data-page-index]')).toHaveCount(3);
    await page.getByRole('button', { name: 'Undo document edit', exact: true }).click();
    await expect(outline.locator('[data-page-index]')).toHaveCount(2);
    const title = page.getByRole('textbox', { name: 'Page name', exact: true });
    await title.click();
    await title.press('ControlOrMeta+a');
    await title.press('ControlOrMeta+c');
    await outline.getByRole('button', { name: 'Home', exact: true }).click();
    await deliverPasteEvent(outline, 'Ordinary clipboard text');
    await expect(outline.locator('[data-page-index]')).toHaveCount(2);
    // Flush any fallback through Undo; a copied text field must never resurrect a page packet.
    await outline.evaluate((node) =>
      node.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true })),
    );
    await expect(outline.locator('[data-page-index]')).toHaveCount(2);
  } finally {
    await remove(page, site);
  }
});
test('canvas shortcuts preserve native inspector undo and save visible inline writing', async ({
  page,
}) => {
  test.setTimeout(90000);
  const site = await make(page);
  try {
    await page.goto(`/studio/sites?site=${site.id}&tool=content`);
    await page.getByRole('button', { name: 'Edit text & pictures', exact: true }).click();
    await page.getByRole('button', { name: 'Keyboard shortcuts', exact: true }).click();
    const shortcuts = page.getByRole('dialog', { name: 'Keyboard shortcuts', exact: true });
    await shortcuts.getByRole('button', { name: 'Close shortcuts' }).press('ControlOrMeta+s');
    await expect(shortcuts).toBeVisible();
    await shortcuts.getByRole('button', { name: 'Close shortcuts' }).press('Escape');
    await expect(shortcuts).toHaveCount(0);
    await expect(page.locator('.design-more-actions')).toHaveJSProperty('open', false);
    await expect(
      page.getByRole('button', { name: 'Keyboard shortcuts', exact: true }),
    ).toBeFocused();
    const frame = page.frameLocator('iframe');
    const heading = frame.getByRole('heading', { name: 'Initial heading', exact: true });
    await heading.click({ button: 'right', force: true });
    await page.getByRole('menuitem', { name: 'Configure component', exact: true }).click();
    const inspector = page.getByRole('complementary', { name: 'Design inspector' });
    const title = inspector.getByRole('textbox', { name: 'Title', exact: true });
    await title.click();
    await title.press('End');
    await title.pressSequentially(' edited');
    await expect(title).toHaveFieldValue('Initial heading edited');
    await expect(page.getByRole('button', { name: '↶ Undo', exact: true })).toBeEnabled();
    await page.getByRole('button', { name: 'Keyboard shortcuts', exact: true }).click();
    await shortcuts.getByRole('button', { name: 'Close shortcuts' }).press('ControlOrMeta+z');
    await shortcuts.getByRole('button', { name: 'Close shortcuts' }).press('Escape');
    await expect(title).toHaveFieldValue('Initial heading edited');
    await title.evaluate((input) => {
      const handled = new KeyboardEvent('keydown', {
        key: 'z',
        code: 'KeyZ',
        ctrlKey: true,
        bubbles: true,
        cancelable: true,
      });
      handled.preventDefault();
      input.dispatchEvent(handled);
      input.dispatchEvent(
        new KeyboardEvent('keydown', {
          key: 'z',
          code: 'KeyZ',
          ctrlKey: true,
          isComposing: true,
          bubbles: true,
          cancelable: true,
        }),
      );
    });
    await expect(
      frame.getByRole('heading', { name: 'Initial heading edited', exact: true }),
    ).toBeVisible();
    await title.press('ControlOrMeta+z');
    // Native browsers choose their own typing groups (a character or the whole edit).
    await expect(title).not.toHaveFieldValue('Initial heading edited');
    expect(await fieldValue(title)).toMatch(/^Initial heading/);
    await title.press('ControlOrMeta+Shift+z');
    await expect(title).toHaveFieldValue('Initial heading edited');
    await page.getByRole('button', { name: 'Return to canvas', exact: true }).click();
    // Editors such as CodeMirror own unmanaged DOM inside the canvas frame.
    await frame.locator('.canvas-page').evaluate((root) => {
      const field = document.createElement('textarea');
      field.id = 'keyboard-owned-note';
      field.setAttribute('aria-label', 'Embedded note editor');
      root.appendChild(field);
    });
    const embedded = frame.getByRole('textbox', { name: 'Embedded note editor', exact: true });
    await embedded.focus();
    await embedded.pressSequentially('note');
    await embedded.press('ControlOrMeta+z');
    await expect(embedded).toHaveFieldValue('');
    await expect(
      frame.getByRole('heading', { name: 'Initial heading edited', exact: true }),
    ).toBeVisible();
    await embedded.evaluate((field) => field.remove());
    await frame
      .getByRole('heading', { name: 'Initial heading edited', exact: true })
      .getByRole('button', { name: 'Edit heading directly', exact: true })
      .click();
    const writing = frame.getByRole('textbox', { name: 'Edit heading directly', exact: true });
    await writing.fill('Saved inline writing');
    await writing.press('Escape');
    await expect(
      frame.getByRole('heading', { name: 'Saved inline writing', exact: true }),
    ).toBeVisible();
    await frame
      .getByRole('heading', { name: 'Saved inline writing', exact: true })
      .getByRole('button', { name: 'Edit heading directly', exact: true })
      .click();
    await writing.press('ControlOrMeta+s');
    await expect(page.locator('.canvas-save-state')).toHaveText('All changes saved');
    await expect(page.locator('.design-workbench')).toBeVisible();
    const saved = await (await page.request.get('/api/admin/sites/' + site.id)).json();
    expect(walkBlocks(saved.draft.pages[0].blocks).find((b) => b.kind === 'heading')?.title).toBe(
      'Saved inline writing',
    );
    expect(saved.publishedRevision).toBeNull();
  } finally {
    await remove(page, site);
  }
});

test('canvas undo queues rapid structural edits and redo without running library shortcuts twice', async ({
  page,
}) => {
  test.setTimeout(90000);
  const site = await make(page);
  try {
    await page.goto(`/studio/sites?site=${site.id}&tool=design&editor=advanced`);
    const frame = page.frameLocator('iframe');
    const heading = frame.getByRole('heading', { name: 'Initial heading', exact: true });
    // Advanced mode may remember structure-only display; explicitly show content for this test.
    await page.locator('.canvas-view-menu > summary').click();
    await page
      .getByRole('group', { name: 'Page display' })
      .getByRole('button', { name: 'Page content', exact: true })
      .click();
    await page.locator('.canvas-view-menu > summary').click();
    await frame
      .locator('[data-puck-component]')
      .first()
      .click({ position: { x: 5, y: 5 } });
    await page.keyboard.press('ControlOrMeta+d');
    await page.keyboard.press('ControlOrMeta+z');
    await expect(heading).toHaveCount(1);
    await expect(page.getByRole('button', { name: '↷ Redo', exact: true })).toBeEnabled();
    await page.keyboard.press('ControlOrMeta+Shift+z');
    await expect(heading).toHaveCount(2);
    await frame
      .locator('[data-puck-component]')
      .last()
      .click({ position: { x: 5, y: 5 } });
    await page.keyboard.press('ControlOrMeta+c');
    const replacement = { ...newBlock('hero'), title: 'Current external clipboard' };
    // Puck sometimes focuses the iframe body rather than a React node after selection.
    // Native paste must still cancel the fallback from the older copied heading.
    await deliverPasteEvent(
      frame.locator('body'),
      JSON.stringify({ format: 'in-between-component', siteId: site.id, block: replacement }),
    );
    await expect(
      frame.getByRole('heading', { name: 'Current external clipboard', exact: true }),
    ).toBeVisible();
    await expect(heading).toHaveCount(2);
    await page.keyboard.press('ControlOrMeta+z');
    await expect(
      frame.getByRole('heading', { name: 'Current external clipboard', exact: true }),
    ).toHaveCount(0);
    await frame
      .locator('[data-puck-component]')
      .last()
      .click({ position: { x: 5, y: 5 } });
    await frame.locator('body').evaluate((body) =>
      body.dispatchEvent(
        new KeyboardEvent('keydown', {
          key: 'Delete',
          code: 'Delete',
          repeat: true,
          bubbles: true,
          cancelable: true,
        }),
      ),
    );
    await expect(heading).toHaveCount(2);
    // Saving confirms that autorepeat did not mutate pending canvas data.
    await page.keyboard.press('ControlOrMeta+s');
    await expect(page.locator('.canvas-save-state')).toHaveText('All changes saved');
    await expect(page.locator('.design-workbench')).toBeVisible();
    const afterRepeat = await (await page.request.get('/api/admin/sites/' + site.id)).json();
    expect(afterRepeat.draft.pages[0].blocks).toHaveLength(2);
    await page.goto(`/studio/sites?site=${site.id}&tool=design&editor=advanced`);
    await page.locator('.canvas-view-menu > summary').click();
    await page
      .getByRole('group', { name: 'Page display' })
      .getByRole('button', { name: 'Page content', exact: true })
      .click();
    await page.locator('.canvas-view-menu > summary').click();
    await frame
      .locator('[data-puck-component]')
      .last()
      .click({ position: { x: 5, y: 5 } });
    await page.keyboard.press('Delete');
    await expect(heading).toHaveCount(1);
    await page.keyboard.press('ControlOrMeta+z');
    await expect(heading).toHaveCount(2);
    await page.keyboard.press('ControlOrMeta+s');
    await expect(page.locator('.canvas-save-state')).toHaveText('All changes saved');
    await expect(page.locator('.design-workbench')).toBeVisible();
    const saved = await (await page.request.get('/api/admin/sites/' + site.id)).json();
    expect(saved.draft.pages[0].blocks).toHaveLength(2);
    expect(saved.publishedRevision).toBeNull();
  } finally {
    await remove(page, site);
  }
});

test('section settings undo locally and Save in a modal cannot publish or save an enclosing website', async ({
  page,
}) => {
  const site = await make(page);
  try {
    await page.goto(`/studio/sites?site=${site.id}&tool=data`);
    await page.getByRole('button', { name: 'Create data source', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Create section', exact: true });
    const name = dialog.getByRole('textbox', { name: 'Name', exact: true });
    const original = await fieldValue(name);
    await name.fill('Undo this setting');
    await dialog.getByRole('button', { name: 'Undo settings edit', exact: true }).click();
    await expect(name).toHaveFieldValue(original);
    await page.keyboard.press('ControlOrMeta+Shift+Z');
    await expect(name).toHaveFieldValue('Undo this setting');
    await name.press('ControlOrMeta+k');
    await expect(page.getByRole('dialog')).toHaveCount(1);
    await name.press('ControlOrMeta+s');
    await expect(dialog).toHaveCount(0);
    const saved = await (await page.request.get('/api/admin/sites/' + site.id)).json();
    expect(saved.revision).toBe(1);
    expect(saved.publishedRevision).toBeNull();
    const data = await (await page.request.get(`/api/admin/sites/${site.id}/resources`)).json();
    expect(
      data.resources.some((resource: { name: string }) => resource.name === 'Undo this setting'),
    ).toBe(true);
  } finally {
    await remove(page, site);
  }
});
