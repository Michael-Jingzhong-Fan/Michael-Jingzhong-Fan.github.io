import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { ownerKey } from './support/config';
import { blankSite, newBlock } from '../lib/site-builder';
const origin = 'http://127.0.0.1:3000';
const headers = { origin };
async function make(page: Page, name = 'Library notebook') {
  await page.request.post('/api/auth/login', { headers, data: { key: ownerKey } });
  const suffix = crypto.randomUUID().slice(0, 8);
  const site = blankSite('library-' + suffix, name + ' ' + suffix);
  site.pages[0].blocks = [
    { ...newBlock('heading'), title: 'Editable note' },
    ...Array.from({ length: 8 }, (_, i) => ({
      ...newBlock('markdown'),
      title: 'Section ' + i,
      text: 'Longer note.\n\n'.repeat(12),
    })),
  ];
  site.pages.push({
    ...structuredClone(site.pages[0]),
    id: 'appendix',
    path: '/appendix',
    title: 'Appendix',
    blocks: [{ ...newBlock('heading'), title: 'Another note' }],
  });
  expect((await page.request.post('/api/admin/sites', { headers, data: site })).ok()).toBe(true);
  return site;
}
async function remove(page: Page, id: string) {
  const r = await page.request.get('/api/admin/sites/' + id);
  if (r.ok())
    await page.request.delete(`/api/admin/sites/${id}?revision=${(await r.json()).revision}`, {
      headers,
    });
}
async function file(page: Page, name: string, command: string) {
  await page.getByRole('button', { name: 'Actions for ' + name, exact: true }).click();
  await page
    .getByRole('menu', { name: 'Actions for ' + name, exact: true })
    .getByRole('menuitem', { name: command, exact: true })
    .click();
}
test('library metadata is personal, stable across sessions, validates requests and never publishes or changes revisions', async ({
  page,
  browser,
}) => {
  const site = await make(page),
    id = site.id;
  const context = await browser.newContext({ baseURL: origin });
  let account = '';
  try {
    const baseline = await (await page.request.get('/api/admin/sites/' + id)).json();
    expect(
      (
        await page.request.post(`/api/workspace/library/${id}/preferences`, {
          headers,
          data: { starred: true, folder: '  Travel  ' },
        })
      ).ok(),
    ).toBe(true);
    expect(
      (
        await page.request.post(`/api/workspace/library/${id}/preferences`, {
          headers,
          data: { archived: true },
        })
      ).ok(),
    ).toBe(true);
    expect(
      (
        await page.request.post(`/api/workspace/library/${id}/visit`, {
          headers,
          data: { pageId: 'appendix', mode: 'layout' },
        })
      ).ok(),
    ).toBe(true);
    await page.request.post('/api/auth/logout', { headers });
    await page.request.post('/api/auth/login', { headers, data: { key: ownerKey } });
    const read = async () =>
      (await (await page.request.get('/api/workspace/library')).json()).documents.find(
        (d: { id: string }) => d.id === id,
      );
    expect(await read()).toMatchObject({
      starred: true,
      folder: 'Travel',
      archived: true,
      resume: { pageId: 'appendix', pagePath: '/appendix', mode: 'layout' },
    });
    const saved = await (await page.request.get('/api/admin/sites/' + id)).json();
    expect(saved.revision).toBe(baseline.revision);
    expect(saved.publishedRevision).toBeNull();
    expect(saved.draft).toEqual(baseline.draft);
    for (const [path, data] of [
      ['preferences', { folder: 'a'.repeat(101) }],
      ['preferences', { folder: 'a\nb' }],
      ['preferences', { unexpected: true }],
      ['visit', { pageId: 'appendix', mode: 'invalid' }],
    ] as const)
      expect(
        (
          await page.request.post(`/api/workspace/library/${id}/${path}`, { headers, data })
        ).status(),
      ).toBe(path === 'preferences' && 'unexpected' in data ? 422 : 400);
    expect(
      (
        await page.request.post(`/api/workspace/library/${id}/visit`, {
          headers,
          data: { pageId: 'missing', mode: 'content' },
        })
      ).status(),
    ).toBe(404);
    expect(
      (
        await page.request.post(`/api/workspace/library/${id}/preferences`, {
          headers: { origin: 'https://evil.invalid' },
          data: { starred: false },
        })
      ).status(),
    ).toBe(403);
    const invite = await (
      await page.request.post('/api/admin/team/invites', { headers, data: { role: 'viewer' } })
    ).json();
    const token = new URL(invite.url).searchParams.get('invite');
    const joined = await context.request.post('/api/accounts/join', {
      headers,
      data: {
        username: 'lib-' + crypto.randomUUID().slice(0, 8),
        displayName: 'Library reader',
        password: 'test-library-reader-password',
        invite: token,
      },
    });
    expect(joined.ok(), await joined.text()).toBe(true);
    account = (await (await context.request.get('/api/accounts/me')).json()).id;
    const other = (
      await (await context.request.get('/api/workspace/library')).json()
    ).documents.find((d: { id: string }) => d.id === id);
    expect(other).toMatchObject({ starred: false, archived: false, folder: '', openedAt: null });
    expect(
      (
        await context.request.post(`/api/workspace/library/${id}/preferences`, {
          headers,
          data: { starred: true },
        })
      ).ok(),
    ).toBe(true);
    expect((await read()).archived).toBe(true);
    // Resume tracks identity through a URL rename and falls back safely after removal.
    saved.draft.pages[1].path = '/renamed';
    // Reordering must not make the fallback identity disagree with the homepage URL.
    saved.draft.pages.push({
      ...structuredClone(saved.draft.pages[0]),
      id: 'other',
      path: '/other',
      title: 'Other',
    });
    saved.draft.pages = [saved.draft.pages[2], saved.draft.pages[0], saved.draft.pages[1]];
    expect(
      (
        await page.request.put('/api/admin/sites/' + id, {
          headers,
          data: { revision: saved.revision, definition: saved.draft },
        })
      ).ok(),
    ).toBe(true);
    expect((await read()).resume.pagePath).toBe('/renamed');
    const next = await (await page.request.get('/api/admin/sites/' + id)).json();
    next.draft.pages.pop();
    await page.request.put('/api/admin/sites/' + id, {
      headers,
      data: { revision: next.revision, definition: next.draft },
    });
    expect((await read()).resume).toMatchObject({ pageId: site.pages[0].id, pagePath: '/' });
  } finally {
    if (account)
      await page.request.post('/api/admin/team/' + account, {
        headers,
        data: { role: 'viewer', active: false },
      });
    await context.close();
    await remove(page, id);
  }
});
test('documents are immediately reachable; search, star, folders, archive and contextual menus work on desktop and mobile', async ({
  page,
}, info) => {
  const site = await make(page);
  try {
    const fetched: string[] = [];
    page.on('request', (r) => {
      if (r.method() === 'GET') fetched.push(new URL(r.url()).pathname);
    });
    await page.goto('/studio');
    await expect(page.getByRole('link', { name: site.name, exact: true })).toBeInViewport();
    expect(fetched).not.toContain('/api/admin/sites');
    await page.keyboard.press('/');
    await expect(page.getByRole('searchbox', { name: 'Search documents' })).toBeFocused();
    await page.getByRole('searchbox').fill(site.name);
    await page.getByRole('button', { name: 'Star ' + site.name, exact: true }).click();
    await page.getByRole('button', { name: 'Starred', exact: true }).click();
    await expect(page.getByRole('link', { name: site.name, exact: true })).toBeVisible();
    await file(page, site.name, 'Move to folder…');
    const dialog = page.getByRole('dialog', { name: 'Move to folder' });
    await dialog.getByRole('combobox', { name: 'Folder', exact: true }).fill('Field notes');
    await dialog.getByRole('button', { name: 'Move document', exact: true }).click();
    await page.getByRole('button', { name: 'Field notes', exact: true }).click();
    await page.reload();
    await page.getByRole('button', { name: 'Field notes', exact: true }).click();
    await expect(page.getByRole('link', { name: site.name, exact: true })).toBeVisible();
    await file(page, site.name, 'Archive');
    await expect(page.getByRole('link', { name: site.name, exact: true })).toHaveCount(0);
    await page.getByRole('button', { name: 'Undo', exact: true }).click();
    await expect(page.getByRole('link', { name: site.name, exact: true })).toBeVisible();
    await page.screenshot({ path: info.outputPath('documents-desktop.png') });
    const violations = (await new AxeBuilder({ page }).include('.document-library').analyze())
      .violations;
    expect(violations).toEqual([]);
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.getByRole('link', { name: site.name, exact: true })).toBeInViewport();
    await expect(
      page.getByRole('article', { name: site.name, exact: true }).locator('.library-inline-status'),
    ).toBeInViewport();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(
      true,
    );
    await page.getByRole('button', { name: 'Actions for ' + site.name }).click();
    const menu = page.getByRole('menu', { name: 'Actions for ' + site.name });
    await expect(menu).toBeInViewport();
    await page.keyboard.press('End');
    await expect(menu.getByRole('menuitem', { name: 'Archive', exact: true })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(menu).not.toBeVisible();
    await expect(page.getByRole('button', { name: 'Actions for ' + site.name })).toBeFocused();
    await page.screenshot({ path: info.outputPath('documents-mobile.png') });
    await page.getByRole('link', { name: site.name, exact: true }).click();
    await expect(page.locator('.editor-mode-content')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Back to document library' })).toBeInViewport();
  } finally {
    await remove(page, site.id);
  }
});
test('save keeps focus, scroll and undo; typing during an in-flight save remains unsaved until the next save', async ({
  page,
}, info) => {
  test.setTimeout(90000);
  const site = await make(page);
  let release = () => {};
  try {
    await page.goto(`/studio/sites?site=${site.id}&tool=content&editor=content`);
    const frame = page.frameLocator('iframe');
    await frame.getByRole('button', { name: 'Edit heading directly' }).first().click();
    const input = frame.getByRole('textbox', { name: 'Edit heading directly' });
    await input.press('ControlOrMeta+End');
    await input.pressSequentially(' one');
    let started = false;
    await page.route(`**/api/admin/sites/${site.id}`, async (route) => {
      if (route.request().method() === 'PUT') {
        started = true;
        await new Promise<void>((resolve) => {
          release = resolve;
        });
      }
      await route.continue();
    });
    await input.press('ControlOrMeta+s');
    await expect.poll(() => started).toBe(true);
    await expect(input).toBeFocused();
    await input.pressSequentially(' two');
    await expect(input).toHaveValue('Editable note one two');
    await input.press('Backspace');
    await expect(input).toHaveValue('Editable note one tw');
    await input.pressSequentially('o');
    await input.press('ControlOrMeta+z');
    await expect(input).not.toHaveValue('Editable note one two');
    await input.press('ControlOrMeta+Shift+z');
    await expect(input).toHaveValue('Editable note one two');
    release();
    await expect(page.getByRole('button', { name: 'Save draft', exact: true })).toBeEnabled();
    await expect(input).toBeFocused();
    await expect(input).toHaveValue('Editable note one two');
    await expect(page.locator('.canvas-save-state')).toHaveText('Unsaved changes');
    let saved = await (await page.request.get('/api/admin/sites/' + site.id)).json();
    expect(saved.draft.pages[0].blocks[0].title).toBe('Editable note one');
    await page.unroute(`**/api/admin/sites/${site.id}`);
    await input.press('ControlOrMeta+s');
    await expect(page.locator('.canvas-save-state')).toHaveText('Saved private draft');
    await expect(input).toBeFocused();
    saved = await (await page.request.get('/api/admin/sites/' + site.id)).json();
    expect(saved.draft.pages[0].blocks[0].title).toBe('Editable note one two');
    expect(saved.publishedRevision).toBeNull();
    await input.press('ControlOrMeta+z');
    await expect(input).not.toHaveValue('Editable note one two');
    await input.press('ControlOrMeta+Shift+z');
    await expect(input).toHaveValue('Editable note one two');
    await input.press('ControlOrMeta+Enter');
    await frame
      .locator('[data-canvas-component]')
      .last()
      .evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
    const scroll = await page
      .locator('iframe')
      .evaluate((el) => (el as HTMLIFrameElement).contentWindow!.scrollY);
    await page.getByRole('button', { name: 'Save draft', exact: true }).isEnabled();
    await page.keyboard.press('ControlOrMeta+s');
    expect(
      await page
        .locator('iframe')
        .evaluate((el) => (el as HTMLIFrameElement).contentWindow!.scrollY),
    ).toBe(scroll);
    await page.screenshot({ path: info.outputPath('editor-saving-context.png') });
    await page.getByRole('button', { name: '4 · Review & publish', exact: true }).click();
    await expect(
      page.getByRole('heading', { name: 'Review & publish', exact: true }),
    ).toBeInViewport();
  } finally {
    release();
    await remove(page, site.id);
  }
});
test('library resumes a nested page and mode; blank notes start in content and website templates start in layout', async ({
  page,
}) => {
  test.setTimeout(90000);
  const site = await make(page);
  const created: string[] = [];
  try {
    await page.goto(`/studio/sites?site=${site.id}&page=%2Fappendix&tool=design&editor=layout`);
    await expect(page.locator('.editor-mode-design')).toBeVisible();
    await expect
      .poll(async () => {
        const docs = (await (await page.request.get('/api/workspace/library')).json()).documents;
        return docs.find((d: { id: string }) => d.id === site.id).resume;
      })
      .toMatchObject({ pageId: 'appendix', mode: 'layout' });
    await page.getByRole('link', { name: 'Back to document library' }).click();
    await page.getByRole('button', { name: 'Recent', exact: true }).click();
    await page.getByRole('link', { name: site.name, exact: true }).click();
    await expect(page.locator('.editor-mode-design')).toBeVisible();
    await expect(page.getByRole('combobox', { name: 'Current page', exact: true })).toHaveValue(
      'appendix',
    );
    await page.getByRole('link', { name: 'Back to document library' }).click();
    await page.getByRole('button', { name: 'New document', exact: true }).click();
    await page.getByRole('menuitem', { name: 'Blank note', exact: true }).click();
    await expect(page.locator('.editor-mode-content')).toBeVisible();
    let id = new URL(page.url()).searchParams.get('site')!;
    created.push(id);
    const note = await (await page.request.get('/api/admin/sites/' + id)).json();
    expect(note.draft.pages[0].frame.navigationStyle).toBe('none');
    expect(note.publishedRevision).toBeNull();
    await page.getByRole('link', { name: 'Back to document library' }).click();
    await page.getByRole('button', { name: 'New document', exact: true }).click();
    await page.getByRole('menuitem', { name: 'Website or template…', exact: true }).click();
    const gallery = page.getByRole('dialog', { name: 'Choose a starting point' });
    await gallery.getByRole('button', { name: 'Blank website', exact: false }).click();
    await expect(page.locator('.editor-mode-design')).toBeVisible();
    id = new URL(page.url()).searchParams.get('site')!;
    created.push(id);
  } finally {
    for (const id of [site.id, ...created]) await remove(page, id);
  }
});
test('failed library loading offers retry; missing editor routes recover to documents', async ({
  page,
}) => {
  const site = await make(page);
  try {
    await page.route('**/api/workspace/library', (route) =>
      route.fulfill({ status: 503, json: { error: 'Temporarily unavailable' } }),
    );
    await page.goto('/studio');
    await expect(page.getByRole('heading', { name: 'Documents couldn’t be loaded' })).toBeVisible();
    await page.unroute('**/api/workspace/library');
    await page.getByRole('button', { name: 'Try again', exact: true }).click();
    await expect(page.getByRole('link', { name: site.name, exact: true })).toBeVisible();
    await page.goto('/studio/sites');
    await expect(page).toHaveURL(/\/studio$/);
    await page.goto('/studio/sites?site=invalid!');
    await expect(page).toHaveURL(/\/studio$/);
  } finally {
    await remove(page, site.id);
  }
});

test('filled templates create private independent documents and open Content directly from Documents or the example gallery', async ({
  page,
}) => {
  test.setTimeout(120000);
  await page.request.post('/api/auth/login', { headers, data: { key: ownerKey } });
  const ids: string[] = [];
  try {
    await page.goto('/studio');
    const starters = page.getByRole('region', { name: 'Start with a template', exact: true });
    await starters.getByRole('button', { name: /Music reviews/ }).click();
    await expect(page.locator('.editor-mode-content')).toBeVisible({ timeout: 60000 });
    const first = new URL(page.url()).searchParams.get('site')!;
    ids.push(first);
    const saved = await (await page.request.get('/api/admin/sites/' + first)).json();
    expect(saved.draft.pages[0].path).toBe('/');
    expect(saved.publishedRevision).toBeNull();
    const sources = (await (await page.request.get(`/api/admin/sites/${first}/resources`)).json())
      .resources;
    expect(sources).toHaveLength(1);
    expect(sources[0].read).toBe('workspace');
    const entries = (
      await (await page.request.get(`/api/sites/${first}/resources/${sources[0].id}`)).json()
    ).records;
    expect(entries.length).toBeGreaterThan(0);
    const frame = page.frameLocator('iframe');
    await frame.getByRole('button', { name: 'Edit heading directly', exact: true }).first().click();
    await expect(
      page.getByRole('complementary', { name: 'Design inspector', exact: true }),
    ).toHaveCount(0);
    const heading = frame.getByRole('textbox', { name: 'Edit heading directly', exact: true });
    await heading.fill('My listening notebook');
    await heading.press('ControlOrMeta+Enter');
    await expect(page.locator('.design-inspector')).toHaveCount(0);
    await page.getByRole('button', { name: 'Save draft', exact: true }).click();
    await expect(page.locator('.canvas-save-state')).toHaveText('Saved private draft');
    await page.getByRole('link', { name: 'Back to document library', exact: true }).click();
    await expect(
      page
        .locator(`[data-document-id="${first}"]`)
        .getByRole('link', { name: saved.draft.name, exact: true }),
    ).toBeVisible();
    await page.goto('/studio/examples');
    await page.getByRole('button', { name: 'Use template: Music reviews', exact: true }).click();
    await expect(page.locator('.editor-mode-content')).toBeVisible({ timeout: 60000 });
    const second = new URL(page.url()).searchParams.get('site')!;
    ids.push(second);
    expect(second).not.toBe(first);
    const copy = await (await page.request.get('/api/admin/sites/' + second)).json();
    expect(copy.publishedRevision).toBeNull();
    const secondSources = (
      await (await page.request.get(`/api/admin/sites/${second}/resources`)).json()
    ).resources;
    expect(secondSources[0].id).not.toBe(sources[0].id);
    expect(copy.draft.pages[0].blocks[0].title).toBe('Music reviews');
    const original = await (await page.request.get('/api/admin/sites/' + first)).json();
    expect(original.draft.pages[0].blocks[0].title).toBe('My listening notebook');
    for (const [width, height] of [
      [1280, 720],
      [844, 390],
      [390, 844],
    ]) {
      await page.setViewportSize({ width, height });
      const toolbar = (await page.locator('.design-toolbar').boundingBox())!;
      expect(toolbar.height).toBeLessThan(width > 680 ? 56 : 100);
      expect((await page.locator('.design-viewport').boundingBox())!.height).toBeGreaterThan(
        height * 0.54,
      );
      await expect(page.getByRole('button', { name: 'Save draft', exact: true })).toBeInViewport({
        ratio: 1,
      });
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
      ).toBe(true);
      await page.screenshot({ path: test.info().outputPath(`content-${width}.png`) });
    }
  } finally {
    for (const id of ids) await remove(page, id);
  }
});
