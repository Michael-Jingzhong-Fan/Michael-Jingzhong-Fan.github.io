import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { ownerKey } from './support/config';
import { blankSite, newBlock, type SiteDefinition } from '../lib/site-builder';
import { buildBlogKit } from '../lib/blog-kits';
const origin = 'http://127.0.0.1:3000';
async function login(page: Page) {
  expect(
    (
      await page.request.post('/api/auth/login', { headers: { origin }, data: { key: ownerKey } })
    ).ok(),
  ).toBe(true);
}
async function remove(page: Page, id: string) {
  const r = await page.request.get('/api/admin/sites/' + id);
  if (r.ok())
    await page.request.delete(`/api/admin/sites/${id}?revision=${(await r.json()).revision}`, {
      headers: { origin },
    });
}
async function create(page: Page, site: SiteDefinition) {
  const result = await page.request.post('/api/admin/sites', { headers: { origin }, data: site });
  expect(result.ok(), await result.text()).toBe(true);
}

test('world, sub-region, provider and customer navigation is shared, reversible and mobile-friendly', async ({
  page,
}, info) => {
  test.setTimeout(90000);
  await login(page);
  const site = blankSite('telemetry-demo-' + crypto.randomUUID().slice(0, 8), 'Delivery example');
  site.pages[0].blocks = [{ ...newBlock('telemetry'), title: 'Delivery example' }];
  await create(page, site);
  try {
    await page.goto(`/studio/sites/${site.id}/preview`);
    const explorer = page.locator('.telemetry');
    await expect(explorer.getByText('Illustrative data.', { exact: true })).toBeVisible();
    const regions = explorer.getByLabel('Regions and sub-regions');
    await regions.getByRole('button', { name: /^Europe/ }).click();
    await regions.getByRole('button', { name: /^United Kingdom/ }).click();
    await regions.getByRole('button', { name: /^London/ }).click();
    await explorer.getByRole('button', { name: /^Example CDN A/ }).click();
    await expect(
      explorer.getByRole('heading', { name: 'Observed issues · Example CDN A' }),
    ).toBeVisible();
    await expect(explorer.getByText('Origin connection timed out', { exact: true })).toBeVisible();
    await explorer.screenshot({ path: info.outputPath('telemetry-desktop.png') });
    expect(
      (
        await new AxeBuilder({ page })
          .include('.telemetry')
          .withTags(['wcag2a', 'wcag2aa'])
          .analyze()
      ).violations,
    ).toEqual([]);
    await expect(explorer.getByRole('combobox', { name: 'CDN', exact: true })).toHaveValue('cdn-a');
    await page.goBack();
    await expect(explorer.getByRole('combobox', { name: 'CDN', exact: true })).toHaveValue('');
    await expect(explorer.getByLabel('Telemetry location')).toContainText('London');
    await explorer.getByRole('button', { name: /^Business/ }).click();
    await expect(
      explorer.getByRole('combobox', { name: 'Customer group', exact: true }),
    ).toHaveValue('business');
    await explorer.getByRole('button', { name: 'Reset filters', exact: true }).click();
    await regions.getByRole('button', { name: /^Africa/ }).click();
    await regions.getByRole('button', { name: /^South Africa/ }).click();
    await expect(explorer.locator('.telemetry-status')).toContainText('No measurements');
    await expect(explorer.locator('.telemetry-status')).toContainText('0 reported requests');
    await explorer.getByRole('combobox', { name: 'Locate by', exact: true }).selectOption('edge');
    await regions.getByRole('button', { name: /^Europe/ }).click();
    await regions.getByRole('button', { name: /^Germany/ }).click();
    const issue = explorer
      .locator('.telemetry-issues li')
      .filter({ hasText: 'Origin connection timed out' });
    await issue.getByText('Locations and evidence', { exact: true }).click();
    await issue.getByRole('button', { name: 'London', exact: true }).click();
    await expect(explorer.getByRole('combobox', { name: 'Locate by', exact: true })).toHaveValue(
      'audience',
    );
    await expect(explorer.getByLabel('Telemetry location')).toContainText('London');

    await explorer.getByRole('button', { name: 'Reset filters', exact: true }).click();
    await explorer
      .getByRole('combobox', { name: 'Map measure', exact: true })
      .selectOption('customers');
    await expect(explorer.locator('.measure-customers')).toHaveCount(6);
    await explorer.getByRole('combobox', { name: 'Locate by', exact: true }).selectOption('edge');
    await expect(explorer.getByRole('combobox', { name: 'Map measure', exact: true })).toHaveValue(
      'errors',
    );
    await expect(
      explorer
        .getByRole('combobox', { name: 'Map measure', exact: true })
        .getByRole('option', { name: 'Configured customer distribution' }),
    ).toHaveJSProperty('disabled', true);
    await page.setViewportSize({ width: 390, height: 844 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    await explorer.getByRole('button', { name: 'Reset filters', exact: true }).click();
    const europe = explorer.getByRole('button', { name: /^Explore Europe:/ });
    await europe.focus();
    await page.keyboard.press('Enter');
    await expect(explorer.getByLabel('Telemetry location')).toContainText('Europe');
    await explorer.screenshot({ path: info.outputPath('telemetry-mobile.png') });
  } finally {
    await remove(page, site.id);
  }
});

test('source setup, reviewed import, persistent configuration and smaller widgets use the same contract', async ({
  page,
}, info) => {
  test.setTimeout(120000);
  await login(page);
  const kit = buildBlogKit(
    'telemetry-live-' + crypto.randomUUID().slice(0, 8),
    'Our delivery',
    'edge-observatory',
  );
  const source = kit.resources[0].id;
  kit.site.pages[0].blocks = [
    {
      ...newBlock('telemetry'),
      title: 'Delivery map',
      settings: { resourceId: source, telemetryView: 'map' },
    },
    {
      ...newBlock('telemetry'),
      title: 'Delivery metrics',
      settings: { resourceId: source, telemetryView: 'metrics' },
    },
    {
      ...newBlock('telemetry'),
      title: 'Delivery issues',
      settings: { resourceId: source, telemetryView: 'issues' },
    },
  ];
  const created = await page.request.post('/api/admin/site-kits', {
    headers: { origin },
    data: kit,
  });
  expect(created.ok(), await created.text()).toBe(true);
  try {
    await page.goto(`/studio/sites?site=${kit.site.id}&tool=data&source=${source}`);
    await page
      .getByRole('button', { name: 'Configure regions and customers', exact: true })
      .click();
    const config = page.getByRole('dialog', { name: 'Configure delivery telemetry' });
    await config
      .getByRole('combobox', { name: 'Location to edit', exact: true })
      .selectOption('london');
    await config.getByLabel('Location name', { exact: true }).fill('London delivery');
    await config
      .getByRole('combobox', { name: 'Customer location', exact: true })
      .selectOption('london');
    await config.getByLabel('Configured customers', { exact: true }).fill('1200');
    await config.getByRole('button', { name: 'Save telemetry configuration', exact: true }).click();
    await expect(config).toHaveCount(0);
    await page.getByRole('button', { name: 'Import aggregate measurements', exact: true }).click();
    const importer = page.getByRole('dialog', { name: 'Import telemetry measurements' });
    await importer
      .getByRole('button', { name: 'Use two clearly marked example measurements', exact: true })
      .click();
    await importer.getByRole('button', { name: 'Review measurements', exact: true }).click();
    await expect(importer).toContainText('2 aggregate cells');
    await importer
      .getByRole('button', { name: 'Import reviewed measurements', exact: true })
      .click();
    await expect(importer).toHaveCount(0);
    let reads = 0;
    page.on('request', (request) => {
      if (request.url().includes(`/resources/${source}/telemetry?`)) reads++;
    });
    await page.goto(`/studio/sites/${kit.site.id}/preview`);
    const map = page.locator('.telemetry-view-map'),
      metrics = page.locator('.telemetry-view-metrics'),
      issues = page.locator('.telemetry-view-issues');
    await expect(map.locator('.telemetry-status')).toContainText('No measurements');
    await expect(metrics.locator('.telemetry-status')).toContainText('No measurements');
    expect(reads).toBe(1);
    await map.getByLabel('View illustrative measurements instead of live measurements').check();
    await expect(metrics.locator('.telemetry-status')).not.toContainText('No measurements');
    await map
      .getByLabel('Regions and sub-regions')
      .getByRole('button', { name: /^Europe/ })
      .click();
    await map
      .getByLabel('Regions and sub-regions')
      .getByRole('button', { name: /^United Kingdom/ })
      .click();
    await map
      .getByLabel('Regions and sub-regions')
      .getByRole('button', { name: /^London delivery/ })
      .click();
    await expect(issues.getByLabel('Telemetry location')).toContainText('London delivery');
    await page.reload();
    await expect(map.getByLabel('Telemetry location')).toContainText('London delivery');
    await expect(
      metrics.getByLabel('View illustrative measurements instead of live measurements'),
    ).toBeChecked();
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.screenshot({ path: info.outputPath('telemetry-widgets.png'), fullPage: true });
    await page.route(`**/api/sites/${kit.site.id}/resources/${source}/telemetry?*`, (route) =>
      route.fulfill({ status: 503, json: { error: 'Test adapter is unavailable' } }),
    );
    await map.getByRole('button', { name: 'Refresh telemetry', exact: true }).click();
    await expect(map.getByRole('alert')).toContainText('Test adapter is unavailable');
    await expect(map.getByRole('alert')).toContainText('last successful snapshot');
    await page.reload();
    await expect(map.getByRole('alert')).toContainText('Test adapter is unavailable');
    await expect(map.getByText('Illustrative data.', { exact: true })).toHaveCount(0);
    await expect(map.locator('.telemetry-map')).toHaveCount(0);
  } finally {
    await remove(page, kit.site.id);
  }
});
