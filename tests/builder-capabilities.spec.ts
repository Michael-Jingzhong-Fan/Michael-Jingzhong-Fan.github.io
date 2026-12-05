import { openBuilderTools } from './support/editor';
import { rememberContentView } from './support/editor';
import { test, expect, type Page } from '@playwright/test';
import { ownerKey } from './support/config';
import { blankSite, newBlock, siteRecord, type SiteDefinition } from '../lib/site-builder';
import { captureSnippet, linkedInstance, nextSnippetVersion } from '../lib/site-library';
import { exportPageTemplate } from '../lib/library-packs';
test.beforeEach(async ({ page }) => rememberContentView(page));
const origin = 'http://127.0.0.1:3000';
async function create(page: Page, site: SiteDefinition) {
  expect(
    (
      await page.request.post('/api/auth/login', { headers: { origin }, data: { key: ownerKey } })
    ).ok(),
  ).toBe(true);
  const response = await page.request.post('/api/admin/sites', { headers: { origin }, data: site });
  expect(response.ok(), await response.text()).toBe(true);
}
async function cleanup(page: Page, id: string) {
  test.info().setTimeout(test.info().timeout + 10000);
  const response = await page.request.get('/api/admin/sites/' + id);
  if (!response.ok()) return;
  const { revision } = await response.json();
  await page.request.post(`/api/admin/sites/${id}/unpublish`, {
    headers: { origin },
    data: { revision },
  });
  await page.request.delete(`/api/admin/sites/${id}?revision=${revision}`, { headers: { origin } });
}
test('structured pages, accessible interactions, pinned versions, publication privacy and mobile presentation', async ({
  page,
  browser,
}) => {
  const id = 'capabilities-' + Date.now();
  const site = blankSite(id, 'Builder playground');
  site.pages[0].frame.footerStyle = 'none';
  const card = captureSnippet(
    { ...newBlock('markdown'), title: 'Shared original', text: 'Published reusable text.' },
    'Shared note',
  );
  card.versions.push(
    nextSnippetVersion(
      card,
      { ...structuredClone(card.versions[0].root), text: 'UNPUBLISHED-LIBRARY-CONTENT' },
      card.versions[0].inputs,
    ),
  );
  site.snippets = [
    card,
    captureSnippet({ ...newBlock('markdown'), text: 'UNUSED-COMPONENT-CONTENT' }, 'Private unused'),
  ];
  const details = {
    ...newBlock('toggle'),
    title: 'Extra details',
    children: [{ ...newBlock('markdown'), text: 'An expanded explanation.' }],
  };
  site.pages[0].blocks = [
    { ...newBlock('hero'), title: 'Builder playground', layout: 'list' },
    newBlock('toc'),
    { ...newBlock('heading'), title: 'A useful chapter' },
    details,
    {
      ...newBlock('button'),
      title: 'Show details',
      settings: { action: 'toggle', targetId: details.id },
    },
    {
      ...newBlock('tabs'),
      title: 'Reference views',
      children: [
        { ...newBlock('markdown'), title: 'Overview', text: 'Overview content.' },
        { ...newBlock('markdown'), title: 'More', text: 'More content.' },
      ],
    },
    linkedInstance(card, 1),
    {
      ...newBlock('callout'),
      title: 'Mobile note',
      text: 'Small-screen context.',
      settings: { appearance: { device: 'mobile', surface: 'accent' } },
    },
    newBlock('pages'),
  ];
  site.pages.push(
    {
      ...structuredClone(site.pages[0]),
      id: 'guide',
      path: '/guide',
      title: 'Guide',
      blocks: [{ ...newBlock('heading'), title: 'Guide' }],
    },
    {
      ...structuredClone(site.pages[0]),
      id: 'chapter',
      path: '/guide/first',
      title: 'First chapter',
      blocks: [{ ...newBlock('heading'), title: 'First chapter' }],
    },
  );
  await create(page, site);
  const anonymous = await browser.newContext();
  try {
    const saved = siteRecord.parse(await (await page.request.get('/api/admin/sites/' + id)).json());
    const tampered = structuredClone(saved.draft);
    tampered.snippets[0].versions[0].root.text = 'Changed history';
    expect(
      (
        await page.request.put('/api/admin/sites/' + id, {
          headers: { origin },
          data: { revision: saved.revision, definition: tampered },
        })
      ).status(),
    ).toBe(400);
    expect(
      (
        await page.request.post(`/api/admin/sites/${id}/publish`, {
          headers: { origin },
          data: { revision: saved.revision },
        })
      ).ok(),
    ).toBe(true);
    const publicData = await (await anonymous.request.get('/api/sites/' + id)).json();
    expect(JSON.stringify(publicData)).not.toContain('UNPUBLISHED-LIBRARY-CONTENT');
    expect(JSON.stringify(publicData)).not.toContain('UNUSED-COMPONENT-CONTENT');
    expect(publicData.site.snippets).toHaveLength(1);
    expect(publicData.site.snippets[0].versions).toHaveLength(1);
    const visitor = await anonymous.newPage();
    await visitor.goto('/sites/' + id);
    await expect(
      visitor.getByRole('heading', { name: 'Shared original', exact: true }),
    ).toBeVisible();
    await expect(visitor.getByText('An expanded explanation.', { exact: true })).not.toBeVisible();
    await visitor.getByRole('button', { name: 'Show details', exact: true }).click();
    await expect(visitor.getByText('An expanded explanation.', { exact: true })).toBeVisible();
    await expect(
      visitor.getByRole('button', { name: 'Show details', exact: true }),
    ).toHaveAttribute('aria-expanded', 'true');
    await visitor.getByRole('tab', { name: 'Overview', exact: true }).focus();
    await visitor.keyboard.press('ArrowRight');
    await expect(visitor.getByRole('tab', { name: 'More', exact: true })).toBeFocused();
    await expect(visitor.getByText('More content.', { exact: true })).toBeVisible();
    await expect(visitor.getByText('Overview content.', { exact: true })).not.toBeVisible();
    await expect(
      visitor
        .getByRole('navigation', { name: 'On this page' })
        .getByRole('link', { name: 'A useful chapter' }),
    ).toHaveAttribute('href', /^#part-|^#block-/);
    await expect(
      visitor.getByRole('heading', { name: 'Mobile note', exact: true }),
    ).not.toBeVisible();
    await visitor.setViewportSize({ width: 390, height: 844 });
    await expect(visitor.getByRole('heading', { name: 'Mobile note', exact: true })).toBeVisible();
    expect(
      await visitor.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
    ).toBe(true);
    await visitor.goto('/sites/' + id + '/guide/first');
    await expect(
      visitor
        .getByRole('navigation', { name: 'Breadcrumb' })
        .getByRole('link', { name: 'Guide', exact: true }),
    ).toHaveAttribute('href', `/sites/${id}/guide`);
  } finally {
    await anonymous.close();
    await cleanup(page, id);
  }
});
test('library design editing and direct canvas saves persist through Rust without publishing', async ({
  page,
}) => {
  test.setTimeout(90000);
  const id = 'library-ui-' + Date.now();
  await create(page, blankSite(id, 'Library authoring'));
  try {
    await page.goto('/studio/sites');
    await page.getByRole('combobox', { name: 'Website', exact: true }).selectOption(id);
    await openBuilderTools(page);
    await page.getByRole('button', { name: 'Reuse this design', exact: true }).click();
    await page.getByText('Reusable sections and starting layouts', { exact: true }).click();
    await page.getByRole('button', { name: 'Library', exact: true }).click();
    await page.getByRole('button', { name: 'Create reusable component', exact: true }).click();
    await page
      .getByRole('button', { name: 'Edit shared design as next version', exact: true })
      .click();
    const frame = page.frameLocator('iframe');
    await frame
      .getByRole('heading', { name: 'Reusable section', exact: true })
      .click({ button: 'right' });
    await page.getByRole('menuitem', { name: 'Configure component', exact: true }).click();
    await page
      .locator('.design-inspector')
      .getByRole('textbox', { name: 'Title', exact: true })
      .fill('Reusable invitation');
    await page
      .locator('.design-inspector')
      .getByRole('textbox', { name: 'Text / Markdown', exact: true })
      .fill('Welcome to this space.');
    await page.getByRole('button', { name: 'Save & review', exact: true }).click();
    await expect(
      page.getByRole('heading', { name: 'Publish this website', exact: true }),
    ).toBeVisible();
    let saved = siteRecord.parse(await (await page.request.get('/api/admin/sites/' + id)).json());
    expect(saved.publishedRevision).toBeNull();
    expect(saved.draft.snippets[0].versions).toHaveLength(2);
    expect(saved.draft.snippets[0].versions[1].root.title).toBe('Reusable invitation');
    await page.getByRole('button', { name: 'Layout', exact: true }).click();
    await page.getByRole('button', { name: 'Open visual page canvas', exact: true }).click();
    await page.getByRole('tab', { name: 'Components', exact: true }).click();
    await page.getByRole('button', { name: 'Reuse sections', exact: true }).click();
    await page.getByRole('button', { name: 'Add New component', exact: true }).click();
    await expect(
      frame.getByRole('heading', { name: 'Reusable invitation', exact: true }),
    ).toBeVisible();
    await page.getByRole('tab', { name: 'Components', exact: true }).click();
    await page.getByRole('button', { name: 'Navigation', exact: true }).click();
    await page.getByRole('button', { name: 'Add Table of contents', exact: true }).click();
    await expect(
      frame
        .getByRole('navigation', { name: 'On this page', exact: true })
        .getByRole('link', { name: 'Reusable invitation', exact: true }),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Save & add content', exact: true }).click();
    await expect(page.locator('.editor-mode-content')).toBeVisible();
    await page.getByRole('button', { name: 'Save & review', exact: true }).click();
    await expect(page.getByRole('status', { name: 'Site operation' })).toContainText(
      'saved privately',
    );
    saved = siteRecord.parse(await (await page.request.get('/api/admin/sites/' + id)).json());
    expect(
      saved.draft.pages[0].blocks.some(
        (b) => b.kind === 'instance' && b.settings.snippetVersion === 2,
      ),
    ).toBe(true);
    expect(saved.publishedRevision).toBeNull();
  } finally {
    await cleanup(page, id);
  }
});

test('failed saves retain a recoverable canvas and reviewed template libraries install with fresh dependencies', async ({
  page,
}) => {
  test.setTimeout(90000);
  const id = 'recover-' + Date.now();
  await create(page, blankSite(id, 'Recovery authoring'));
  try {
    async function openCanvas() {
      await page.goto(`/studio/sites?site=${id}&tool=design&editor=advanced`);
      await expect(page.locator('.editor-mode-advanced')).toBeVisible();
    }
    await openCanvas();
    await page.getByText('More actions', { exact: true }).click();
    await page.locator('.canvas-recovery summary').click();
    await page
      .getByLabel('Keep a private recovery copy on this browser for up to seven days')
      .check();
    const frame = page.frameLocator('iframe');
    await frame
      .getByRole('heading', { name: 'Recovery authoring', exact: true })
      .click({ button: 'right' });
    await page.getByRole('menuitem', { name: 'Configure component', exact: true }).click();
    await page.getByRole('textbox', { name: 'Title', exact: true }).fill('Recovered draft content');
    const recoveryKey = `in-between:canvas:${id}:advanced:home`;
    await expect
      .poll(() => page.evaluate((key) => !!localStorage.getItem(key), recoveryKey))
      .toBe(true);
    let releaseSave = () => {};
    const pendingSave = new Promise<void>((resolve) => {
      releaseSave = resolve;
    });
    await page.route(`**/api/admin/sites/${id}`, async (route) => {
      if (route.request().method() === 'PUT') {
        await pendingSave;
        await route.fulfill({
          status: 409,
          contentType: 'application/json',
          body: JSON.stringify({ error: 'Changed remotely; reload before saving' }),
        });
      } else await route.continue();
    });
    await page.getByRole('button', { name: 'Save & review', exact: true }).click();
    try {
      await expect(page.locator('.design-workspace')).toHaveAttribute('inert', '');
      await expect(
        page.getByRole('button', { name: 'Return to workshop', exact: true }),
      ).toBeDisabled();
    } finally {
      releaseSave();
    }
    await expect(page.locator('.design-error[role=alert]')).toContainText('Changed remotely');
    await expect(
      frame.getByRole('heading', { name: 'Recovered draft content', exact: true }),
    ).toBeVisible();
    await page.unroute(`**/api/admin/sites/${id}`);
    page.once('dialog', (dialog) => dialog.accept());
    await openCanvas();
    await page.getByRole('button', { name: 'Restore browser copy', exact: true }).click();
    await expect(
      frame.getByRole('heading', { name: 'Recovered draft content', exact: true }),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Save & review', exact: true }).click();
    await expect(page.getByRole('status', { name: 'Site operation' })).toContainText(
      'saved privately',
    );
    expect(await page.evaluate((key) => localStorage.getItem(key), recoveryKey)).toBeNull();
    await page.getByRole('button', { name: 'Layout', exact: true }).click();
    await openBuilderTools(page);
    await page.getByRole('button', { name: 'Reuse this design', exact: true }).click();
    await page.getByText('Reusable sections and starting layouts', { exact: true }).click();
    await page.getByRole('button', { name: 'Library', exact: true }).click();
    const source = blankSite('source', 'Source');
    const component = captureSnippet(
      { ...newBlock('markdown'), title: 'Portable section' },
      'Portable component',
    );
    source.snippets = [component];
    const template = { ...source.templates[0], blocks: [linkedInstance(component)] };
    const pack = exportPageTemplate(source, template);
    await page.getByLabel('Import component library file').setInputFiles({
      name: 'template-library.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(pack)),
    });
    await expect(
      page.getByRole('heading', { name: 'Review installation: Article', exact: true }),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Install reviewed library', exact: true }).click();
    await page.getByRole('button', { name: 'Save site draft', exact: true }).click();
    await expect(page.getByRole('status', { name: 'Site operation' })).toContainText('Draft saved');
    const saved = siteRecord.parse(await (await page.request.get('/api/admin/sites/' + id)).json());
    expect(saved.draft.pages[0].blocks[0].title).toBe('Recovered draft content');
    expect(saved.draft.snippets).toHaveLength(1);
    expect(saved.draft.snippets[0].id).not.toBe(component.id);
    expect(saved.draft.templates.at(-1)!.blocks[0].settings.snippetId).toBe(
      saved.draft.snippets[0].id,
    );
    expect(saved.publishedRevision).toBeNull();
  } finally {
    await cleanup(page, id);
  }
});
