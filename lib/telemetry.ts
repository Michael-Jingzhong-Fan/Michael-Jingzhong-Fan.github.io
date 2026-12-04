import { z } from 'zod';

export const telemetryBucketMs = 300_000;
export const latencyBounds = [50, 100, 250, 500, 1000, 2500, 5000, 10000] as const;
export const telemetryViews = ['explorer', 'map', 'metrics', 'issues'] as const;
export const telemetryLayouts = ['map-first', 'operations', 'customer-impact'] as const;
const id = z
  .string()
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
  .min(1)
  .max(60);
const text = (max: number) =>
  z
    .string()
    .min(1)
    .refine((v) => Array.from(v).length <= max)
    .refine((v) => !!v.trim() && !/[\u0000-\u001f\u007f-\u009f]/.test(v));
const named = z.strictObject({ id, name: text(100) });
export const telemetryConfigSchema = z
  .strictObject({
    locations: z
      .array(
        z.strictObject({
          id,
          name: text(100),
          parentId: id.nullable(),
          latitude: z.number().min(-85).max(85),
          longitude: z.number().min(-180).max(180),
        }),
      )
      .min(1)
      .max(250),
    cdns: z.array(named).min(1).max(20),
    services: z.array(named).min(1).max(30),
    cohorts: z.array(named).min(1).max(20),
    population: z
      .array(
        z.strictObject({
          locationId: id,
          cohortId: id,
          customers: z.number().int().min(0).max(1_000_000_000),
        }),
      )
      .max(1000),
    thresholds: z.strictObject({
      warningErrorRate: z.number().min(0).max(1),
      criticalErrorRate: z.number().min(0).max(1),
      warningLatencyMs: z.number().min(1).max(10000),
      criticalLatencyMs: z.number().min(1).max(10000),
    }),
  })
  .superRefine((v, ctx) => {
    const problem = (message: string) => ctx.addIssue({ code: 'custom', message });
    for (const list of [v.locations, v.cdns, v.services, v.cohorts])
      if (new Set(list.map((x) => x.id)).size !== list.length)
        problem('Use distinct identities in each directory');
    const locations = new Map(v.locations.map((x) => [x.id, x]));
    for (const node of v.locations) {
      const seen = new Set<string>();
      let current: typeof node | undefined = node;
      while (current) {
        if (seen.has(current.id) || seen.size >= 6) {
          problem('Location hierarchies must be acyclic and at most six levels deep');
          break;
        }
        seen.add(current.id);
        if (current.parentId && !locations.has(current.parentId)) {
          problem('Choose an existing parent location');
          break;
        }
        current = current.parentId ? locations.get(current.parentId) : undefined;
      }
    }
    const populations = new Set<string>();
    for (const p of v.population) {
      const key = p.locationId + ':' + p.cohortId;
      if (
        !locations.has(p.locationId) ||
        v.locations.some((x) => x.parentId === p.locationId) ||
        !v.cohorts.some((x) => x.id === p.cohortId) ||
        populations.has(key)
      )
        problem('Customer counts need distinct cohort/leaf-location pairs');
      populations.add(key);
    }
    if (
      v.thresholds.warningErrorRate > v.thresholds.criticalErrorRate ||
      v.thresholds.warningLatencyMs > v.thresholds.criticalLatencyMs
    )
      problem('Warning thresholds cannot exceed critical thresholds');
  });
export type TelemetryConfig = z.infer<typeof telemetryConfigSchema>;
const counter = z.number().int().min(0).max(10_000_000);
const external = z.string().regex(/^[a-zA-Z0-9._:/-]{1,160}$/);
export const telemetrySampleSchema = z
  .strictObject({
    id: external,
    reporter: id,
    revision: z.number().int().min(1).max(1_000_000_000),
    start: z.iso
      .datetime({ offset: true })
      .refine(
        (v) => Date.parse(v) % telemetryBucketMs === 0 && !/\.\d*[1-9]\d*(?:Z|[+-])/.test(v),
        'Use aligned, complete five-minute buckets',
      ),
    audienceId: id,
    edgeId: id,
    cdnId: id,
    serviceId: id,
    cohortId: id,
    requests: counter,
    errors: counter,
    cacheHits: counter,
    bytes: z.number().int().min(0).max(1_000_000_000_000),
    latencyMsTotal: z.number().min(0).max(1_000_000_000_000),
    latencyBuckets: z.array(counter).length(9),
    issues: z
      .array(
        z.strictObject({
          code: external,
          title: text(160),
          count: counter.refine((n) => n > 0),
          severity: z.enum(['warning', 'critical']),
          url: z
            .url()
            .max(2000)
            .refine((raw) => {
              let u: URL;
              try {
                u = new URL(raw);
              } catch {
                return false;
              }
              return (
                u.protocol === 'https:' &&
                !u.username &&
                !u.password &&
                !/[\s\u0000-\u0020\u007f-\u009f]/.test(raw)
              );
            })
            .optional(),
        }),
      )
      .max(8),
    synthetic: z.boolean().default(false),
  })
  .superRefine((v, ctx) => {
    const count = v.latencyBuckets.reduce((a, b) => a + b, 0);
    if (
      v.errors > v.requests ||
      v.cacheHits > v.requests ||
      count > v.requests ||
      v.issues.reduce((a, b) => a + b.count, 0) > v.errors ||
      new Set(v.issues.map((x) => x.code)).size !== v.issues.length ||
      (!count && v.latencyMsTotal !== 0) ||
      (!v.requests && v.bytes !== 0)
    )
      ctx.addIssue({
        code: 'custom',
        message: 'Counters, histogram observations and classified errors must agree',
      });
  });
export type TelemetrySample = z.infer<typeof telemetrySampleSchema>;
export const telemetryBatchSchema = z.strictObject({
  samples: z.array(telemetrySampleSchema).min(1).max(200),
});
export const telemetryResponseSchema = z.strictObject({
  config: telemetryConfigSchema,
  revision: z.number().int().nonnegative(),
  samples: z.array(telemetrySampleSchema).max(5000),
  start: z.iso.datetime({ offset: true }),
  end: z.iso.datetime({ offset: true }),
  generatedAt: z.iso.datetime({ offset: true }),
  updatedAt: z.iso.datetime({ offset: true }).nullable(),
  canEdit: z.boolean(),
  integrationEnabled: z.boolean(),
});
export type TelemetryDataset = z.infer<typeof telemetryResponseSchema>;
export type TelemetryQuery = {
  region: string;
  axis: 'audience' | 'edge';
  cdn: string;
  service: string;
  cohort: string;
  minutes: number;
  examples: boolean;
  metric: 'errors' | 'requests' | 'customers' | 'exposure';
};
export const emptyTelemetryQuery: TelemetryQuery = {
  region: '',
  axis: 'audience',
  cdn: '',
  service: '',
  cohort: '',
  minutes: 60,
  examples: false,
  metric: 'errors',
};

const geography = new WeakMap<TelemetryConfig, Map<string, TelemetryConfig['locations']>>();
export function locationTrail(config: TelemetryConfig, id: string) {
  let index = geography.get(config);
  if (!index) {
    index = new Map();
    const nodes = new Map(config.locations.map((n) => [n.id, n]));
    for (const node of config.locations) {
      const trail: TelemetryConfig['locations'] = [],
        seen = new Set<string>();
      let current: typeof node | undefined = node;
      while (current && !seen.has(current.id)) {
        trail.unshift(current);
        seen.add(current.id);
        current = current.parentId ? nodes.get(current.parentId) : undefined;
      }
      index.set(node.id, trail);
    }
    geography.set(config, index);
  }
  return index.get(id) || [];
}
export function within(config: TelemetryConfig, location: string, region: string) {
  return !region || locationTrail(config, location).some((x) => x.id === region);
}
export function validTelemetryQuery(
  raw: Partial<TelemetryQuery>,
  config?: TelemetryConfig,
): TelemetryQuery {
  const q = { ...emptyTelemetryQuery, ...raw };
  if (![15, 60, 360, 1440, 10080].includes(q.minutes)) q.minutes = 60;
  if (!['audience', 'edge'].includes(q.axis)) q.axis = 'audience';
  if (!['errors', 'requests', 'customers', 'exposure'].includes(q.metric)) q.metric = 'errors';
  if (q.axis === 'edge' && ['customers', 'exposure'].includes(q.metric)) q.metric = 'errors';
  if (config)
    for (const [key, values] of [
      ['region', config.locations],
      ['cdn', config.cdns],
      ['service', config.services],
      ['cohort', config.cohorts],
    ] as const)
      if (!values.some((x) => x.id === q[key])) q[key] = '';
  return q;
}
export function selectTelemetry(data: TelemetryDataset, q: TelemetryQuery, ignoreCdn = false) {
  return data.samples.filter(
    (s) =>
      s.synthetic === q.examples &&
      (!q.cdn || ignoreCdn || s.cdnId === q.cdn) &&
      (!q.service || s.serviceId === q.service) &&
      (!q.cohort || s.cohortId === q.cohort) &&
      within(data.config, q.axis === 'audience' ? s.audienceId : s.edgeId, q.region),
  );
}
export function sumTelemetry(samples: TelemetrySample[]) {
  const result = {
    requests: 0,
    errors: 0,
    cacheHits: 0,
    bytes: 0,
    latencyMsTotal: 0,
    latencyBuckets: Array<number>(9).fill(0),
    latest: 0,
    intervals: new Set<string>(),
  };
  for (const s of samples) {
    result.requests += s.requests;
    result.errors += s.errors;
    result.cacheHits += s.cacheHits;
    result.bytes += s.bytes;
    result.latencyMsTotal += s.latencyMsTotal;
    s.latencyBuckets.forEach((n, i) => (result.latencyBuckets[i] += n));
    result.latest = Math.max(result.latest, Date.parse(s.start) + telemetryBucketMs);
    result.intervals.add(s.start);
  }
  const observations = result.latencyBuckets.reduce((a, b) => a + b, 0);
  const rank = Math.ceil(observations * 0.95);
  let count = 0,
    percentile = -1;
  if (observations) percentile = result.latencyBuckets.findIndex((n) => (count += n) >= rank);
  return {
    ...result,
    observations,
    errorRate: result.requests ? result.errors / result.requests : null,
    cacheRate: result.requests ? result.cacheHits / result.requests : null,
    averageLatencyMs: observations ? result.latencyMsTotal / observations : null,
    p95UpperMs:
      percentile >= 0 && percentile < latencyBounds.length ? latencyBounds[percentile] : null,
    p95Overflow: percentile === 8,
  };
}
export function telemetrySummary(
  data: TelemetryDataset,
  q: TelemetryQuery,
  now = Date.parse(data.generatedAt),
) {
  const selected = selectTelemetry(data, q),
    totals = sumTelemetry(selected);
  const observed = new Set(selected.map((s) => s.audienceId + ':' + s.cohortId));
  const base = selectTelemetry(data, q, true),
    cells = new Map<string, { requests: number; errors: number }>();
  for (const s of base) {
    const key = s.audienceId + ':' + s.cohortId,
      v = cells.get(key) || { requests: 0, errors: 0 };
    v.requests += s.requests;
    if (!q.cdn || s.cdnId === q.cdn) v.errors += s.errors;
    cells.set(key, v);
  }
  let customers = 0,
    coveredCustomers = 0,
    exposure = 0;
  for (const p of data.config.population) {
    if (
      (q.cohort && p.cohortId !== q.cohort) ||
      (q.axis === 'audience' && !within(data.config, p.locationId, q.region))
    )
      continue;
    customers += p.customers;
    const cell = cells.get(p.locationId + ':' + p.cohortId);
    if (cell?.requests && (!q.cdn || observed.has(p.locationId + ':' + p.cohortId))) {
      coveredCustomers += p.customers;
      exposure += (p.customers * cell.errors) / cell.requests;
    }
  }
  const { thresholds: t } = data.config;
  const latency = totals.p95Overflow ? Infinity : totals.p95UpperMs || 0;
  const status = !selected.length
    ? 'no-data'
    : !totals.requests
      ? 'no-traffic'
      : (totals.errorRate! > 0 && totals.errorRate! >= t.criticalErrorRate) ||
          latency >= t.criticalLatencyMs
        ? 'critical'
        : (totals.errorRate! > 0 && totals.errorRate! >= t.warningErrorRate) ||
            latency >= t.warningLatencyMs
          ? 'warning'
          : 'healthy';
  return {
    ...totals,
    status,
    samples: selected.length,
    stale: !!totals.latest && now - totals.latest > 2 * telemetryBucketMs,
    customers,
    coveredCustomers,
    customerCoverage: q.axis === 'audience' && customers ? coveredCustomers / customers : null,
    customerExposure:
      q.axis === 'audience' && coveredCustomers ? exposure / coveredCustomers : null,
  };
}
export function telemetrySeries(data: TelemetryDataset, q: TelemetryQuery) {
  const start = Date.parse(data.start),
    end = Date.parse(data.end),
    step = Math.max(
      telemetryBucketMs,
      Math.ceil((end - start) / (120 * telemetryBucketMs)) * telemetryBucketMs,
    );
  const groups = new Map<number, TelemetrySample[]>();
  for (const s of selectTelemetry(data, q)) {
    const at = start + Math.floor((Date.parse(s.start) - start) / step) * step;
    const group = groups.get(at) || [];
    group.push(s);
    groups.set(at, group);
  }
  return Array.from({ length: Math.max(0, Math.ceil((end - start) / step)) }, (_, i) => {
    const at = start + i * step,
      rows = groups.get(at);
    return { at, value: rows ? sumTelemetry(rows) : null };
  });
}
export function telemetryIssues(data: TelemetryDataset, q: TelemetryQuery) {
  const found = new Map<
    string,
    {
      key: string;
      code: string;
      title: string;
      count: number;
      severity: 'warning' | 'critical';
      cdnId: string;
      serviceId: string;
      locations: Set<string>;
      first: number;
      last: number;
      url?: string;
    }
  >();
  for (const s of selectTelemetry(data, q)) {
    const unknown = s.errors - s.issues.reduce((a, b) => a + b.count, 0);
    const issues = [
      ...s.issues,
      ...(unknown
        ? [
            {
              code: 'unclassified',
              title: 'Unclassified errors',
              count: unknown,
              severity: 'warning' as const,
            },
          ]
        : []),
    ];
    for (const [index, issue] of issues.entries()) {
      const key = [
        s.cdnId,
        s.serviceId,
        issue.code,
        index < s.issues.length ? 'reported' : 'residual',
      ].join(':');
      let row = found.get(key);
      if (!row) {
        row = {
          ...issue,
          key,
          count: 0,
          cdnId: s.cdnId,
          serviceId: s.serviceId,
          locations: new Set(),
          first: Infinity,
          last: 0,
        };
        found.set(key, row);
      }
      row.count += issue.count;
      if (issue.severity === 'critical') row.severity = 'critical';
      row.locations.add(s.audienceId);
      row.first = Math.min(row.first, Date.parse(s.start));
      row.last = Math.max(row.last, Date.parse(s.start) + telemetryBucketMs);
    }
  }
  return [...found.values()].sort((a, b) => b.count - a.count || a.key.localeCompare(b.key));
}
export function validateTelemetryReferences(config: TelemetryConfig, samples: TelemetrySample[]) {
  for (const s of samples)
    if (
      !config.locations.some((x) => x.id === s.audienceId) ||
      !config.locations.some((x) => x.id === s.edgeId) ||
      !config.cdns.some((x) => x.id === s.cdnId) ||
      !config.services.some((x) => x.id === s.serviceId) ||
      !config.cohorts.some((x) => x.id === s.cohortId)
    )
      throw Error(
        'Measurements must reference this source’s configured locations, CDNs, services and customer groups',
      );
}
