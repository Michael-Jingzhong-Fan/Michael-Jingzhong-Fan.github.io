import { test, expect, type Page } from '@playwright/test';
import { ownerKey } from './support/config';
import { blankSite, newBlock, type SiteDefinition } from '../lib/site-builder';
const headers = { origin: 'http://127.0.0.1:3000' };
async function login(page: Page) {
  page.setDefaultTimeout(12000);
  expect(
    (await page.request.post('/api/auth/login', { headers, data: { key: ownerKey } })).ok(),
  ).toBe(true);
}
async function make(page: Page, name: string) {
  const site = blankSite('spatial-' + crypto.randomUUID().slice(0, 8), name);
  site.pages[0].blocks = [
    { ...newBlock('hero'), title: 'Welcome home', text: 'Words on the page.' },
  ];
  site.navigation = [{ label: 'Home', path: '/' }];
  expect((await page.request.post('/api/admin/sites', { headers, data: site })).ok()).toBe(true);
  return site;
}
async function saveDefinition(page: Page, site: SiteDefinition) {
  const current = await (await page.request.get('/api/admin/sites/' + site.id)).json();
  const response = await page.request.put('/api/admin/sites/' + site.id, {
    headers,
    data: { revision: current.revision, definition: site },
  });
  expect(response.ok(), await response.text()).toBe(true);
}
async function remove(page: Page, site: SiteDefinition) {
  const r = await page.request.get('/api/admin/sites/' + site.id);
  if (r.ok())
    await page.request.delete(`/api/admin/sites/${site.id}?revision=${(await r.json()).revision}`, {
      headers,
    });
}
test('one visible toolbar and property dock edit content, styling, inherited menu links and page identity in place', async ({
  page,
}, info) => {
  test.setTimeout(90000);
  await login(page);
  const site = await make(page, 'Property routes');
  const hero = site.pages[0].blocks[0];
  const menu = { ...newBlock('navigation'), settings: { navigationEdge: 'top' as const } };
  site.pages[0].blocks.unshift(menu);
  site.pages[0].blocks.push(
    ...Array.from({ length: 8 }, (_, i) => ({
      ...newBlock('markdown'),
      title: 'Long section ' + i,
      text: 'Longer writing.\n\n'.repeat(15),
    })),
  );
  try {
    await saveDefinition(page, site);
    await page.goto('/studio/sites?site=' + site.id + '&tool=content&editor=content');
    const frame = page.frameLocator('iframe');
    const heroElement = frame.locator(`.canvas-module[data-canvas-component="${hero.id}"]`);
    await heroElement.getByRole('button', { name: 'Edit heading directly', exact: true }).click();
    await heroElement
      .getByRole('textbox', { name: 'Edit heading directly', exact: true })
      .press('ControlOrMeta+Enter');
    const inspector = page.getByRole('complementary', { name: 'Design inspector', exact: true });
    await page.getByRole('button', { name: 'Properties', exact: true }).click();
    await expect(inspector.getByRole('textbox', { name: 'Title', exact: true })).toBeVisible();
    await inspector.getByRole('button', { name: 'Layout & style', exact: true }).click();
    await inspector
      .getByRole('combobox', { name: 'Text alignment', exact: true })
      .selectOption('center');
    await expect(page.locator('.editor-mode-content')).toBeVisible();
    const navigationFrame = frame.locator(`.canvas-module[data-canvas-component="${menu.id}"]`);
    await navigationFrame.click();
    await expect(navigationFrame).toHaveAttribute('data-layout-background', 'true');
    await navigationFrame
      .getByRole('button', { name: 'Page frame · select layout', exact: true })
      .click();
    await expect(
      inspector.getByRole('combobox', { name: 'Menu behavior', exact: true }),
    ).toBeVisible();
    await expect(inspector.getByRole('textbox', { name: 'Link label', exact: true })).toHaveCount(
      0,
    );
    await inspector.getByRole('button', { name: 'Content & behavior', exact: true }).click();
    await expect(
      inspector.getByRole('combobox', { name: 'Menu behavior', exact: true }),
    ).toHaveCount(0);
    await inspector
      .getByRole('textbox', { name: 'Link label', exact: true })
      .first()
      .fill('Start here');
    await expect(
      frame.locator('.navigation-dock').getByRole('link', { name: 'Start here', exact: true }),
    ).toBeVisible();
    const before = (await page.locator('.design-toolbar').boundingBox())!.y;
    await page.locator('.design-viewport').evaluate((el) => {
      el.scrollTop = 220;
    });
    await inspector.evaluate((el) => {
      el.scrollTop = el.scrollHeight;
    });
    await expect(page.getByRole('button', { name: 'Save draft', exact: true })).toBeInViewport({
      ratio: 1,
    });
    await expect(
      inspector.getByRole('button', { name: 'Content & behavior', exact: true }),
    ).toBeInViewport({ ratio: 1 });
    expect(
      Math.abs((await page.locator('.design-toolbar').boundingBox())!.y - before),
    ).toBeLessThan(2);
    await page.getByRole('button', { name: 'Page properties', exact: true }).click();
    await inspector
      .getByRole('textbox', { name: 'Page name', exact: true })
      .fill('A clearer page name');
    await inspector
      .getByRole('textbox', { name: 'Page description', exact: true })
      .fill('A page description edited without leaving the canvas.');
    await page.getByRole('button', { name: 'Save draft', exact: true }).click();
    await expect(page.locator('.canvas-save-state')).toHaveText('Saved private draft');
    const saved = await (await page.request.get('/api/admin/sites/' + site.id)).json();
    expect(saved.draft.pages[0].title).toBe('A clearer page name');
    expect(saved.draft.pages[0].description).toContain('without leaving');
    expect(
      saved.draft.pages[0].blocks.find((b: { id: string }) => b.id === hero.id).settings.appearance
        .align,
    ).toBe('center');
    expect(
      saved.draft.pages[0].blocks.find((b: { id: string }) => b.id === menu.id).settings
        .navigationLinks[0].label,
    ).toBe('Start here');
    expect(saved.publishedRevision).toBeNull();
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(
      page.getByRole('button', { name: 'Page properties', exact: true }),
    ).toBeInViewport();
    await page.screenshot({ path: info.outputPath('properties-mobile.png') });
  } finally {
    await remove(page, site);
  }
});
test('library doors lead into websites, child pages and links; history, reload and editor return retain the same place', async ({
  page,
}, info) => {
  test.setTimeout(90000);
  await login(page);
  const site = await make(page, 'Door notebook ' + crypto.randomUUID().slice(0, 6));
  const child = (id: string, path: string, title: string) => ({
    ...structuredClone(site.pages[0]),
    id,
    path,
    title,
    description: '',
    blocks: [{ ...newBlock('markdown'), text: 'Kept words for ' + id }],
  });
  site.pages.push(
    child('journal', '/writing', 'Journal'),
    child('rain', '/writing/rain', 'Rainy day'),
    child('films', '/films', 'Films'),
  );
  site.pages[1].blocks.push({
    ...newBlock('button'),
    href: '/films',
    settings: { pageId: 'films' },
  });
  const folder = 'Palace test ' + site.id;
  try {
    await saveDefinition(page, site);
    await page.request.post(`/api/workspace/library/${site.id}/preferences`, {
      headers,
      data: { folder },
    });
    const all = await (await page.request.get('/api/workspace/library')).json();
    const entry = all.documents.find((d: { id: string }) => d.id === site.id);
    expect(Number.isSafeInteger(entry.palacePosition)).toBe(true);
    await page.goto('/studio?folder=' + encodeURIComponent(folder));
    await page.getByRole('button', { name: 'Palace view', exact: true }).click();
    const palace = page.getByRole('region', { name: 'Document memory palace', exact: true });
    await palace.getByRole('button', { name: 'Floor plan', exact: true }).click();
    await expect(palace.locator('canvas')).toHaveCount(0);
    await palace.getByRole('button', { name: 'Enter ' + site.name, exact: true }).click();
    await expect(palace.getByRole('heading', { name: site.name, exact: true })).toBeVisible();
    await palace.getByRole('button', { name: 'Enter Journal', exact: true }).click();
    await expect(palace.getByText('Kept words for journal', { exact: true })).toBeVisible();
    await expect(palace.getByRole('button', { name: 'Enter Films', exact: true })).toBeVisible();
    await palace.getByRole('button', { name: 'Enter Rainy day', exact: true }).click();
    await expect(palace.getByRole('heading', { name: 'Rainy day', exact: true })).toBeVisible();
    await page.goBack();
    await expect(palace.getByRole('heading', { name: 'Journal', exact: true })).toBeVisible();
    await page.reload();
    await expect(palace.getByRole('heading', { name: 'Journal', exact: true })).toBeVisible();
    await palace.getByRole('link', { name: 'Edit this page', exact: true }).click();
    await expect(page.locator('.editor-mode-content')).toBeVisible();
    await page.getByRole('link', { name: 'Back to document library', exact: true }).click();
    await expect(palace.getByRole('heading', { name: 'Journal', exact: true })).toBeVisible();
    expect(new URL(page.url()).searchParams.get('palacePage')).toBe('journal');
    const current = await (await page.request.get('/api/admin/sites/' + site.id)).json();
    expect(current.publishedRevision).toBeNull();
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(
      palace.getByRole('link', { name: 'Edit this page', exact: true }),
    ).toBeInViewport();
    await page.screenshot({ path: info.outputPath('nested-palace-mobile.png') });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    await page.getByRole('searchbox', { name: 'Search documents', exact: true }).fill(site.name);
    await expect(
      palace.getByRole('button', { name: 'Enter ' + site.name, exact: true }),
    ).toBeVisible();
    expect(new URL(page.url()).searchParams.has('palaceSite')).toBe(false);
    await page.getByRole('button', { name: 'List view', exact: true }).click();
    await expect(page.getByRole('link', { name: site.name, exact: true })).toBeVisible();
  } finally {
    await remove(page, site);
  }
});
test('3D rooms have working wall doors, retain the selected page and fall back when WebGL is unavailable', async ({
  page,
  browserName,
}) => {
  test.skip(
    browserName !== 'chromium',
    'The configured headless Firefox environment does not support the 3D renderer.',
  );
  test.setTimeout(90000);
  await login(page);
  const site = await make(page, '3D doorway ' + crypto.randomUUID().slice(0, 6)),
    folder = 'Only ' + site.id;
  site.pages.push({
    ...structuredClone(site.pages[0]),
    id: 'doorway-note',
    path: '/note',
    title: 'A room for a note',
    blocks: [
      ...site.pages[0].blocks,
      {
        ...newBlock('markdown'),
        title: 'Projected notes',
        text: 'The representative page component.',
      },
    ],
  });
  try {
    await saveDefinition(page, site);
    await page.request.post(`/api/workspace/library/${site.id}/preferences`, {
      headers,
      data: { folder },
    });
    await page.goto('/studio?display=palace&folder=' + encodeURIComponent(folder));
    const palace = page.getByRole('region', { name: 'Document memory palace', exact: true });
    await expect(palace.locator('canvas')).toBeVisible();
    await palace.locator('.palace-door-directory > summary').click();
    await palace
      .getByRole('navigation', { name: 'Room destinations' })
      .getByRole('button', { name: 'Enter ' + site.name, exact: true })
      .click();
    await expect(palace.locator('.page-room-caption')).toContainText(site.name);
    await expect(palace.locator('canvas')).toBeVisible();
    const door = palace
      .locator('.palace-portal-label')
      .getByText('A room for a note', { exact: true });
    await expect(door).toBeVisible();
    await expect(palace.locator('canvas')).toBeInViewport({ ratio: 0.85 });
    await page.screenshot({ path: test.info().outputPath('three-dimensional-room.png') });
    await door.click();
    await expect(palace.locator('.page-room-caption')).toContainText('A room for a note', {
      timeout: 10000,
    });
    await expect(palace.locator('canvas')).toBeVisible();
    expect(new URL(page.url()).searchParams.get('palacePage')).toBe('doorway-note');
    await page.setViewportSize({ width: 390, height: 844 });
    const returnDoor = palace.locator('.palace-portal-label').getByText(site.name, { exact: true });
    await expect(returnDoor).not.toBeVisible();
    const projection = palace.frameLocator('iframe[data-page-presentation]');
    await expect(
      projection.getByRole('heading', { name: 'Projected notes', exact: true }),
    ).toBeVisible();
    await expect(
      projection.getByRole('heading', { name: 'Welcome home', exact: true }),
    ).toHaveCount(0);
    await expect(palace.getByRole('button', { name: 'Forward', exact: true })).toBeVisible();
    await expect(palace.locator('canvas')).toBeInViewport({ ratio: 0.8 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(
      true,
    );
    await page.screenshot({ path: test.info().outputPath('three-dimensional-room-mobile.png') });
    await palace.locator('canvas').focus();
    await page.keyboard.down('ArrowRight');
    try {
      await expect(returnDoor).toBeInViewport({ timeout: 5000 });
    } finally {
      await page.keyboard.up('ArrowRight');
    }
    await returnDoor.click();
    try {
      await expect
        .poll(() => new URL(page.url()).searchParams.get('palacePage'), { timeout: 15000 })
        .toBe(site.pages[0].id);
    } finally {
      await page.keyboard.up('ArrowRight');
    }
    await expect(palace.locator('.page-room-caption')).toContainText(site.name);
    const fallback = await page.context().newPage();
    try {
      await fallback.addInitScript(() => {
        const original = HTMLCanvasElement.prototype.getContext;
        HTMLCanvasElement.prototype.getContext = function (
          this: HTMLCanvasElement,
          type: string,
          ...args: unknown[]
        ) {
          if (type.startsWith('webgl') || type === 'experimental-webgl') return null;
          return Reflect.apply(original, this, [type, ...args]);
        } as typeof original;
      });
      await fallback.goto('/studio?display=palace&palaceSite=' + site.id);
      await expect(
        fallback.getByRole('button', { name: 'Floor plan', exact: true }),
      ).toHaveAttribute('aria-pressed', 'true');
      await expect(
        fallback
          .getByRole('navigation', { name: 'Connected rooms' })
          .getByRole('button', { name: /^Enter A room for a note/ }),
      ).toBeVisible();
    } finally {
      await fallback.close();
    }
    const saved = await (await page.request.get('/api/admin/sites/' + site.id)).json();
    expect(saved.publishedRevision).toBeNull();
  } finally {
    await remove(page, site);
  }
});
test('a full room has distinct touch targets and changing rooms survives Back and reload', async ({
  page,
}, info) => {
  await login(page);
  const site = await make(page, 'Room navigation');
  site.pages.push(
    ...Array.from({ length: 8 }, (_, i) => ({
      ...structuredClone(site.pages[0]),
      id: 'child-' + i,
      title: 'A longer page title ' + i,
      path: '/child-' + i,
    })),
  );
  try {
    await saveDefinition(page, site);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/studio?display=palace&palaceSite=' + site.id);
    const palace = page.getByRole('region', { name: 'Document memory palace', exact: true });
    await palace.getByRole('button', { name: 'Floor plan', exact: true }).click();
    const destinations = palace
      .getByRole('navigation', { name: 'Connected rooms' })
      .getByRole('button');
    await expect(destinations).toHaveCount(8);
    const bounds = await destinations.evaluateAll((nodes) =>
      nodes.map((el) => {
        const r = el.getBoundingClientRect();
        return {
          x: r.x,
          y: r.y,
          right: r.right,
          bottom: r.bottom,
          width: r.width,
          height: r.height,
        };
      }),
    );
    await page.screenshot({ path: info.outputPath('full-room-mobile.png'), fullPage: true });
    for (let i = 0; i < bounds.length; i++) {
      expect(bounds[i].width).toBeGreaterThanOrEqual(44);
      expect(bounds[i].height).toBeGreaterThanOrEqual(44);
      for (const b of bounds.slice(i + 1))
        expect(
          bounds[i].right <= b.x ||
            b.right <= bounds[i].x ||
            bounds[i].bottom <= b.y ||
            b.bottom <= bounds[i].y,
        ).toBe(true);
    }
    await palace.getByRole('button', { name: 'Enter A longer page title 0', exact: true }).click();
    expect(new URL(page.url()).searchParams.get('palacePage')).toBe('child-0');
    await expect(destinations).toHaveCount(1);
    await page.reload();
    await expect(destinations).toHaveCount(1);
    await page.goBack();
    await expect(destinations).toHaveCount(8);
  } finally {
    await remove(page, site);
  }
});
test('spatial addresses survive personal organisation, neighbouring deletion and new document creation without changing publications', async ({
  page,
}) => {
  await login(page);
  const first = await make(page, 'Keep this door'),
    second = await make(page, 'Neighbour');
  let third: SiteDefinition | null = null;
  const address = async (id: string) =>
    (await (await page.request.get('/api/workspace/library')).json()).documents.find(
      (d: { id: string }) => d.id === id,
    ).palacePosition;
  try {
    const position = await address(first.id),
      other = await address(second.id);
    expect(position).not.toBe(other);
    await page.request.post(`/api/workspace/library/${first.id}/preferences`, {
      headers,
      data: { folder: 'Another room label', starred: true, archived: true },
    });
    await remove(page, second);
    third = await make(page, 'New neighbour');
    expect(await address(first.id)).toBe(position);
    expect(await address(third.id)).not.toBe(position);
    expect(await address(third.id)).not.toBe(other);
    const record = await (await page.request.get('/api/admin/sites/' + first.id)).json();
    expect(record.revision).toBe(1);
    expect(record.publishedRevision).toBeNull();
    const anon = await page.context().browser()!.newContext({ baseURL: headers.origin });
    try {
      expect((await anon.request.get('/api/workspace/library')).status()).toBe(401);
    } finally {
      await anon.close();
    }
  } finally {
    await remove(page, first);
    await remove(page, second);
    if (third) await remove(page, third);
  }
});
