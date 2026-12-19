import { sharePublic } from './support/editor';
import {
  closePageEditor,
  openPageCanvas,
  saveContentAndReview,
  saveLayoutAndContinue,
} from './support/editor';
import { test, expect, type Page } from '@playwright/test';
import { ownerKey } from './support/config';
import { blankSite, newBlock } from '../lib/site-builder';
import { duplicatePage } from '../lib/page-formats';
const origin = 'http://127.0.0.1:3000';
async function login(page: Page) {
  expect(
    (
      await page.request.post('/api/auth/login', { headers: { origin }, data: { key: ownerKey } })
    ).ok(),
  ).toBe(true);
}
async function cleanup(page: Page, ids: string[]) {
  test.info().setTimeout(test.info().timeout + 10000);
  for (const id of ids) {
    const r = await page.request.get(`/api/admin/sites/${id}`);
    if (!r.ok()) continue;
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
async function openLayout(page: Page, id: string, path = '/', properties = true) {
  await page.goto(`/studio/sites?site=${id}&page=${encodeURIComponent(path)}&tool=design`);
  await openPageCanvas(page);
  if (properties) await page.getByRole('button', { name: 'Page properties', exact: true }).click();
}
async function reviewAndSaveContent(page: Page) {
  await saveContentAndReview(page);
  await expect(page.getByRole('heading', { name: 'Pages & hierarchy', exact: true })).toBeVisible();
}

test('layout and content retain their own tools, content edits undo and published editing opens Content', async ({
  page,
  browser,
}) => {
  test.setTimeout(90000);
  await login(page);
  const id = 'doc-ui-' + crypto.randomUUID().slice(0, 8),
    site = blankSite(id, 'Document stages');
  site.pages[0].frame.navigation = [{ label: 'This document', path: '/appendix' }];
  site.pages.push({
    ...structuredClone(site.pages[0]),
    id: 'appendix',
    path: '/appendix',
    title: 'Appendix',
    blocks: [],
  });
  site.pages[0].blocks = [
    { ...newBlock('hero'), title: 'Original heading', text: 'Original writing' },
    { ...newBlock('text-editor'), settings: { editorText: 'Starting note' } },
  ];
  expect(
    (await page.request.post('/api/admin/sites', { headers: { origin }, data: site })).ok(),
  ).toBe(true);
  const visitorContext = await browser.newContext({ baseURL: origin });
  try {
    await openLayout(page, id, '/', false);
    const frame = page.frameLocator('iframe');
    await expect(frame.locator('[data-structure-component=hero]')).toBeVisible();
    await expect(page.locator('.design-inspector')).toBeVisible();
    await expect(page.locator('.design-inspector')).toHaveAttribute('data-focused', 'false');
    await frame.locator('[data-structure-component=hero]').click({ button: 'right', force: true });
    await expect(page.getByRole('textbox', { name: 'Title', exact: true })).toBeVisible();
    await saveLayoutAndContinue(page);
    await expect(page.locator('.editor-mode-content')).toBeVisible();
    await expect(page.getByRole('complementary', { name: 'Component dock' })).toBeVisible();
    await frame
      .getByRole('heading', { name: 'Original heading', exact: true })
      .click({ button: 'right', force: true });
    await page.getByRole('menuitem', { name: 'Configure component', exact: true }).click();
    const inspector = page.getByRole('complementary', { name: 'Design inspector' });
    await inspector.getByRole('textbox', { name: 'Title', exact: true }).click();
    await inspector
      .getByRole('textbox', { name: 'Title', exact: true })
      .fill('Edited in the content stage');
    await inspector.getByRole('textbox', { name: 'Text / Markdown', exact: true }).click();
    await inspector
      .getByRole('textbox', { name: 'Text / Markdown', exact: true })
      .fill('Independent text, without moving anything.');
    await page.getByRole('button', { name: 'Return to canvas', exact: true }).click();
    await page.keyboard.press('Delete');
    await expect(
      frame.getByRole('heading', { name: 'Edited in the content stage', exact: true }),
    ).toHaveCount(0);
    await page.getByRole('button', { name: '↶ Undo', exact: true }).click();
    await expect(
      frame.getByRole('heading', { name: 'Edited in the content stage', exact: true }),
    ).toBeVisible();
    await frame
      .locator(`.canvas-module[data-canvas-component="${site.pages[0].blocks[1].id}"]`)
      .click({ button: 'right', force: true });
    await page.getByRole('menuitem', { name: 'Configure component', exact: true }).click();
    await inspector.getByRole('textbox', { name: 'Starting text', exact: true }).click();
    await inspector
      .getByRole('textbox', { name: 'Starting text', exact: true })
      .fill('Saved code note');
    // Functional behavior remains available beside the content-level structural operations above.
    await expect(inspector.getByRole('checkbox', { name: 'Read only', exact: true })).toBeVisible();
    await reviewAndSaveContent(page);
    const saved = await (await page.request.get(`/api/admin/sites/${id}`)).json();
    const body = saved.draft.pages[0].blocks.filter(
      (block: { settings?: { siteHeader?: boolean } }) => !block.settings?.siteHeader,
    );
    expect(body).toHaveLength(2);
    expect(body[0].text).toBe('Independent text, without moving anything.');
    expect(body[1].settings.editorText).toBe('Saved code note');
    expect(saved.publishedRevision).toBeNull();
    await sharePublic(page);
    await expect(page.locator('.builder-save-state')).toContainText('All changes saved');
    const visitor = await visitorContext.newPage();
    await visitor.goto('/sites/' + id);
    await expect(visitor.getByRole('navigation', { name: 'Document editing tools' })).toHaveCount(
      0,
    );
    await page.goto('/sites/' + id);
    await expect(
      page
        .getByRole('navigation', { name: 'Website pages', exact: true })
        .getByRole('link', { name: 'This document', exact: true }),
    ).toBeVisible();
    await page
      .getByRole('navigation', { name: 'Document editing tools' })
      .getByRole('link', { name: 'Edit content', exact: true })
      .click();
    await expect(page.locator('.editor-mode-content')).toBeVisible();
    await expect(page.getByRole('complementary', { name: 'Component dock' })).toBeVisible();
    await page.setViewportSize({ width: 390, height: 844 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(
      true,
    );
    await page.screenshot({ path: test.info().outputPath('content-editor-mobile.png') });
  } finally {
    await visitorContext.close();
    await cleanup(page, [id]);
  }
});

test('shared-format review preserves copy, remembers component exceptions, and can sever a page completely', async ({
  page,
}) => {
  test.setTimeout(100000);
  await login(page);
  const id = 'format-ui-' + crypto.randomUUID().slice(0, 8),
    site = blankSite(id, 'Shared formats');
  site.pages[0].blocks = [
    {
      ...newBlock('layout'),
      settings: { columns: 2 },
      children: [{ ...newBlock('markdown'), title: 'Local copy', text: 'First article text' }],
    },
  ];
  const a = duplicatePage(site, site.pages[0]);
  a.title = 'Second article';
  a.blocks[0].children[0].text = 'Second article text';
  site.pages.push(a);
  const b = duplicatePage(site, site.pages[0]);
  b.title = 'Third article';
  site.pages.push(b);
  expect(
    (await page.request.post('/api/admin/sites', { headers: { origin }, data: site })).ok(),
  ).toBe(true);
  try {
    await openLayout(page, id);
    await page
      .getByRole('combobox', { name: 'Content arrangement', exact: true })
      .selectOption('magazine');
    await page.keyboard.press('ControlOrMeta+s');
    const dialog = page.getByRole('dialog', { name: 'Review shared layout changes' });
    await expect(dialog).toBeVisible();
    const second = dialog
      .locator('section')
      .filter({ has: page.getByRole('heading', { name: 'Second article', exact: true }) });
    await second.getByRole('checkbox', { name: /Update the matching components/ }).uncheck();
    await dialog
      .getByRole('button', { name: 'Apply reviewed layout changes', exact: true })
      .click();
    await expect(page.locator('.canvas-save-state')).toHaveText('All changes saved');
    await page.getByRole('button', { name: 'Content', exact: true }).click();
    await expect(page.locator('.editor-mode-content')).toBeVisible();
    await closePageEditor(page);
    let saved = await (await page.request.get(`/api/admin/sites/${id}`)).json();
    expect(saved.draft.pages[1].formatLink.fragments).toContain('@frame');
    expect(saved.draft.pages[1].blocks[0].children[0].text).toBe('Second article text');
    expect(saved.draft.pages[2].frame.composition).toBe('magazine');
    await openLayout(page, id);
    await page
      .getByRole('combobox', { name: 'Content arrangement', exact: true })
      .selectOption('dashboard');
    await page.keyboard.press('ControlOrMeta+s');
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('heading', { name: 'Second article', exact: true })).toHaveCount(
      0,
    );
    await dialog
      .getByRole('button', { name: 'Apply reviewed layout changes', exact: true })
      .click();
    await expect(page.locator('.canvas-save-state')).toHaveText('All changes saved');
    await page.getByRole('button', { name: 'Content', exact: true }).click();
    await expect(page.locator('.editor-mode-content')).toBeVisible();
    await closePageEditor(page);
    await openLayout(page, id);
    const frame = page.frameLocator('iframe');
    await frame
      .locator('.canvas-module[data-canvas-component="' + site.pages[0].blocks[0].id + '"]')
      .click({ button: 'right', position: { x: 4, y: 4 }, force: true });
    await page.getByRole('menuitem', { name: 'Configure component', exact: true }).click();
    await page.getByRole('combobox', { name: 'Columns', exact: true }).selectOption('3');
    await page.keyboard.press('ControlOrMeta+s');
    await expect(
      dialog.getByRole('heading', { name: 'Second article', exact: true }),
    ).toBeVisible();
    await dialog
      .locator('section')
      .filter({ has: page.getByRole('heading', { name: 'Second article', exact: true }) })
      .getByRole('checkbox', { name: /Don’t ask again/ })
      .check();
    await dialog
      .getByRole('button', { name: 'Apply reviewed layout changes', exact: true })
      .click();
    await expect(page.locator('.canvas-save-state')).toHaveText('All changes saved');
    await page.getByRole('button', { name: 'Content', exact: true }).click();
    await expect(page.locator('.editor-mode-content')).toBeVisible();
    saved = await (await page.request.get(`/api/admin/sites/${id}`)).json();
    expect(saved.draft.pages[1].formatLink).toBeUndefined();
    expect(saved.draft.pages[2].blocks[0].settings.columns).toBe(3);
    expect(saved.publishedRevision).toBeNull();
  } finally {
    await cleanup(page, [id]);
  }
});

test('the optional full editor copies nested components with content and fresh internal action identities', async ({
  page,
}) => {
  test.setTimeout(90000);
  page.setDefaultTimeout(10000);
  await login(page);
  const id = 'component-ui-' + crypto.randomUUID().slice(0, 8),
    site = blankSite(id, 'Component clipboard');
  site.theme.navigationStyle = 'none';
  const text = {
    ...newBlock('markdown'),
    title: 'Keep this writing',
    text: 'The component keeps its content.',
  };
  site.pages[0].blocks = [
    {
      ...newBlock('layout'),
      settings: { columns: 2 },
      children: [
        text,
        {
          ...newBlock('button'),
          title: 'Jump to writing',
          settings: { action: 'scroll', targetId: text.id },
        },
      ],
    },
  ];
  expect(
    (await page.request.post('/api/admin/sites', { headers: { origin }, data: site })).ok(),
  ).toBe(true);
  try {
    await page.goto(`/studio/sites?site=${id}&tool=design&editor=advanced`);
    await expect(page.locator('.editor-mode-advanced')).toBeVisible();
    const frame = page.frameLocator('iframe');
    const writing = frame
      .getByRole('heading', { name: 'Keep this writing', exact: true })
      .getByRole('button', { name: 'Edit heading directly', exact: true });
    await writing.click();
    const selected = frame.locator('[data-puck-overlay][class*="isSelected"]');
    await expect(selected.locator('[data-canvas-component]').first()).toHaveAttribute(
      'data-canvas-component',
      site.pages[0].blocks[0].id,
    );
    await expect(
      frame.getByRole('textbox', { name: 'Edit heading directly', exact: true }),
    ).toHaveCount(0);
    await writing.dblclick();
    await expect(
      frame.getByRole('textbox', { name: 'Edit heading directly', exact: true }),
    ).toBeFocused();
    await frame
      .getByRole('textbox', { name: 'Edit heading directly', exact: true })
      .press('ControlOrMeta+Enter');
    await frame
      .getByRole('heading', { name: 'Keep this writing', exact: true })
      .click({ button: 'right' });
    // Entering the text split the prebuilt writing into an editable group.
    // Select that group and then its containing two-column layout.
    await page.getByRole('menuitem', { name: 'Select containing section', exact: true }).click();
    await page.getByRole('button', { name: 'Actions ⋯', exact: true }).click();
    await page.getByRole('menuitem', { name: 'Select containing section', exact: true }).click();
    await expect(selected.locator('[data-canvas-component]').first()).toHaveAttribute(
      'data-canvas-component',
      site.pages[0].blocks[0].id,
    );
    await page.keyboard.press('ControlOrMeta+c');
    await page.keyboard.press('ControlOrMeta+v');
    await expect(
      frame.getByRole('heading', { name: 'Keep this writing', exact: true }),
    ).toHaveCount(2);
    await expect(page.getByRole('button', { name: '↶ Undo', exact: true })).toBeEnabled();
    await page.keyboard.press('Backspace');
    await expect(
      frame.getByRole('heading', { name: 'Keep this writing', exact: true }),
    ).toHaveCount(1);
    await page.getByRole('button', { name: '↶ Undo', exact: true }).click();
    await expect(
      frame.getByRole('heading', { name: 'Keep this writing', exact: true }),
    ).toHaveCount(2);
    await reviewAndSaveContent(page);
    const saved = await (await page.request.get(`/api/admin/sites/${id}`)).json();
    const blocks = saved.draft.pages[0].blocks;
    expect(blocks).toHaveLength(1);
    expect(blocks[0].children).toHaveLength(3);
    const pasted = blocks[0].children[2];
    expect(pasted.kind).toBe('layout');
    expect(pasted.children[0].text).toBe(text.text);
    expect(pasted.children[0].id).not.toBe(text.id);
    expect(pasted.children[1].settings.targetId).toBe(pasted.children[0].id);
  } finally {
    await cleanup(page, [id]);
  }
});
