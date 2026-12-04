import defaults from './telemetry-defaults.json';
import {
  telemetryConfigSchema,
  telemetryBucketMs,
  type TelemetryDataset,
  type TelemetrySample,
} from './telemetry';
export const defaultTelemetryConfig = () => telemetryConfigSchema.parse(structuredClone(defaults));
/** Local illustrative data, never used as a fallback for a connected source's failed request. */
export function telemetryDemo(now = Date.now()): TelemetryDataset {
  const end = Math.floor(now / telemetryBucketMs) * telemetryBucketMs,
    config = defaultTelemetryConfig();
  const regions = [
    'london',
    'manchester',
    'germany',
    'us-east',
    'us-west',
    'japan',
    'india',
    'brazil',
    'south-africa',
  ];
  config.population = regions.flatMap((locationId, i) =>
    config.cohorts.map((cohort, j) => ({
      locationId,
      cohortId: cohort.id,
      customers: (i + 1) * (j ? 900 : 2400),
    })),
  );
  config.cdns.forEach((c) => (c.name = 'Example ' + c.name));
  const samples: TelemetrySample[] = [];
  for (let bucket = 0; bucket < 12; bucket++)
    for (const [i, audienceId] of regions.entries())
      for (const [j, cdn] of config.cdns.entries())
        for (const cohort of config.cohorts) {
          if (audienceId === 'south-africa') continue;
          const requests = 300 + i * 70 + j * 50 + bucket * 9,
            failing = audienceId === 'london' && cdn.id === 'cdn-a' && bucket > 7;
          const errors = failing ? Math.round(requests * 0.18) : (i + bucket) % 7 === 0 ? 2 : 0;
          const measured = requests - errors,
            latencyBuckets = Array<number>(9).fill(0);
          latencyBuckets[failing ? 4 : 1] = Math.floor(measured * 0.7);
          latencyBuckets[failing ? 5 : 2] = measured - latencyBuckets[failing ? 4 : 1];
          samples.push({
            id: `bucket-${bucket}-${audienceId}-${cdn.id}-${cohort.id}`,
            reporter: 'example',
            revision: 1,
            start: new Date(end - (12 - bucket) * telemetryBucketMs).toISOString(),
            audienceId,
            edgeId: audienceId === 'london' ? 'germany' : audienceId,
            cdnId: cdn.id,
            serviceId: 'website',
            cohortId: cohort.id,
            requests,
            errors,
            cacheHits: Math.floor(requests * (failing ? 0.48 : 0.93)),
            bytes: requests * 24000,
            latencyMsTotal: measured * (failing ? 1100 : 110),
            latencyBuckets,
            issues: errors
              ? [
                  {
                    code: failing ? 'origin-timeout' : 'upstream-reset',
                    title: failing ? 'Origin connection timed out' : 'Upstream connection reset',
                    count: errors,
                    severity: failing ? 'critical' : 'warning',
                  },
                ]
              : [],
            synthetic: true,
          });
        }
  return {
    config,
    revision: 0,
    samples,
    start: new Date(end - 3600000).toISOString(),
    end: new Date(end).toISOString(),
    generatedAt: new Date(now).toISOString(),
    updatedAt: new Date(now).toISOString(),
    canEdit: false,
    integrationEnabled: false,
  };
}
