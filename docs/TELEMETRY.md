# Delivery observatory

An atomic **Telemetry explorer** component supports **World → region → sub-region → CDN → observed issues**, with service, customer-group and time filters. Customer geography and serving-edge geography are distinct. This is a bounded aggregate observability dashboard, not a replacement for Datadog's tracing, profiling, log search or alert delivery.

## Try it

1. Open **Studio → Filled template examples** (`/studio/examples`). Create a fresh example copy if yours predates v5.
2. Choose **Delivery observatory** under **Work and make things**. The data is explicitly fictional: explore **Europe → United Kingdom → London → Example CDN A**. South Africa intentionally has no reports.
3. Change customer groups, map measure and time window. Breadcrumbs, Reset filters and browser Back/Forward preserve navigation. The HTML region list provides the same drill-down as the keyboard-accessible SVG pins.

For a real dashboard, create a website using **Delivery observatory** in **Workspaces**, or drag **Telemetry explorer** from **Data & applications** onto any page. Connect/create a telemetry source in Configure. Use its **Configure topology, customer counts and reporting** link, or open that website's **Data** tool. No paid map service is needed.

## Workflow and reuse

- **Design:** choose a map-first, operations or customer-impact preset. The complete explorer is the default. Advanced configuration can show only its map, metrics/timeline or issue view.
- **Data:** configure locations, providers, services, customer groups, aggregate population counts and thresholds through structured forms. Changes have Undo/Redo, unsaved-change protection and revision-checked saving. Adapter identities remain stable when names change. Locations used by retained measurements cannot be deleted.
- **Reporting:** import a reviewed JSON batch or connect a server-side adapter. Configuration and measurements are immediately shared workspace data; saving them does not publish a website or wait for document publication.
- **Review:** preview and publish the page through the existing document workflow. All telemetry sources remain private to signed-in workspace members, even on a publicly published page. Editors/owners can configure and import; viewers can inspect. Anonymous users receive no measurements or customer counts.

Telemetry is one functional component, not dozens of low-level chart primitives in the beginner dock. Internal map, statistics, timeline and issue widgets reuse the same pure analytics and source session. Multiple widgets bound to the same source on a page share filters, one request and one optional refresh timer; different sources remain independent. Polling is opt-in, once per minute while visible; gaps remain gaps. Filters are namespaced by source in the URL; builder editing does not mutate visitor filter URLs.

Page-format inheritance carries presentation settings (view/layout), while source bindings and example choices remain local to each page. Reusing a linked component intentionally follows that component's existing sharing rules. Full document copy/merge/transport re-identifies the source and copies its topology and customer weights into an empty private stream. **Operational history and reporter credentials are never cloned through document transport.** Release previews continue to use their existing isolated database copies; do not attach a live reporter to a preview URL.

## Reporter API

```
POST /api/integrations/telemetry/SITE/RESOURCE_UUID
Authorization: Bearer INTEGRATION_KEY
Content-Type: application/json
```

Use the existing server-side `INTEGRATION_KEY` on both API and private gateway. Keep it in the reporter's secret configuration. The UI never returns the key. The gateway permits only authenticated POSTs to the exact integration endpoint without browser cookies; ordinary pages and telemetry reads keep their existing gates. A browser owner/editor can instead POST to `/api/sites/SITE/resources/RESOURCE_UUID/telemetry/samples`, with its session cookie and matching Origin.

The schema is in `lib/telemetry.ts`; Rust validates the same contract in `backend/src/telemetry.rs`. A payload is `{ "samples": [...] }`. Each cell contains:

| Field                                      | Meaning                                                                                                                                                             |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `reporter`, `id`, `revision`               | Stable reporter slug, stable external cell identity, correction revision starting at 1                                                                              |
| `start`                                    | UTC/offset timestamp aligned to a **complete five-minute interval**, with no fractional seconds                                                                     |
| `audienceId`, `edgeId`                     | Customer-origin location and actual serving edge/PoP; use configured stable location codes                                                                          |
| `cdnId`, `serviceId`, `cohortId`           | Configured provider, service and customer-group codes                                                                                                               |
| `requests`, `errors`, `cacheHits`, `bytes` | Counts over that interval, never cumulative lifetime counters; bytes are integer delivered bytes                                                                    |
| `latencyMsTotal`, `latencyBuckets`         | Sum of measured latencies, and **non-cumulative** observation counts for nine buckets with upper bounds **50, 100, 250, 500, 1000, 2500, 5000, 10000 ms, overflow** |
| `issues`                                   | Up to eight disjoint error categories: stable `code`, `title`, positive `count`, `severity` (`warning`/`critical`) and optional HTTPS `url` to source evidence      |
| `synthetic`                                | Optional, default false. Illustrative measurements are selected separately and never added to live totals                                                           |

A zero-request cell explicitly reports no traffic. No cell means **unknown**, not healthy. No latency observations means no latency estimate. Classified errors must not exceed errors; histogram observations and error/cache counters cannot exceed requests. More detailed schema bounds are enforced at both ends. Population weights are configured on leaf locations; reports may refer to parent locations, but those cannot establish coverage at unobserved descendant leaves.

Read configuration, allowed adapter codes and actual window bounds from `GET /api/sites/SITE/resources/RESOURCE_UUID/telemetry?minutes=60` using a browser account. Machine adapters need their mapping supplied through deployment configuration; the integration key does not grant telemetry read/config access. Update topology via `PUT` on that route with `{revision, config}` and an editor session. Configuration conflicts return 409 and retain the user's draft.

### Delivery semantics

An exact retry of reporter + identity + revision + payload is a no-op. A correction retains all dimensions and interval, and increases revision; it replaces the cell's counters. Conflicting/reordered revisions return 409. A second identity for the same reporter, interval and dimension combination is rejected to prevent accidental double-counting. An entire batch succeeds or rolls back.

Adapters must send **disjoint traffic partitions**: do not ingest both a CDN total and its regional breakdown, or overlapping datasets under different reporter names. The API cannot infer that two differently named reporters contain the same traffic. Use a deterministic cell identity derived from interval and dimensions, persist correction revisions and retry the identical payload after a network failure. Do not assign a random new ID to every delivery. Normalize provider cumulative histograms to bucket counts before ingestion. Missing customer-origin dimensions must not be guessed from edge locations.

Provider adapters are deliberately explicit: there is no automatic Cloudflare/AWS/Fastly account connection, direct OTLP ingestion, or continuous web crawling. Export provider aggregates or write a small scheduled adapter using that provider's documented analytics API. The dashboard remains useful without provider credentials through its labelled example and reviewed imports.

## Reading the dashboard

- Error/cache rates use **summed counts**, not averages of regional percentages.
- Latency p95 is the upper bound of the merged histogram bucket containing the 95th percentile; overflow displays `> 10,000 ms`. It is not an average of provider percentiles or an exact duration.
- Health is evaluated only on reported traffic, against configurable error-rate and p95-bucket thresholds. A latest matching bucket more than ten minutes old is visibly stale, and cannot appear as a fresh healthy result.
- Issue groups summarize occurrences in the selected window, including unclassified residual errors. They do not claim that an incident is currently open/resolved. Large issue collections are searchable and paginated.
- **Customer distribution** is a configured aggregate population snapshot, not visitors observed by each CDN. Changing the CDN does not multiply or reassign customer counts. Historical windows use the current configured weights; this is not a historical customer-population ledger.
- **Modelled customer exposure** weights each observed location/group error rate by its configured population. With a CDN selected, use that CDN's errors divided by **all reported providers' requests** in that audience/group. Only locations/groups with a report from the selected CDN and some traffic enter the model. Unobserved population is excluded and reported separately as coverage. This is a model, **not distinct affected customers** or proof of total provider coverage. The edge-geography view does not compute customer exposure or population coverage.
- Missing/erroring reads never fall back to example measurements. A failed refresh may retain the last successful snapshot with a visible error; a failed initial read shows no map data.

## Bounds and deployment

Migration `0029_telemetry.sql` adds private source-owned settings and sample tables, cascading on source deletion. Source-row locking serializes imports and configuration; natural series uniqueness backs retry guarantees. The Rust Docker build mounts the shared default topology alongside existing shared capability contracts.

Current scale bounds: 250 locations, six hierarchy levels, 20 CDNs, 30 services, 20 customer groups, 1,000 population weights; 200 cells per batch; 100,000 retained cells per source; a 30-day ingestion horizon, pruned on ingestion. Accepted read windows: 15m, 1h, 6h, 24h, 7d; **5,000 cells per read window**. Oversized reads fail explicitly rather than truncate totals. Shorten the window or separate independent deployments into sources; this implementation is intended for modest operational dashboards. For high-volume observability, add server-side rollups/indexes or a time-series analytics store behind the same source contract rather than increasing browser limits.

No new provider subscription, API secret, runtime dependency or background service is required. Deploy through the usual private-release build/review process; pushing code does not publish a live release.

Existing private-gateway deployments need a one-time gateway update before machine reporting can use the new endpoint: run `sudo bash /opt/in-between/scripts/enable-private-releases.sh` on the VPS when no release job is active. The standard helper updates the gateway and preserves the selected live application images and credentials. Building a development preview alone updates its API/frontend, not the gateway. Browser-based configuration and reviewed imports can be tested in a private preview before that gateway update.

## Map provenance

`lib/telemetry-land.json` is a locally projected, low-resolution equirectangular land silhouette, derived from Natural Earth's **110m land** dataset in [natural-earth-vector](https://github.com/nvkelso/natural-earth-vector/blob/master/geojson/ne_110m_land.geojson). Natural Earth data is [public domain](https://www.naturalearthdata.com/about/terms-of-use/). It is intentionally schematic; pins are configured point locations and do not assert political boundaries or actual network routing. No map tiles, customer coordinates or browser requests are sent to an external map provider.

## Verification

Shared JSON fixtures check TypeScript/Rust aggregate contracts. Analytics tests cover pooled rates/percentiles, audience versus edge attribution, missing/stale/zero traffic, customer coverage/exposure, example separation and portable configuration. Rust API tests cover authorization/Origin, optimistic configuration, correction/retry atomicity, invalid references, source privacy, window limits and copy isolation. Browser tests exercise drill-down, Back, filters, mobile/keyboard map access, structured source editing, reviewed import, shared bound widgets and failed-read behavior in Chromium and Firefox.
