import { test, expect, type APIRequestContext, type Browser } from '@playwright/test';
import { ownerKey } from './support/config';
import { blankSite } from '../lib/site-builder';

test.use({ actionTimeout: 15000 });
const origin = 'http://127.0.0.1:3000';
let cleanupSite = '',
  cleanupSuffix = '';
test.afterEach(async ({ request }) => {
  await request.post('/api/auth/login', { headers: { origin }, data: { key: ownerKey } });
  const team = await request.get('/api/admin/team');
  if (team.ok())
    for (const a of (await team.json()).accounts)
      if (cleanupSuffix && a.username.endsWith('-' + cleanupSuffix))
        await request.post('/api/admin/team/' + a.id, {
          headers: { origin },
          data: { role: 'viewer', active: false },
        });
  if (cleanupSite) {
    const r = await request.get('/api/admin/sites/' + cleanupSite);
    if (r.ok())
      await request.delete(
        `/api/admin/sites/${cleanupSite}?revision=${(await r.json()).revision}`,
        { headers: { origin } },
      );
  }
});
async function invited(owner: APIRequestContext, browser: Browser, username: string, role: string) {
  const r = await owner.post('/api/admin/team/invites', { headers: { origin }, data: { role } });
  expect(r.ok()).toBe(true);
  const invitation = await r.json();
  const context = await browser.newContext(),
    page = await context.newPage();
  await page.goto(invitation.url);
  await page.getByLabel('Username', { exact: true }).fill(username);
  await page.getByLabel('Display name', { exact: true }).fill(username);
  await page.getByLabel('Password', { exact: true }).fill('collaborator-browser-password');
  await page.getByRole('button', { name: 'Create invited account', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('Signed in');
  const profile = await (await page.request.get('/api/accounts/me')).json();
  return { context, page, id: profile.id };
}
test('named readers and editors receive document-specific permissions through Share', async ({
  page,
  browser,
}) => {
  test.setTimeout(120000);
  const suffix = Date.now(),
    id = 'shared-' + suffix;
  cleanupSite = id;
  cleanupSuffix = String(suffix);
  await page.request.post('/api/auth/login', { headers: { origin }, data: { key: ownerKey } });
  await page.request.post('/api/admin/sites', {
    headers: { origin },
    data: blankSite(id, 'Shared room'),
  });
  const editor = await invited(page.request, browser, 'writer-' + suffix, 'viewer');
  const viewer = await invited(page.request, browser, 'reader-' + suffix, 'viewer');
  try {
    await page.goto('/studio/sites?site=' + id + '&tool=pages');
    await page.getByRole('button', { name: 'Share', exact: true }).click();
    const sharing = page.getByRole('dialog', { name: 'Share document' });
    for (const [name, role] of [
      ['writer-' + suffix, 'editor'],
      ['reader-' + suffix, 'viewer'],
    ]) {
      await sharing.getByLabel('Account username').fill(name);
      await sharing.getByRole('combobox', { name: 'Permission', exact: true }).selectOption(role);
      await sharing.getByRole('button', { name: 'Add person', exact: true }).click();
      await expect(sharing.getByLabel('Access for ' + name)).toHaveValue(role);
    }
    await sharing.getByRole('button', { name: 'Close sharing' }).click();
    for (const member of [editor, viewer]) {
      await member.page.goto('/');
      const file = member.page.locator('[data-document-id="' + id + '"]');
      const link = file.getByRole('link', { name: 'Shared room', exact: true });
      await expect(link).toBeVisible();
      await expect(file).toContainText(member === editor ? 'Editor' : 'View only');
      if (member === editor) {
        await link.click();
        await expect(member.page.locator('.editor-mode-content')).toBeVisible();
      } else await expect(link).toHaveAttribute('href', '/sites/' + id);
    }
    await editor.page.goto('/studio/sites?site=' + id + '&tool=appearance');
    await editor.page.getByLabel('Apply saved theme').selectOption('preset:paper');
    await expect
      .poll(
        async () =>
          (await (await page.request.get('/api/admin/sites/' + id)).json()).draft.theme.background,
      )
      .toBe('#f7f3ec');
    const documentLink = '/sites/' + id + '/';
    await viewer.page.goto(documentLink);
    await expect(viewer.page.getByText('A new space, ready to become something.')).toBeVisible();
    await editor.page.goto(documentLink);
    await expect(
      editor.page.getByRole('link', { name: 'Edit content', exact: true }),
    ).toBeVisible();
    await expect(viewer.page.getByRole('link', { name: 'Edit content', exact: true })).toHaveCount(
      0,
    );
    await viewer.page.goto('/studio/sites?site=' + id + '&tool=content');
    await expect(
      viewer.page.getByText('You have view-only access.', { exact: true }),
    ).toBeVisible();
    const saved = await (await viewer.page.request.get('/api/admin/sites/' + id)).json();
    expect(
      (
        await viewer.page.request.put('/api/admin/sites/' + id, {
          headers: { origin },
          data: { revision: saved.revision, definition: saved.draft },
        })
      ).status(),
    ).toBe(403);
    expect(
      (
        await editor.page.request.put(`/api/admin/sites/${id}/sharing`, {
          headers: { origin },
          data: { visibility: 'public' },
        })
      ).status(),
    ).toBe(403);
    await page.getByRole('button', { name: 'Share', exact: true }).click();
    const permission = sharing.getByLabel('Access for reader-' + suffix);
    await permission.selectOption('remove');
    await expect(permission).toHaveCount(0);
    await viewer.page.goto(documentLink);
    await expect(viewer.page.getByText('A new space, ready to become something.')).toHaveCount(0);
    expect((await viewer.page.request.get('/api/sites/' + id)).status()).toBe(404);
    await viewer.page.goto('/studio/themes');
    await expect(viewer.page.getByRole('status')).toContainText('Workspace owners');
    await expect(viewer.page.getByRole('button', { name: 'Save theme' })).toHaveCount(0);
  } finally {
    await editor.context.close();
    await viewer.context.close();
  }
});
