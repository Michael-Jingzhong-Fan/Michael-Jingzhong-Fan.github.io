'use client';
import { useId, useState } from 'react';
import land from '@/lib/telemetry-land.json';
import {
  telemetrySummary,
  telemetrySeries,
  telemetryIssues,
  type TelemetryDataset,
  type TelemetryQuery,
} from '@/lib/telemetry';
export const number = (n: number) =>
  new Intl.NumberFormat('en-GB', {
    maximumFractionDigits: 0,
    notation: n >= 1_000_000 ? 'compact' : 'standard',
  }).format(n);
export const percent = (n: number | null) =>
  n === null
    ? '—'
    : new Intl.NumberFormat('en-GB', { style: 'percent', maximumFractionDigits: 2 }).format(n);
const labels: Record<string, string> = {
  healthy: 'Healthy reported traffic',
  warning: 'Warning',
  critical: 'Critical',
  'no-data': 'No measurements',
  'no-traffic': 'No requests',
};
export function HealthBadge({ status, stale = false }: { status: string; stale?: boolean }) {
  return (
    <span
      className={'telemetry-health health-' + (stale && status === 'healthy' ? 'stale' : status)}
    >
      {labels[status] || status}
      {stale ? ' · stale' : ''}
    </span>
  );
}
export function TelemetryMetrics({
  data,
  query,
  now,
}: {
  data: TelemetryDataset;
  query: TelemetryQuery;
  now: number;
}) {
  const s = telemetrySummary(data, query, now);
  const cards = [
    ['Requests', number(s.requests), 'Delivery attempts reported in this window'],
    [
      'Error rate',
      percent(s.errorRate),
      `${number(s.errors)} errors / ${number(s.requests)} requests`,
    ],
    [
      'p95 latency',
      s.p95Overflow ? '> 10,000 ms' : s.p95UpperMs !== null ? `≤ ${number(s.p95UpperMs)} ms` : '—',
      'Merged histogram bucket upper bound',
    ],
    ['Cache hits', percent(s.cacheRate), 'Hits divided by reported requests'],
    [
      'Customer exposure',
      percent(s.customerExposure),
      'Modelled error exposure, weighted by configured customer counts',
    ],
    [
      'Customer coverage',
      percent(s.customerCoverage),
      `${number(s.coveredCustomers)} / ${number(s.customers)} configured customers in observed cells`,
    ],
  ];
  return (
    <div className="telemetry-metrics">
      {cards.map(([title, value, description]) => (
        <div className="telemetry-stat" key={title}>
          <h3>{title}</h3>
          <strong>{value}</strong>
          <small>{description}</small>
        </div>
      ))}
    </div>
  );
}
export function TelemetryMap({
  data,
  query,
  now,
  onRegion,
}: {
  data: TelemetryDataset;
  query: TelemetryQuery;
  now: number;
  onRegion: (id: string) => void;
}) {
  const title = useId(),
    description = useId(),
    nodes = data.config.locations.filter((n) => n.parentId === (query.region || null));
  const focus = data.config.locations.find((n) => n.id === query.region);
  const points = nodes.length ? nodes : focus ? [focus] : [];
  const project = (node: (typeof points)[number]) => ({
    x: (node.longitude + 180) * 2,
    y: (90 - node.latitude) * 2,
  });
  const p = points.map(project);
  let view = [-20, -10, 760, 380];
  if (query.region && p.length) {
    const xs = p.map((v) => v.x),
      ys = p.map((v) => v.y),
      span = Math.max(...xs) - Math.min(...xs);
    if (span < 360) {
      const w = Math.max(65, span + 70),
        h = Math.max(45, Math.max(...ys) - Math.min(...ys) + 50),
        cx = (Math.max(...xs) + Math.min(...xs)) / 2,
        cy = (Math.max(...ys) + Math.min(...ys)) / 2;
      view = [cx - w / 2, cy - h / 2, w, h];
    }
  }
  const scale = view[2] / 760;
  const rows = points.map((node) => {
    const summary = telemetrySummary(data, { ...query, region: node.id }, now);
    return {
      node,
      summary,
      point: project(node),
      weight: query.metric === 'customers' ? summary.customers : summary.requests,
    };
  });
  const max = Math.max(1, ...rows.map((r) => r.weight));
  const mapClass = (s: ReturnType<typeof telemetrySummary>) =>
    query.metric === 'customers'
      ? 'measure-customers'
      : query.metric === 'requests'
        ? !s.samples
          ? 'health-no-data'
          : !s.requests
            ? 'health-no-traffic'
            : 'measure-requests'
        : query.metric === 'exposure'
          ? s.customerExposure === null
            ? 'health-no-data'
            : s.customerExposure >= data.config.thresholds.criticalErrorRate &&
                s.customerExposure > 0
              ? 'health-critical'
              : s.customerExposure >= data.config.thresholds.warningErrorRate &&
                  s.customerExposure > 0
                ? 'health-warning'
                : 'health-healthy'
          : 'health-' +
            (!s.samples
              ? 'no-data'
              : !s.requests
                ? 'no-traffic'
                : s.stale
                  ? 'stale'
                  : s.errorRate! > 0 && s.errorRate! >= data.config.thresholds.criticalErrorRate
                    ? 'critical'
                    : s.errorRate! > 0 && s.errorRate! >= data.config.thresholds.warningErrorRate
                      ? 'warning'
                      : 'healthy');
  return (
    <div className="telemetry-map-panel">
      <svg
        className="telemetry-map"
        viewBox={view.join(' ')}
        role="group"
        aria-labelledby={title}
        aria-describedby={description}
      >
        <title id={title}>Delivery telemetry map</title>
        <desc id={description}>
          Select a region to explore its children. The same regions are available in the list below.
          Circle sizes show{' '}
          {query.metric === 'customers' ? 'configured customers' : 'reported requests'}. Blank or
          dashed regions are not evidence of healthy service.
        </desc>
        <rect
          x={view[0]}
          y={view[1]}
          width={view[2]}
          height={view[3]}
          className="telemetry-ocean"
        />
        <path d={land.path} className="telemetry-land" vectorEffect="non-scaling-stroke" />
        {rows.map(({ node, summary: s, point, weight }) => (
          <g
            key={node.id}
            role="button"
            tabIndex={0}
            aria-label={`Explore ${node.name}: ${labels[s.status]}, ${number(s.requests)} requests${s.stale ? ', stale data' : ''}`}
            onClick={() => onRegion(node.id)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onRegion(node.id);
              }
            }}
            className={'telemetry-pin ' + mapClass(s)}
          >
            <circle
              cx={point.x}
              cy={point.y}
              r={(8 + 12 * Math.sqrt(weight / max)) * scale}
              strokeWidth={2 * scale}
            />
            {rows.length <= 24 && (
              <text x={point.x} y={point.y - 25 * scale} fontSize={12 * scale} textAnchor="middle">
                {node.name}
              </text>
            )}
            <title>
              {node.name}: {percent(s.errorRate)} errors · {number(s.customers)} configured
              customers · {percent(s.customerCoverage)} customer coverage
            </title>
          </g>
        ))}
      </svg>
      <div className="telemetry-legend">
        {query.metric === 'customers' || query.metric === 'requests' ? (
          <span>
            Circle size:{' '}
            {query.metric === 'customers' ? 'configured customers' : 'reported requests'}
          </span>
        ) : (
          <>
            <span className="health-healthy">● Below thresholds</span>
            <span className="health-warning">● Warning</span>
            <span className="health-critical">● Critical</span>
            <span>○ Missing / stale</span>
          </>
        )}
        <small>Offline, schematic geography · Natural Earth</small>
      </div>
      <div className="telemetry-region-list" aria-label="Regions and sub-regions">
        {rows.map(({ node, summary: s }) => (
          <button key={node.id} type="button" onClick={() => onRegion(node.id)}>
            <strong>{node.name}</strong>
            <HealthBadge status={s.status} stale={s.stale} />
            <span>
              {query.metric === 'customers'
                ? number(s.customers) + ' configured customers'
                : query.metric === 'exposure'
                  ? percent(s.customerExposure) + ' modelled exposure'
                  : query.metric === 'requests'
                    ? number(s.requests) + ' requests'
                    : percent(s.errorRate) + ' errors'}{' '}
              ↗
            </span>
          </button>
        ))}
      </div>
      {!nodes.length && focus && (
        <p className="small">
          This is the most detailed configured location. Choose a CDN below to inspect its observed
          issues.
        </p>
      )}
    </div>
  );
}
export function TelemetryTimeline({
  data,
  query,
}: {
  data: TelemetryDataset;
  query: TelemetryQuery;
}) {
  const heading = useId(),
    series = telemetrySeries(data, query),
    max = Math.max(1, ...series.map((p) => p.value?.requests || 0));
  const width = 720,
    height = 150,
    slot = width / Math.max(1, series.length);
  return (
    <section className="telemetry-panel" aria-labelledby={heading}>
      <h3 id={heading}>Requests and errors over time</h3>
      <p className="small">
        Missing intervals stay blank. Rose bars are requests; red bars are errors on the same scale.
      </p>
      <svg
        viewBox={`0 0 ${width} ${height + 25}`}
        role="img"
        aria-label="Request and error counts over the selected time range"
      >
        {series.map((p, i) =>
          p.value ? (
            <g key={p.at}>
              <rect
                x={i * slot + 1}
                y={height - (p.value.requests / max) * height}
                width={Math.max(1, slot - 2)}
                height={(p.value.requests / max) * height}
                className="telemetry-request-bar"
              />
              <rect
                x={i * slot + 1}
                y={height - (p.value.errors / max) * height}
                width={Math.max(1, slot - 2)}
                height={(p.value.errors / max) * height}
                className="telemetry-error-bar"
              />
              <title>
                {new Date(p.at).toLocaleString()}: {p.value.requests} requests, {p.value.errors}{' '}
                errors
              </title>
            </g>
          ) : (
            <line
              key={p.at}
              x1={i * slot + slot / 2}
              x2={i * slot + slot / 2}
              y1={height - 3}
              y2={height}
              className="telemetry-gap"
            />
          ),
        )}
        <text x="0" y={height + 20}>
          {new Date(data.start).toLocaleString()}
        </text>
        <text x={width} y={height + 20} textAnchor="end">
          {new Date(data.end).toLocaleString()}
        </text>
      </svg>
      <details>
        <summary>Read chart values as a table</summary>
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Interval start</th>
                <th>Requests</th>
                <th>Errors</th>
                <th>Error rate</th>
              </tr>
            </thead>
            <tbody>
              {series.map((p) => (
                <tr key={p.at}>
                  <td>{new Date(p.at).toLocaleString()}</td>
                  <td>{p.value ? number(p.value.requests) : 'No measurements'}</td>
                  <td>{p.value ? number(p.value.errors) : '—'}</td>
                  <td>{p.value ? percent(p.value.errorRate) : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </section>
  );
}
export function TelemetryIssues({
  data,
  query,
  onRegion,
}: {
  data: TelemetryDataset;
  query: TelemetryQuery;
  onRegion: (id: string) => void;
}) {
  const [search, setSearch] = useState(''),
    [page, setPage] = useState(0);
  const all = telemetryIssues(data, query),
    summary = telemetrySummary(data, query);
  const matching = all.filter((r) =>
    (r.title + ' ' + r.code + ' ' + r.cdnId + ' ' + r.serviceId)
      .toLowerCase()
      .includes(search.toLowerCase()),
  );
  const pages = Math.max(1, Math.ceil(matching.length / 25)),
    current = Math.min(page, pages - 1),
    rows = matching.slice(current * 25, current * 25 + 25);
  return (
    <div>
      {!!all.length && (
        <div className="telemetry-issue-tools">
          <label>
            Find an issue
            <input
              type="search"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(0);
              }}
              placeholder="Error message or code"
            />
          </label>
          <p>{number(matching.length)} issue groups</p>
        </div>
      )}
      {!rows.length ? (
        <p>
          {all.length
            ? 'No issue groups match your search.'
            : !summary.samples
              ? 'No measurements match these filters. This does not establish that the service is healthy.'
              : !summary.requests
                ? 'The reports contain no requests.'
                : 'No errors were reported in the selected traffic.'}
        </p>
      ) : (
        <ul className="telemetry-issues">
          {rows.map((issue) => (
            <li key={issue.key}>
              <div>
                <HealthBadge status={issue.severity} />
                <strong>{issue.title}</strong>
                <span>{number(issue.count)} errors</span>
              </div>
              <p>
                {data.config.cdns.find((x) => x.id === issue.cdnId)?.name} ·{' '}
                {data.config.services.find((x) => x.id === issue.serviceId)?.name} ·{' '}
                <code>{issue.code}</code>
              </p>
              <details>
                <summary>Locations and evidence</summary>
                <p>
                  Observed from {new Date(issue.first).toLocaleString()} to{' '}
                  {new Date(issue.last).toLocaleString()} in this window. This is an occurrence
                  summary, not an incident resolution state.
                </p>
                <div className="actions">
                  {[...issue.locations].map((id) => (
                    <button key={id} onClick={() => onRegion(id)}>
                      {data.config.locations.find((n) => n.id === id)?.name || id}
                    </button>
                  ))}
                </div>
                {issue.url && (
                  <a href={issue.url} target="_blank" rel="noreferrer">
                    Open source evidence ↗
                  </a>
                )}
              </details>
            </li>
          ))}
        </ul>
      )}
      {pages > 1 && (
        <nav className="actions" aria-label="Issue pages">
          <button type="button" disabled={current === 0} onClick={() => setPage(current - 1)}>
            Previous issues
          </button>
          <span>
            Page {current + 1} of {pages}
          </span>
          <button
            type="button"
            disabled={current === pages - 1}
            onClick={() => setPage(current + 1)}
          >
            Next issues
          </button>
        </nav>
      )}
    </div>
  );
}
