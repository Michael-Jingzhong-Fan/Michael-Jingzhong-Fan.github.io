import { test, expect, type Page, type Cookie, type APIRequestContext } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { readFileSync, existsSync } from 'node:fs';
const local = existsSync('.env.deploy')
  ? Object.fromEntries(
      readFileSync('.env.deploy', 'utf8')
        .split('\n')
        .filter((l) => l.includes('='))
        .map((l) => l.split('=')),
    )
  : {};
const key = process.env.E2E_ADMIN_KEY || local.ADMIN_KEY;
const origin = 'http://127.0.0.1:3000';
let signedCookies: Cookie[] = [];
async function login(page: Page) {
  if (signedCookies.length) {
    await page.context().addCookies(signedCookies);
    await page.goto('/studio');
    await expect(page.getByRole('button', { name: 'Sign out', exact: true })).toBeVisible();
    return;
  }
  await page.goto('/studio');
  await page.getByLabel('Publishing key').fill(key);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Sign out', exact: true })).toBeVisible();
  signedCookies = await page.context().cookies();
}
async function owner(request: APIRequestContext) {
  const r = await request.post('/api/auth/login', { headers: { origin }, data: { key } });
  expect(r.ok()).toBeTruthy();
}
const entry = (slug: string) => ({
  slug,
  title: 'Browser recovery test',
  excerpt: 'End to end test',
  body: '# A real chapter\n\nSome **kept** words.',
  date: '2026-11-29',
  category: 'Thoughts',
  tags: ['recovery'],
  art: 'orbit',
  featured: false,
  sample: false,
  status: 'published',
  imageUrl: null,
});
test('journal filters, layouts, article pages, bookmarks, exports and reset confirmation', async ({
  page,
}) => {
  await page.goto('/journal');
  await expect(
    page.getByRole('heading', { name: 'The architecture of remembering', exact: true }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Making things', exact: true }).click();
  await expect(page.locator('.entry-card')).toHaveCount(1);
  await page.getByRole('button', { name: 'List view' }).click();
  await expect(page.locator('.journal-list')).toBeVisible();
  await page.getByLabel('Filter journal entries').fill('no such entry');
  await expect(page.getByRole('heading', { name: 'No threads found.' })).toBeVisible();
  await page.getByLabel('Filter journal entries').fill('');
  await page
    .getByRole('heading', { name: 'The architecture of remembering', exact: true })
    .getByRole('link')
    .click();
  await expect(page.locator('.article-content h2')).toHaveText('Begin with one room');
  await page.getByRole('button', { name: 'Save to reading list', exact: true }).click();
  await page.goto('/observatory');
  const shelf = page
    .locator('section')
    .filter({ has: page.getByRole('heading', { name: 'Your reading shelf', exact: true }) });
  await expect(shelf.getByRole('link', { name: /The architecture of remembering/ })).toBeVisible();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export your list ↓' }).click();
  expect((await download).suggestedFilename()).toBe('reading-list.json');
  await page.getByRole('button', { name: 'Reset activity', exact: true }).click();
  await page.getByRole('button', { name: 'Keep my list', exact: true }).click();
  await expect(shelf.getByRole('link')).toHaveCount(1);
  await page.getByRole('button', { name: 'Reset activity', exact: true }).click();
  await page.getByRole('button', { name: 'Clear activity', exact: true }).click();
  await expect(shelf.getByRole('link')).toHaveCount(0);
});
test('global search keyboard shortcut, dialog focus, empty results and server errors', async ({
  page,
}) => {
  await page.goto('/');
  await expect(page.locator('header[data-interactive="true"]')).toBeVisible();
  await page.keyboard.press('Control+k');
  const dialog = page.getByRole('dialog', { name: 'Search the collection' });
  await expect(dialog).toBeVisible();
  await dialog.getByLabel('Search journal entries').fill('architecture');
  await expect(dialog.getByRole('link', { name: /architecture of remembering/ })).toBeVisible();
  await dialog.getByLabel('Search journal entries').fill('no-such-thread');
  await expect(dialog.getByRole('link')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(dialog).not.toBeVisible();
  await page.route('**/api/entries?*', (r) =>
    r.fulfill({ status: 503, json: { error: 'Offline' } }),
  );
  await page.getByRole('button', { name: 'Search the collection', exact: true }).click();
  await expect(dialog.getByRole('alert')).toContainText('Please try again');
});
test('collections filter, memory dialogs, accessible pages and escape behavior', async ({
  page,
}) => {
  await page.goto('/collections');
  await page.getByRole('button', { name: 'Places', exact: true }).click();
  await expect(page.locator('.memory-card')).toHaveCount(2);
  await page.locator('.memory-card').first().click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog.locator('.eyebrow')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).not.toBeVisible();
  await page.locator('.memory-card').first().click();
  await dialog.getByRole('link', { name: 'Open memory page ↗' }).click();
  await expect(page).toHaveURL(/\/memories\//);
  await expect(page.locator('h1')).toBeVisible();
});
test('workshop keeps tasks, notes, sealed capsules, tools, reviewed imports and durable focus completion', async ({
  page,
}) => {
  await page.goto('/observatory');
  await page.getByLabel('Your thought').fill('A small task');
  await page.getByRole('button', { name: 'Keep this +', exact: true }).click();
  await page.getByRole('checkbox', { name: 'Complete task: A small task' }).check();
  await page.reload();
  await expect(page.getByRole('checkbox', { name: 'Complete task: A small task' })).toBeChecked();
  await page.getByLabel('Keep as').selectOption('note');
  await page.getByLabel('Your thought').fill('A quick thought');
  await page.getByRole('button', { name: 'Keep this +', exact: true }).click();
  await expect(page.locator('.workspace-list')).toContainText('A quick thought');
  await page.getByLabel('Keep as').selectOption('capsule');
  await page.getByLabel('Your thought').fill('Hidden for my future self');
  await page.getByLabel('Open on').fill('2099-12-31');
  await page.getByRole('button', { name: 'Keep this +', exact: true }).click();
  await expect(page.locator('.workspace-list')).not.toContainText('Hidden for my future self');
  await expect(page.locator('.workspace-list')).toContainText('2099-12-31');
  await page.getByLabel('Tool name').fill('My calendar');
  await page.getByLabel('Tool address').fill('https://example.com/calendar');
  await page.getByRole('button', { name: 'Add shortcut +' }).click();
  await expect(page.getByRole('link', { name: 'My calendar ↗' })).toHaveAttribute(
    'rel',
    'noopener noreferrer',
  );
  const down = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export workspace ↓' }).click();
  const downloaded = await down;
  const exported = JSON.parse(readFileSync((await downloaded.path())!, 'utf8'));
  expect(exported.captures).toHaveLength(3);
  await page.getByLabel('Import workspace JSON').setInputFiles({
    name: 'bad.json',
    mimeType: 'application/json',
    buffer: Buffer.from('{"version":2}'),
  });
  await expect(
    page.getByText('Invalid workspace export or file exceeds 8 MB. Nothing changed.'),
  ).toBeVisible();
  exported.focus = {
    id: 'completed-focus',
    label: 'Recovered session',
    minutes: 25,
    endsAt: new Date(Date.now() - 60000).toISOString(),
  };
  await page.getByLabel('Import workspace JSON').setInputFiles({
    name: 'workspace.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(exported)),
  });
  await page.getByRole('button', { name: 'Replace workspace', exact: true }).click();
  await expect(
    page.getByText('25 minutes completed today · 1 sessions kept', { exact: false }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Inbox (1)', exact: true }).click();
  await expect(page.locator('.workspace-list')).toContainText('Recovered session');
  await page.reload();
  await expect(
    page.getByText('25 minutes completed today · 1 sessions kept', { exact: false }),
  ).toBeVisible();
});
test('storage failure leaves a usable workspace with a visible export warning', async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(Storage.prototype, 'setItem', {
      value() {
        throw new DOMException('Full', 'QuotaExceededError');
      },
    });
  });
  await page.goto('/observatory');
  await page.getByLabel('Your thought').fill('Keep in memory');
  await page.getByRole('button', { name: 'Keep this +', exact: true }).click();
  await expect(
    page.getByRole('alert').filter({ hasText: 'Browser storage is full' }),
  ).toBeVisible();
  await expect(page.locator('.workspace-list')).toContainText('Keep in memory');
});
test('notifications request permission only on explicit opt-in and register a notification-only worker', async ({
  page,
  context,
  browserName,
}) => {
  test.skip(
    browserName === 'firefox',
    'Firefox headless does not expose automated notification permission grants; shared worker and UI are covered separately.',
  );
  await context.grantPermissions(['notifications']);
  await page.addInitScript(() => {
    let prompts = 0;
    const original = Notification.requestPermission.bind(Notification);
    Notification.requestPermission = () => {
      prompts++;
      return original();
    };
    Object.assign(window, { permissionCalls: () => prompts });
  });
  await page.goto('/observatory');
  await expect(page.getByRole('button', { name: 'Enable focus reminders only' })).toBeEnabled();
  expect(
    await page.evaluate(() =>
      (window as unknown as { permissionCalls: () => number }).permissionCalls(),
    ),
  ).toBe(0);
  await page.getByRole('button', { name: 'Enable focus reminders only' }).click();
  await expect(
    page.getByText('Focus reminders are enabled while the workspace is open.', { exact: false }),
  ).toBeVisible();
  expect(
    await page.evaluate(() =>
      (window as unknown as { permissionCalls: () => number }).permissionCalls(),
    ),
  ).toBe(1);
  expect(
    await page.evaluate(async () => !!(await navigator.serviceWorker.getRegistration('/'))),
  ).toBeTruthy();
  await page.getByRole('button', { name: 'Disable notifications', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Enable focus reminders only' })).toBeVisible();
});
test('Studio publishes and revises Markdown, exports, detects conflicts and deletes through the real API', async ({
  page,
  request,
}) => {
  const slug = 'browser-entry-' + Date.now();
  await login(page);
  await page.getByRole('button', { name: 'Create new +' }).click();
  await page.getByLabel('Slug', { exact: true }).fill(slug);
  await page.getByLabel('Title', { exact: true }).fill('Browser recovery test');
  await page.getByLabel('Excerpt', { exact: true }).fill('A new page');
  await page
    .getByLabel('Markdown body', { exact: true })
    .fill('# A real chapter\n\nSome **kept** words.');
  await page.getByRole('button', { name: 'Show Markdown preview' }).click();
  await expect(page.locator('.article-content h1')).toHaveText('A real chapter');
  await page.getByLabel('Visibility').selectOption('published');
  await page.getByRole('button', { name: 'Save & publish', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('Published.');
  await page.goto('/journal/' + slug);
  await expect(page.locator('.article-content strong')).toHaveText('kept');
  await page.goto('/studio');
  await page.getByRole('button', { name: /Browser recovery test/ }).click();
  await expect(page.getByLabel('Slug', { exact: true })).toBeDisabled();
  await owner(request);
  const external = await request.get('/api/admin/entries');
  const old = (await external.json()).entries.find((e: { slug: string }) => e.slug === slug);
  const updated = { ...entry(slug), revision: old.revision, title: 'Changed elsewhere' };
  expect(
    (await request.put('/api/admin/entries/' + slug, { headers: { origin }, data: updated })).ok(),
  ).toBeTruthy();
  await page.getByLabel('Title', { exact: true }).fill('Stale edit');
  await page.getByRole('button', { name: 'Save & publish', exact: true }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'This item changed' })).toBeVisible();
  const down = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export content', exact: true }).click();
  expect((await down).suggestedFilename()).toBe('in-between-content.json');
  expect(
    (
      await request.delete('/api/admin/entries/' + slug + '?revision=2', { headers: { origin } })
    ).status(),
  ).toBe(204);
});
test('private integration inbox supports filters, read state and dismiss without exposing events publicly', async ({
  page,
  request,
}) => {
  await owner(request); // Create through the private integration key, configured only in the test server.
  const response = await request.post('/api/integrations/events', {
    headers: {
      authorization:
        'Bearer ' +
        (process.env.INTEGRATION_KEY || 'local-only-test-integration-key-32-characters'),
    },
    data: {
      source: 'browser-test',
      externalId: 'browser-' + Date.now(),
      title: 'Private test update',
      body: 'This remains in Studio',
      url: 'https://example.com/task',
    },
  });
  expect(response.status()).toBe(201);
  let releaseOld!: () => void;
  const oldGate = new Promise<void>((resolve) => {
    releaseOld = resolve;
  });
  let first = true,
    oldReady = false,
    oldReleased = false;
  await page.route('**/api/admin/integrations/events', async (route) => {
    if (!first) {
      await route.continue();
      return;
    }
    first = false;
    const response = await route.fetch();
    oldReady = true;
    await oldGate;
    await route.fulfill({ response });
    oldReleased = true;
  });
  await login(page);
  await expect.poll(() => oldReady).toBe(true);
  await page.getByRole('button', { name: 'Refresh inbox', exact: true }).click();
  await page.getByLabel('Find an update').fill('Private test update');
  await page.getByLabel('Event source').selectOption('browser-test');
  await expect(page.locator('.inbox-event')).toHaveCount(1);
  await page.getByRole('button', { name: 'Mark Private test update as read' }).click();
  await expect(page.getByRole('button', { name: 'Mark Private test update as read' })).toHaveCount(
    0,
  );
  releaseOld();
  await expect.poll(() => oldReleased).toBe(true);
  await page.waitForTimeout(100);
  await page.getByLabel('Unread only').check();
  await expect(page.locator('.inbox-event')).toHaveCount(0);
  await page.getByRole('button', { name: 'Clear inbox filters' }).click();
  await page.getByRole('button', { name: 'Dismiss Private test update' }).click();
  await expect(page.locator('.inbox-event').filter({ hasText: 'Private test update' })).toHaveCount(
    0,
  );
});
test('3D palace stays lazy, renders, navigates rooms and retains its canvas across memory dialogs', async ({
  page,
}) => {
  await page.goto('/palace');
  await expect(page.locator('canvas')).toHaveCount(0);
  await page.getByRole('button', { name: 'Step inside ↗' }).click();
  await expect(page.locator('canvas')).toBeVisible();
  await page.waitForTimeout(1000);
  await page.locator('canvas').evaluate((c) => c.setAttribute('data-recovery', 'same-canvas'));
  await page
    .getByRole('button', { name: 'Inspect memory: A window, somewhere', exact: true })
    .click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.getByRole('button', { name: 'Close memory' }).click();
  await expect(page.locator('canvas')).toHaveAttribute('data-recovery', 'same-canvas');
  await page.getByRole('button', { name: 'Next room', exact: false }).click();
  await expect(page.locator('.scene-hud h2')).toHaveText('The memory room');
  await page.getByRole('button', { name: 'Animate', exact: true }).click();
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await page.getByRole('button', { name: 'Reset view', exact: true }).click();
  await page.locator('canvas').focus();
  await page.keyboard.press('ArrowLeft');
  await page.screenshot({ path: 'test-results/palace-desktop.png' });
});
test('mobile routes stay within the viewport and the menu closes after navigation', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  for (const route of [
    '/',
    '/journal',
    '/collections',
    '/observatory',
    '/palace',
    '/about',
    '/studio',
  ]) {
    await page.goto(route);
    await expect(page.locator('h1')).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
      route,
    ).toBeTruthy();
  }
  await page.goto('/');
  await page.getByRole('button', { name: 'Open menu', exact: true }).click();
  await page
    .getByRole('navigation', { name: 'Main navigation' })
    .getByRole('link', { name: 'Journal', exact: true })
    .click();
  await expect(page.getByRole('button', { name: 'Open menu', exact: true })).toBeVisible();
  await page.screenshot({ path: 'test-results/mobile-journal.png' });
});
test('WCAG public pages and Studio login have no serious or critical automated violations', async ({
  page,
}) => {
  for (const path of ['/', '/journal', '/collections', '/observatory', '/palace', '/studio']) {
    await page.goto(path);
    const results = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
      .analyze();
    expect(
      results.violations.filter((v) => ['critical', 'serious'].includes(v.impact || '')),
      path +
        ' ' +
        JSON.stringify(
          results.violations.map((v) => ({ id: v.id, nodes: v.nodes.map((n) => n.target) })),
        ),
    ).toEqual([]);
  }
});
test('RSS, sitemap, social card, legacy redirect, health and missing pages work', async ({
  request,
}) => {
  for (const path of [
    '/feed.xml',
    '/sitemap.xml',
    '/robots.txt',
    '/opengraph-image',
    '/api/health',
  ]) {
    expect((await request.get(path)).status(), path).toBe(200);
  }
  const old = await request.get('/Programming.html', { maxRedirects: 0 });
  expect(old.status()).toBe(308);
  expect(old.headers().location).toBe('/journal');
  expect((await request.get('/journal/missing-page')).status()).toBe(404);
});

test('owner notification preferences are separate from public subscription and broadcasts require review', async ({
  page,
}) => {
  const device = { id: '2ae66cb0-cdbb-4ebe-ac87-8fc96bf25832', token: 'a'.repeat(64) };
  let privateEnabled = false;
  let sends = 0;
  const publicKey =
    'BGa4N1PI79lboMR_YrwCiCsgp35DRvedt7opHcf0yM3iOBTSoQYqQLwWxAfRKE6tsDnReWmhsImkhDF_DBdkNSU';
  await page.addInitScript(
    (d) => localStorage.setItem('in-between.push-device.v1', JSON.stringify(d)),
    device,
  );
  await page.route('**/api/notifications/config', (r) =>
    r.fulfill({ json: { enabled: true, publicKey } }),
  );
  await page.route('**/api/admin/notifications/devices/**', (r) => {
    if (r.request().method() === 'PUT') privateEnabled = r.request().postDataJSON().enabled;
    return r.fulfill({ json: { ownerEnabled: privateEnabled } });
  });
  await page.route('**/api/admin/notifications', (r) => {
    sends++;
    return r.fulfill({ json: { queued: 1 } });
  });
  await login(page);
  const section = page.locator('section').filter({
    has: page.getByRole('heading', { name: 'Your inbox, wherever you are', exact: true }),
  });
  await section.getByRole('button', { name: 'Enable private inbox alerts' }).click();
  await expect(section).toContainText('Private inbox alerts are on');
  await section.getByRole('button', { name: 'Disable private inbox alerts' }).click();
  expect(privateEnabled).toBe(false);
  await page.getByLabel('Notification title').fill('A new chapter');
  await page.getByLabel('Message', { exact: true }).fill('Public words only');
  await page.getByRole('button', { name: 'Review notification', exact: true }).click();
  expect(sends).toBe(0);
  await page.getByRole('button', { name: 'Send to all subscribers', exact: true }).click();
  await expect(
    page.getByText('Queued for 1 browsers; this is not confirmation of OS delivery.'),
  ).toBeVisible();
  expect(sends).toBe(1);
});
test('Studio photo upload stays private as a draft, publishes in the collection and is withdrawn on delete', async ({
  page,
  request,
}) => {
  const id = 'browser-photo-' + Date.now();
  await login(page);
  const image = await page.screenshot();
  await page.getByRole('button', { name: 'Memories & palace', exact: true }).click();
  await page.getByRole('button', { name: 'Create new +' }).click();
  await page.getByLabel('Memory ID').fill(id);
  await page.getByLabel('Title', { exact: true }).fill('A browser photograph');
  await page.getByLabel('Subtitle', { exact: true }).fill('A tested keepsake');
  await page.getByLabel('Memory note').fill('Projected onto a plane in the palace.');
  await page
    .getByLabel('Upload image')
    .setInputFiles({ name: 'image.png', mimeType: 'image/png', buffer: image });
  await expect(page.getByAltText('Uploaded image preview')).toBeVisible();
  const path = (await page.getByAltText('Uploaded image preview').getAttribute('src'))!;
  expect((await request.get(path)).status()).toBe(404);
  await page.getByRole('button', { name: 'Save draft', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Draft saved.' })).toBeVisible();
  expect((await request.get('/api/keepsakes/' + id)).status()).toBe(404);
  await page.getByLabel('Visibility').selectOption('published');
  await page.getByRole('button', { name: 'Save & publish', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Published.' })).toBeVisible();
  expect((await request.get(path + '?thumb=true')).headers()['content-type']).toBe('image/jpeg');
  await page.goto('/collections');
  const card = page.locator('.memory-card').filter({ hasText: 'A browser photograph' });
  await expect(card.locator('img')).toBeVisible();
  await card.click();
  await expect(page.getByRole('dialog').getByAltText('A browser photograph')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.goto('/studio');
  await page.getByRole('button', { name: 'Memories & palace', exact: true }).click();
  await page.getByRole('button', { name: /A browser photograph/ }).click();
  page.once('dialog', (d) => d.accept());
  await page.getByRole('button', { name: 'Delete item', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Deleted.' })).toBeVisible();
  expect((await request.get(path)).status()).toBe(404);
});
test('3D photo previews and paged objects load without losing room navigation', async ({
  page,
}) => {
  await login(page);
  const request = page.request;
  const ids: string[] = [];
  try {
    const image = await page.screenshot();
    const upload = await request.post('/api/admin/media', {
      headers: { origin },
      multipart: { file: { name: 'palace.png', mimeType: 'image/png', buffer: image } },
    });
    expect(upload.ok()).toBeTruthy();
    const media = await upload.json();
    for (let i = 0; i < 9; i++) {
      const id = 'palace-page-' + i + '-' + Date.now();
      ids.push(id);
      const result = await request.post('/api/admin/keepsakes', {
        headers: { origin },
        data: {
          id,
          title: 'Paged palace ' + i,
          subtitle: 'A test object',
          note: 'A real photo plane',
          mark: String(i),
          room: 2,
          category: 'Objects',
          art: 'orbit',
          status: 'published',
          sample: false,
          imageUrl: i === 0 ? media.imageUrl : null,
        },
      });
      expect(result.ok()).toBeTruthy();
    }
    await page.goto('/palace');
    const preview = page.waitForResponse(
      (r) => r.url().includes(media.imageUrl + '?thumb=true') && r.status() === 200,
    );
    await page.getByRole('button', { name: '03 / The idea garden ↗', exact: true }).click();
    await expect(page.locator('canvas')).toBeVisible();
    await preview;
    await expect(page.locator('.scene-items button')).toHaveCount(8);
    await page.getByRole('button', { name: 'More objects', exact: true }).click();
    await expect(page.locator('.scene-items button')).toHaveCount(3);
    await page.getByRole('button', { name: 'Previous objects', exact: true }).click();
    await expect(page.locator('.scene-items button')).toHaveCount(8);
  } finally {
    for (const id of ids)
      await request.delete('/api/admin/keepsakes/' + id + '?revision=1', { headers: { origin } });
  }
});
