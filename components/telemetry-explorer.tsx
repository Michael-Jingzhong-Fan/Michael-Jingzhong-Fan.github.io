'use client';
import { useId, useRef } from 'react';
import Link from 'next/link';
import { useTelemetry } from './telemetry-state';
import {
  HealthBadge,
  TelemetryMap,
  TelemetryMetrics,
  TelemetryTimeline,
  TelemetryIssues,
  number,
  percent,
} from './telemetry-widgets';
import {
  emptyTelemetryQuery,
  locationTrail,
  telemetrySummary,
  type telemetryViews,
  type telemetryLayouts,
} from '@/lib/telemetry';

type Props = {
  siteId: string;
  resourceId?: string;
  title?: string;
  view?: (typeof telemetryViews)[number];
  layout?: (typeof telemetryLayouts)[number];
  demo?: boolean;
  editing?: boolean;
};
/** One atomic functional module. Its internal views can also be reused as bound dashboard widgets. */
export function TelemetryExplorer({
  siteId,
  resourceId,
  title = 'Delivery observatory',
  view = 'explorer',
  layout = 'map-first',
  demo = true,
  editing = false,
}: Props) {
  const state = useTelemetry(siteId, resourceId, editing),
    heading = useId(),
    issues = useRef<HTMLElement>(null);
  const { data, query, setQuery } = state;
  if (!resourceId && !demo)
    return (
      <section className="container panel">
        <h2>{title}</h2>
        <p>Connect a private telemetry source in Configure, or turn on the illustrative preview.</p>
      </section>
    );
  const all = view === 'explorer';
  const controls = data && (
    <div className="telemetry-filters">
      <label>
        Time window
        <select
          value={query.minutes}
          onChange={(e) => setQuery({ minutes: Number(e.target.value) })}
        >
          {[
            [15, 'Last 15 minutes'],
            [60, 'Last hour'],
            [360, 'Last 6 hours'],
            [1440, 'Last 24 hours'],
            [10080, 'Last 7 days'],
          ].map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </label>
      {(['cohort', 'service', 'cdn'] as const).map((key, i) => (
        <label key={key}>
          {['Customer group', 'Service', 'CDN'][i]}
          <select value={query[key]} onChange={(e) => setQuery({ [key]: e.target.value })}>
            <option value="">{['All customer groups', 'All services', 'All CDNs'][i]}</option>
            {data.config[(['cohorts', 'services', 'cdns'] as const)[i]].map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </label>
      ))}
    </div>
  );
  const s = data ? telemetrySummary(data, query, state.now) : null;
  function selectCdn(id: string) {
    setQuery({ cdn: id });
    requestAnimationFrame(() => {
      issues.current?.scrollIntoView({
        block: 'start',
        behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches
          ? 'instant'
          : 'smooth',
      });
      issues.current?.focus({ preventScroll: true });
    });
  }
  return (
    <section
      className={`container telemetry telemetry-layout-${layout} telemetry-view-${view}`}
      aria-labelledby={heading}
      aria-busy={state.loading}
    >
      <header className="telemetry-heading">
        <div>
          <span className="eyebrow">
            DELIVERY TELEMETRY{!resourceId ? ' · INTERACTIVE EXAMPLE' : ' · PRIVATE WORKSPACE'}
          </span>
          <h2 id={heading}>{title}</h2>
          <p>
            Find where delivery is failing, who it may affect, and which provider to investigate.
          </p>
        </div>
        <div className="actions">
          <button type="button" disabled={state.loading} onClick={() => void state.refresh()}>
            {state.loading ? 'Refreshing…' : 'Refresh telemetry'}
          </button>
          {resourceId && (
            <label className="inline">
              <input
                type="checkbox"
                checked={state.auto}
                onChange={(e) => state.setAuto(e.target.checked)}
              />
              Update every minute
            </label>
          )}
        </div>
      </header>
      {!resourceId && (
        <p className="telemetry-notice" role="note">
          <strong>Illustrative data.</strong> The CDNs, customers and incidents below are fictional.
          Explore Europe → United Kingdom → London → Example CDN A. South Africa demonstrates
          missing reports. Connect a source to view real services.
        </p>
      )}
      {state.error && (
        <p role="alert" className="error">
          {state.error}
          {data
            ? ' The last successful snapshot remains below; it is not a live health confirmation.'
            : ''}
        </p>
      )}
      {!data && !state.error && <p role="status">Loading telemetry…</p>}
      {data && s && (
        <>
          {all || view === 'map' ? (
            controls
          ) : (
            <details>
              <summary>Filters for this view</summary>
              {controls}
            </details>
          )}
          <nav aria-label="Telemetry location" className="telemetry-breadcrumbs">
            <button
              type="button"
              aria-current={!query.region ? 'location' : undefined}
              onClick={() => setQuery({ region: '' })}
            >
              World
            </button>
            {locationTrail(data.config, query.region).map((node) => (
              <span key={node.id}>
                {' '}
                /{' '}
                <button
                  type="button"
                  aria-current={node.id === query.region ? 'location' : undefined}
                  onClick={() => setQuery({ region: node.id })}
                >
                  {node.name}
                </button>
              </span>
            ))}
            <button
              type="button"
              className="text-button"
              onClick={() =>
                setQuery({ ...emptyTelemetryQuery, minutes: query.minutes, examples: !resourceId })
              }
            >
              Reset filters
            </button>
          </nav>
          <div className="telemetry-status" role="status">
            <HealthBadge status={s.status} stale={s.stale} />
            <span>
              {query.axis === 'audience' ? 'Customer geography' : 'Serving-edge geography'} ·{' '}
              {number(s.requests)} reported requests · {s.intervals.size} observed intervals in this
              window.
            </span>
          </div>
          <p className="small">
            Snapshot generated {new Date(data.generatedAt).toLocaleString()}.{' '}
            {s.latest
              ? `Latest matching measurement ends ${new Date(s.latest).toLocaleString()}.`
              : 'No matching measurement has been received.'}{' '}
            {s.stale ? 'Measurements are stale; refresh or check the reporting adapter.' : ''}
          </p>
          {resourceId && (query.examples || data.samples.some((x) => x.synthetic)) && (
            <label className="inline telemetry-notice">
              <input
                type="checkbox"
                checked={query.examples}
                onChange={(e) => setQuery({ examples: e.target.checked })}
              />
              View illustrative measurements instead of live measurements
            </label>
          )}
          {resourceId && query.examples && (
            <p className="telemetry-notice">
              <strong>Example measurements are selected.</strong> These are excluded from the live
              view.
            </p>
          )}
          {(all || view === 'map') && (
            <div className="telemetry-map-options">
              <label>
                Locate by
                <select
                  value={query.axis}
                  onChange={(e) => setQuery({ axis: e.target.value as 'audience' | 'edge' })}
                >
                  <option value="audience">Customer location</option>
                  <option value="edge">Serving edge / point of presence</option>
                </select>
              </label>
              <label>
                Map measure
                <select
                  value={query.metric}
                  onChange={(e) => setQuery({ metric: e.target.value as typeof query.metric })}
                >
                  <option value="errors">Error rate</option>
                  <option value="requests">Requests</option>
                  <option value="customers" disabled={query.axis === 'edge'}>
                    Configured customer distribution
                  </option>
                  <option value="exposure" disabled={query.axis === 'edge'}>
                    Modelled customer exposure
                  </option>
                </select>
              </label>
            </div>
          )}
          <div className="telemetry-grid">
            {(all || view === 'metrics') && (
              <div className="telemetry-summary">
                <TelemetryMetrics data={data} query={query} now={state.now} />
              </div>
            )}
            {(all || view === 'map') && (
              <div className="telemetry-geography telemetry-panel">
                <h3>
                  {query.region
                    ? data.config.locations.find((n) => n.id === query.region)?.name
                    : 'World view'}
                </h3>
                <TelemetryMap
                  data={data}
                  query={query}
                  now={state.now}
                  onRegion={(region) => setQuery({ region })}
                />
                {query.metric === 'customers' && (
                  <p className="small">
                    Configured customer counts are independent of the selected CDN; they are not a
                    count of visitors seen by that provider.
                  </p>
                )}
              </div>
            )}
            {all && (
              <section className="telemetry-providers telemetry-panel">
                <h3>CDNs in this location</h3>
                <p>
                  Choose a provider to inspect its errors. All configured providers remain visible,
                  including those with no reports.
                </p>
                <div className="telemetry-provider-list">
                  {data.config.cdns.map((cdn) => {
                    const c = telemetrySummary(data, { ...query, cdn: cdn.id }, state.now);
                    return (
                      <button
                        type="button"
                        className="telemetry-provider"
                        key={cdn.id}
                        aria-pressed={query.cdn === cdn.id}
                        onClick={() => selectCdn(cdn.id)}
                      >
                        <strong>
                          {cdn.name} <span aria-hidden="true">↗</span>
                        </strong>
                        <HealthBadge status={c.status} stale={c.stale} />
                        <span>{number(c.requests)} requests</span>
                        <span>{percent(c.errorRate)} errors</span>
                      </button>
                    );
                  })}
                </div>
                <button type="button" disabled={!query.cdn} onClick={() => setQuery({ cdn: '' })}>
                  Return to all CDNs
                </button>
              </section>
            )}
            {(all || view === 'metrics') && (
              <div className="telemetry-timeline">
                <TelemetryTimeline data={data} query={query} />
              </div>
            )}
            {(all || view === 'issues') && (
              <section ref={issues} tabIndex={-1} className="telemetry-errors telemetry-panel">
                <h3>
                  Observed issues
                  {query.cdn ? ' · ' + data.config.cdns.find((c) => c.id === query.cdn)?.name : ''}
                </h3>
                <TelemetryIssues
                  data={data}
                  query={query}
                  onRegion={(region) => setQuery({ region, axis: 'audience' })}
                />
              </section>
            )}
            {all && (
              <section className="telemetry-customers telemetry-panel">
                <h3>Customer distribution</h3>
                <p>Select a customer group to focus the whole dashboard.</p>
                <div className="telemetry-cohorts">
                  {data.config.cohorts.map((cohort) => {
                    const c = telemetrySummary(data, { ...query, cohort: cohort.id }, state.now);
                    return (
                      <button
                        type="button"
                        key={cohort.id}
                        aria-pressed={query.cohort === cohort.id}
                        onClick={() => setQuery({ cohort: cohort.id })}
                      >
                        <strong>{cohort.name}</strong>
                        <span>{number(c.customers)} configured customers</span>
                        <span>{percent(c.customerCoverage)} observed coverage</span>
                        <span>{percent(c.customerExposure)} modelled exposure</span>
                      </button>
                    );
                  })}
                </div>
                <button
                  type="button"
                  disabled={!query.cohort}
                  onClick={() => setQuery({ cohort: '' })}
                >
                  Return to all customer groups
                </button>
              </section>
            )}
          </div>
          <details className="telemetry-method">
            <summary>How to read these metrics</summary>
            <p>
              Requests are delivery attempts, not unique visitors. Rates use summed counts. Average
              latency uses total measured milliseconds divided by histogram observations; p95 is a
              merged histogram bucket bound, not an average of provider percentiles. Missing
              intervals remain gaps.
            </p>
            <p>
              Customer exposure is an estimate, not a count of distinct affected people: each
              observed audience/group error rate is weighted by its configured customer population.
              With a CDN selected, its errors are divided by all-provider requests for that
              audience/group, allocating provider exposure without assigning every customer to every
              CDN. Unobserved population is excluded from the exposure denominator and shown as
              missing coverage. Serving-edge geography does not produce a customer-exposure
              estimate.
            </p>
            <p>
              Health thresholds apply to reported traffic, not an availability guarantee. Configured
              locations or providers without reports remain unknown. Reports at a parent location
              can include traffic that has not been assigned to a finer sub-region. “Observed
              issues” groups error occurrences in the chosen time window; it does not assert that an
              incident is currently open or resolved.
            </p>
          </details>
          {data.canEdit && !editing && resourceId && (
            <p>
              <Link
                href={
                  '/studio/sites?' +
                  new URLSearchParams({ site: siteId, tool: 'data', source: resourceId })
                }
              >
                Configure topology, customer counts and reporting ↗
              </Link>
            </p>
          )}
        </>
      )}
    </section>
  );
}
