import { test } from 'node:test';
import assert from 'node:assert/strict';
import fixture from './fixtures/telemetry-contracts.json';
import { defaultTelemetryConfig, telemetryDemo } from '../lib/telemetry-demo';
import {
  emptyTelemetryQuery,
  telemetrySampleSchema,
  telemetryConfigSchema,
  telemetryResponseSchema,
  telemetrySummary,
  telemetrySeries,
  telemetryIssues,
  sumTelemetry,
  validTelemetryQuery,
  locationTrail,
  validateTelemetryReferences,
  type TelemetrySample,
  type TelemetryDataset,
} from '../lib/telemetry';
import { buildBlogKit } from '../lib/blog-kits';
import { resourceDefinition, validateRecord } from '../lib/records';
import { contentPackageSchema, rewriteContentPackage } from '../lib/content-package';
const sample = telemetrySampleSchema.parse(fixture.sample);
function data(samples: TelemetrySample[]): TelemetryDataset {
  return {
    ...telemetryDemo(Date.parse(fixture.now)),
    samples,
    start: '2026-12-04T12:00:00Z',
    end: '2026-12-04T13:00:00Z',
    config: {
      ...defaultTelemetryConfig(),
      population: [
        { locationId: 'london', cohortId: 'personal', customers: 100 },
        { locationId: 'south-africa', cohortId: 'personal', customers: 900 },
      ],
    },
  };
}
for (const c of fixture.cases)
  test('shared aggregate contract: ' + c.name, () =>
    assert.equal(
      telemetrySampleSchema.safeParse({ ...fixture.sample, ...c.patch }).success,
      c.valid,
    ),
  );
test('location hierarchy is acyclic, stable and disjoint at customer leaves', () => {
  const config = defaultTelemetryConfig();
  assert.deepEqual(
    locationTrail(config, 'london').map((n) => n.id),
    ['europe', 'united-kingdom', 'london'],
  );
  config.locations.find((n) => n.id === 'europe')!.parentId = 'london';
  assert.equal(telemetryConfigSchema.safeParse(config).success, false);
  const invalid = defaultTelemetryConfig();
  invalid.population = [{ locationId: 'europe', cohortId: 'personal', customers: 100 }];
  assert.equal(telemetryConfigSchema.safeParse(invalid).success, false);
  invalid.population = [
    { locationId: 'london', cohortId: 'personal', customers: 100 },
    { locationId: 'london', cohortId: 'personal', customers: 100 },
  ];
  assert.equal(telemetryConfigSchema.safeParse(invalid).success, false);
  assert.throws(() =>
    validateTelemetryReferences(defaultTelemetryConfig(), [{ ...sample, cdnId: 'unknown' }]),
  );
});
test('counter rates are weighted and histogram percentiles are merged, not averaged', () => {
  const a = {
    ...sample,
    requests: 100,
    errors: 10,
    latencyMsTotal: 10000,
    latencyBuckets: [0, 100, 0, 0, 0, 0, 0, 0, 0],
  };
  const b = {
    ...sample,
    requests: 900,
    errors: 0,
    latencyMsTotal: 270000,
    latencyBuckets: [0, 0, 0, 900, 0, 0, 0, 0, 0],
  };
  const result = sumTelemetry([a, b]);
  assert.equal(result.errorRate, 0.01);
  assert.equal(result.p95UpperMs, 500);
  assert.equal(result.averageLatencyMs, 280);
  assert.equal(
    sumTelemetry([{ ...a, latencyBuckets: [0, 0, 0, 0, 0, 0, 0, 0, 100] }]).p95Overflow,
    true,
  );
});
test('customer geography differs from edge geography; provider impact uses all-provider traffic', () => {
  const d = data([
    sample,
    { ...sample, id: 'b', cdnId: 'cdn-b', requests: 900, errors: 0, issues: [] },
  ]);
  const q = { ...emptyTelemetryQuery, region: 'london', cdn: 'cdn-a' };
  const s = telemetrySummary(d, q);
  assert.equal(s.errorRate, 0.1);
  assert.equal(s.customerExposure, 0.01);
  assert.equal(s.customerCoverage, 1);
  const global = telemetrySummary(d, { ...q, region: '' });
  assert.equal(global.customerCoverage, 0.1);
  assert.equal(global.customers, 1000);
  assert.equal(telemetrySummary(d, { ...q, axis: 'edge' }).requests, 0);
  assert.equal(telemetrySummary(d, { ...q, axis: 'edge', region: 'germany' }).requests, 100);
  assert.equal(
    telemetrySummary(d, { ...q, axis: 'edge', region: 'germany' }).customerExposure,
    null,
  );
  assert.equal(
    telemetrySummary(d, { ...q, axis: 'edge', region: 'germany' }).customerCoverage,
    null,
  );
  d.config.cdns.push({ id: 'missing', name: 'Missing provider' });
  const missing = telemetrySummary(d, { ...q, cdn: 'missing' });
  assert.equal(missing.status, 'no-data');
  assert.equal(missing.customerExposure, null);
  assert.equal(missing.customerCoverage, 0);
});
test('unknown and stale traffic never become an availability confirmation; examples stay separate', () => {
  const d = data([sample]);
  const q = { ...emptyTelemetryQuery, region: 'london' };
  assert.equal(telemetrySummary(d, q).stale, true);
  assert.equal(telemetrySummary(d, { ...q, region: 'south-africa' }).status, 'no-data');
  const zero = telemetrySampleSchema.parse({
    ...sample,
    requests: 0,
    errors: 0,
    cacheHits: 0,
    bytes: 0,
    latencyMsTotal: 0,
    latencyBuckets: Array(9).fill(0),
    issues: [],
  });
  assert.equal(telemetrySummary(data([zero]), q).status, 'no-traffic');
  assert.equal(telemetrySummary(data([{ ...sample, synthetic: true }]), q).status, 'no-data');
  assert.equal(
    telemetrySummary(data([{ ...sample, synthetic: true }]), { ...q, examples: true }).requests,
    100,
  );
  const points = telemetrySeries(d, q);
  assert.equal(points.length, 12);
  assert.equal(points[0].value!.requests, 100);
  assert.equal(points[1].value, null);
  assert.equal(telemetrySeries({ ...d, start: '2026-11-27T13:00:00Z' }, q).length <= 120, true);
  const issues = telemetryIssues(d, q);
  assert.equal(
    issues.reduce((n, i) => n + i.count, 0),
    10,
  );
  assert.equal(issues.find((i) => i.code === 'unclassified')?.count, 2);
});
test('queries are bounded and location/filter identities are validated', () => {
  const q = validTelemetryQuery(
    {
      ...emptyTelemetryQuery,
      region: 'garbage',
      cdn: 'unknown',
      minutes: 999,
      metric: 'customers',
      axis: 'edge',
    },
    defaultTelemetryConfig(),
  );
  assert.equal(q.minutes, 60);
  assert.equal(q.region, '');
  assert.equal(q.cdn, '');
  assert.equal(q.metric, 'errors');
  assert.equal(telemetryResponseSchema.safeParse(telemetryDemo()).success, true);
});
test('telemetry is atomic, private and portable without copying operational history', () => {
  const kit = buildBlogKit('observatory-test', 'Our network', 'edge-observatory');
  assert.equal(kit.resources[0].definition.telemetry, true);
  assert.equal(kit.resources[0].definition.read, 'workspace');
  assert.equal(kit.site.pages[0].blocks[1].kind, 'telemetry');
  assert.equal(
    resourceDefinition.safeParse({ ...kit.resources[0].definition, read: 'public' }).success,
    false,
  );
  assert.throws(() =>
    validateRecord(kit.resources[0].definition, { title: 'bad', body: '', values: {} }),
  );
  const pack = contentPackageSchema.parse({
    format: 'in-between-content',
    schemaVersion: 1,
    ...kit,
    resources: kit.resources.map((r) => ({
      ...r,
      records: [],
      recordIds: [],
      telemetryConfig: defaultTelemetryConfig(),
    })),
    links: [],
    palaces: [],
    assets: [],
  });
  const replacement = crypto.randomUUID();
  const copied = rewriteContentPackage(pack, 'independent-copy', {
    [kit.resources[0].id]: replacement,
  }) as { resources: { id: string; telemetryConfig: unknown }[] };
  assert.equal(copied.resources[0].id, replacement);
  assert.deepEqual(copied.resources[0].telemetryConfig, defaultTelemetryConfig());
});

test('reviewed format changes inherit presentation without copying data bindings or example mode', async () => {
  const { blankSite, newBlock } = await import('../lib/site-builder');
  const { duplicatePage, reviewFormats, changedFormat } = await import('../lib/page-formats');
  const before = blankSite('observatory-format', 'Formats');
  before.pages[0].blocks = [newBlock('telemetry')];
  before.pages.push(duplicatePage(before, before.pages[0]));
  const source = crypto.randomUUID();
  before.pages[1].blocks[0].settings = { resourceId: source, telemetryDemo: false };
  const content = structuredClone(before);
  content.pages[0].blocks[0].settings.telemetryDemo = false;
  assert.deepEqual(changedFormat(before.pages[0], content.pages[0]), []);
  const next = structuredClone(before);
  next.pages[0].blocks[0].settings.telemetryLayout = 'operations';
  next.pages[0].blocks[0].settings.telemetryView = 'issues';
  const review = reviewFormats(before, next);
  assert.equal(review.impacts.length, 1);
  const inherited = review.site.pages[1].blocks[0].settings;
  assert.equal(inherited.telemetryLayout, 'operations');
  assert.equal(inherited.telemetryView, 'issues');
  assert.equal(inherited.resourceId, source);
  assert.equal(inherited.telemetryDemo, false);
});
