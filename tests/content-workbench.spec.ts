import { test, expect, type Page } from '@playwright/test';
import { ownerKey } from './support/config';
import { buildBlogKit } from '../lib/blog-kits';
import { buildExampleSite } from '../lib/template-examples';
const origin = 'http://127.0.0.1:3000';
test.use({ actionTimeout: 15000 });
async function create(page: Page, type = 'journal-blog') {
  expect(
    (
      await page.request.post('/api/auth/login', { headers: { origin }, data: { key: ownerKey } })
    ).ok(),
  ).toBe(true);
  const id = 'workbench-' + crypto.randomUUID().slice(0, 8),
    kit = type === 'examples' ? buildExampleSite(id) : buildBlogKit(id, 'A test workspace', type);
  const r = await page.request.post('/api/admin/site-kits', { headers: { origin }, data: kit });
  expect(r.ok(), await r.text()).toBe(true);
  return { ...kit, id };
}
async function cleanup(page: Page, id: string) {
  const r = await page.request.get(`/api/admin/sites/${id}`);
  if (!r.ok()) return;
  const { revision } = await r.json();
  await page.request.post(`/api/admin/sites/${id}/unpublish`, {
    headers: { origin },
    data: { revision },
  });
  await page.request.delete(`/api/admin/sites/${id}?revision=${revision}`, { headers: { origin } });
}
test('task-based authoring reviews drafts, keeps live edits isolated, restores history and finds entries', async ({
  page,
}) => {
  test.setTimeout(100000);
  const kit = await create(page);
  const source = kit.resources[0].id,
    endpoint = `/api/sites/${kit.id}/resources/${source}`;
  try {
    await page.goto('/studio/write');
    await page.getByRole('combobox', { name: 'Document', exact: true }).selectOption(kit.id);
    await page.getByRole('button', { name: 'Add entry here', exact: true }).click();
    const form = page.getByRole('form', { name: 'Record editor' });
    await form.getByLabel('Title', { exact: true }).fill('A draft worth keeping');
    await form
      .getByRole('textbox', { name: 'Writing', exact: true })
      .fill('The original published words.');
    await form.getByRole('button', { name: 'Save entry', exact: true }).click();
    await expect(page.getByRole('status')).toContainText('Private draft saved');
    expect((await (await page.request.get(endpoint)).json()).total).toBe(0);
    const drafts = page.locator('.entry-drafts');
    await drafts.getByText('Preview formatted entry', { exact: true }).click();
    await expect(
      drafts.getByRole('article', { name: 'A draft worth keeping', exact: true }),
    ).toContainText('The original published words.');
    await drafts.getByRole('button', { name: 'Publish now', exact: true }).click();
    await expect(drafts.getByText('No unpublished drafts.')).toBeAttached();
    await page.goto(`/studio/sites/${kit.id}/preview/`);
    let card = page.getByRole('article', { name: 'A draft worth keeping', exact: true });
    await card.getByRole('button', { name: 'Edit A draft worth keeping', exact: true }).click();
    await form.getByRole('textbox', { name: 'Writing', exact: true }).fill('A newer version.');
    await form.getByRole('button', { name: 'Save entry', exact: true }).click();
    await expect(drafts.getByRole('button', { name: 'Publish now', exact: true })).toBeVisible();
    expect((await (await page.request.get(endpoint)).json()).records[0].body).toBe(
      'The original published words.',
    );
    await drafts.getByRole('button', { name: 'Publish now', exact: true }).click();
    card = page.getByRole('article', { name: 'A draft worth keeping', exact: true });
    await expect(card).toContainText('A newer version.');
    await card.getByText('Manage entry', { exact: true }).click();
    await card.getByText('Entry history', { exact: true }).click();
    await expect(card.getByText(/^Version 1 ·/)).toBeVisible();
    await card.getByRole('button', { name: 'Restore as draft' }).last().click();
    await expect(drafts.getByRole('button', { name: 'Publish now', exact: true })).toBeVisible();
    expect((await (await page.request.get(endpoint)).json()).records[0].body).toBe(
      'A newer version.',
    );
    await drafts.getByRole('button', { name: 'Publish now', exact: true }).click();
    const saved = (await (await page.request.get(endpoint)).json()).records[0];
    await page.goto(`/explore?site=${kit.id}&record=${saved.id}`);
    await expect(
      page.getByRole('article', { name: 'A draft worth keeping', exact: true }),
    ).toContainText('The original published words.');
    await page.setViewportSize({ width: 390, height: 844 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(
      true,
    );
  } finally {
    await cleanup(page, kit.id);
  }
});

test('palace 3D layout editor saves rooms and doors and supports walking on desktop and mobile', async ({
  page,
}) => {
  test.setTimeout(100000);
  const kit = await create(page, 'examples');
  const source =
    kit.resources.find((r) => r.definition.name === 'Keepsake cabinet') ||
    kit.resources.find((r) => r.definition.fields.some((f) => f.id === 'room'))!;
  try {
    await page.goto(`/studio/sites/${kit.id}/preview/palace`);
    const editor = page.locator('.palace-editor');
    await editor.getByText('Design my palace', { exact: true }).click();
    await editor.getByLabel('Room name', { exact: true }).fill('My quiet gallery');
    await editor.getByText('Doorways from this room', { exact: true }).click();
    await editor.getByLabel('The memory room', { exact: true }).check();
    await editor
      .getByRole('button', { name: 'Place selected memory in this room', exact: true })
      .click();
    await editor.getByLabel('Position x', { exact: true }).fill('2');
    await editor.getByRole('button', { name: 'Undo layout edit', exact: true }).click();
    await expect(editor.getByLabel('Position x', { exact: true })).toHaveValue('0');
    await editor.getByRole('button', { name: 'Redo layout edit', exact: true }).click();
    await expect(editor.getByLabel('Position x', { exact: true })).toHaveValue('2');
    await editor.getByRole('button', { name: 'Save layout draft', exact: true }).click();
    await expect(
      editor.getByRole('button', { name: 'Save layout draft', exact: true }),
    ).toBeDisabled();
    await editor.getByRole('button', { name: 'Undo layout edit', exact: true }).click();
    await expect(
      editor.getByRole('button', { name: 'Save layout draft', exact: true }),
    ).toBeEnabled();
    await editor.getByRole('button', { name: 'Redo layout edit', exact: true }).click();
    await expect(
      editor.getByRole('button', { name: 'Save layout draft', exact: true }),
    ).toBeDisabled();
    const path = `/api/sites/${kit.id}/resources/${source.id}/palace`;
    const saved = await (await page.request.get(path)).json();
    expect(saved.layout.rooms[0].name).toBe('My quiet gallery');
    expect(saved.layout.doors).toContainEqual({ from: 'atrium', to: 'memories' });
    expect(Object.values(saved.layout.placements)[0]).toMatchObject({ x: 2, z: 0 });
    await editor.getByRole('button', { name: 'Publish saved layout', exact: true }).click();
    await page.getByRole('button', { name: 'Step inside ↗', exact: true }).click();
    await page.getByRole('button', { name: 'Walk through rooms', exact: true }).click();
    await expect(page.locator('canvas[aria-label="Walk through memory palace"]')).toBeVisible();
    await page.locator('canvas').focus();
    await page.keyboard.press('w');
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.getByRole('button', { name: 'Forward', exact: true })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(
      true,
    );
    await page.getByRole('button', { name: 'Leave 3D view' }).click();
    await page.reload();
    await page.locator('.palace-editor').getByText('Design my palace', { exact: true }).click();
    await expect(page.getByLabel('Room name', { exact: true })).toHaveValue('My quiet gallery');
  } finally {
    await cleanup(page, kit.id);
  }
});

test('reviewed content transfer installs an isolated private website through the UI', async ({
  page,
}) => {
  test.setTimeout(100000);
  const kit = await create(page),
    copy = 'copy-' + crypto.randomUUID().slice(0, 8);
  try {
    const resource = kit.resources[0].id;
    expect(
      (
        await page.request.post(`/api/admin/sites/${kit.id}/resources/${resource}/records`, {
          headers: { origin },
          data: {
            title: 'Transported writing',
            body: 'Keeps its content, gets a new identity.',
            values: {},
          },
        })
      ).ok(),
    ).toBe(true);
    const pack = await (
      await page.request.get(`/api/admin/sites/${kit.id}/content-package?entries=true`)
    ).json();
    await page.goto('/studio/write');
    await page.getByRole('combobox', { name: 'Document', exact: true }).selectOption(kit.id);
    await page.getByText('More tools', { exact: true }).click();
    await page.getByRole('button', { name: 'Move preview content', exact: true }).click();
    await page.getByLabel('Review a content package', { exact: true }).setInputFiles({
      name: 'content.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(pack)),
    });
    await page.getByLabel('New website ID', { exact: true }).fill(copy);
    await page
      .getByRole('button', { name: 'Install as a new private website', exact: true })
      .click();
    await expect(page.getByRole('status')).toContainText('Restricted document created');
    await page.getByRole('link', { name: 'Review imported website ↗', exact: true }).click();
    await expect(
      page.getByRole('article', { name: 'Transported writing', exact: true }),
    ).toBeVisible();
    const copied = await (await page.request.get(`/api/admin/sites/${copy}/resources`)).json();
    expect(copied.resources[0].id).not.toBe(resource);
    expect(copied.resources[0].read).toBe('workspace');
    expect(
      (await (await page.request.get(`/api/sites/${kit.id}/resources/${resource}`)).json()).total,
    ).toBe(1);
  } finally {
    await cleanup(page, copy);
    await cleanup(page, kit.id);
  }
});

test('opt-in profiles and builder-inside-a-page examples use the ordinary site renderer', async ({
  page,
}) => {
  test.setTimeout(100000);
  const kit = await create(page, 'examples');
  let releaseProfile = () => {};
  try {
    await page.goto(`/studio/sites/${kit.id}/preview/people`);
    await page.getByRole('button', { name: 'My profile', exact: true }).click();
    await page.getByLabel('Display name', { exact: true }).fill('A test profile');
    await page.getByLabel('About me', { exact: true }).fill('Private until I share it.');
    await page.getByLabel('Show my profile to this community', { exact: true }).check();
    await page.getByLabel('Allow mutual matching and opt-in pairing', { exact: true }).check();
    await page.getByRole('button', { name: 'Save my profile', exact: true }).click();
    await expect(
      page.getByRole('button', { name: 'Save my profile', exact: true }),
    ).not.toBeVisible();
    const profileReady = new Promise<void>((resolve) => {
      releaseProfile = resolve;
    });
    await page.route(`**/api/sites/${kit.id}/resources/*/people`, async (route) => {
      if (route.request().method() === 'GET') await profileReady;
      await route.continue();
    });
    await page.reload();
    await expect(page.getByRole('button', { name: 'My profile', exact: true })).toBeDisabled();
    releaseProfile();
    await page.getByRole('button', { name: 'My profile', exact: true }).click();
    await expect(page.getByLabel('Display name', { exact: true })).toHaveValue('A test profile');
    await page.getByRole('button', { name: 'My profile', exact: true }).click();
    await page.goto(`/studio/sites/${kit.id}/preview/workbench`);
    await expect(page.getByRole('button', { name: 'Add entry here', exact: true })).toBeVisible();
    await expect(page.getByRole('combobox', { name: 'Document', exact: true })).toHaveValue(kit.id);
    await page.getByText('More tools', { exact: true }).click();
    await page.getByRole('button', { name: 'Reminders & notifications', exact: true }).click();
    await page.getByText('Connected tool notifications', { exact: true }).click();
    await expect(
      page.getByRole('heading', { name: 'Your connected-tool inbox', exact: true }),
    ).toBeVisible();
    await page.goto(`/studio/sites/${kit.id}/preview/self-hosted-builder`);
    await expect(
      page.getByRole('heading', { name: 'Design your pages', exact: true }),
    ).toBeAttached();
    await page.setViewportSize({ width: 390, height: 844 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(
      true,
    );
  } finally {
    releaseProfile();
    await cleanup(page, kit.id);
  }
});

test('changing a public source to a chat presentation keeps its draft publication controls', async ({
  page,
}) => {
  const kit = await create(page);
  try {
    const r = await page.request.get(`/api/admin/sites/${kit.id}`),
      current = await r.json();
    const block = current.draft.pages[0].blocks.find((b: { kind: string }) => b.kind === 'records');
    block.settings.recordView = 'chat';
    expect(
      (
        await page.request.put(`/api/admin/sites/${kit.id}`, {
          headers: { origin },
          data: { revision: current.revision, definition: current.draft },
        })
      ).ok(),
    ).toBe(true);
    await page.goto(`/studio/sites/${kit.id}/preview/`);
    await page
      .getByRole('textbox', { name: 'Message', exact: true })
      .fill('A message waiting for review');
    await page.getByRole('button', { name: 'Save message draft', exact: true }).click();
    const endpoint = `/api/sites/${kit.id}/resources/${kit.resources[0].id}`;
    await expect(
      page.locator('.entry-drafts').getByRole('button', { name: 'Publish now', exact: true }),
    ).toBeVisible();
    expect((await (await page.request.get(endpoint)).json()).total).toBe(0);
    await page
      .locator('.entry-drafts')
      .getByRole('button', { name: 'Publish now', exact: true })
      .click();
    await expect(
      page.getByRole('article', { name: 'A message waiting for review', exact: true }),
    ).toBeVisible();
    expect((await (await page.request.get(endpoint)).json()).total).toBe(1);
  } finally {
    await cleanup(page, kit.id);
  }
});
