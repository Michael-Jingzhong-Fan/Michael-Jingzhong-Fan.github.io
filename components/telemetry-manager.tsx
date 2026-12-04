'use client';
import { useRef, useState } from 'react';
import { request, download } from '@/lib/api';
import {
  locationTrail,
  latencyBounds,
  telemetryBatchSchema,
  telemetryConfigSchema,
  validateTelemetryReferences,
  type TelemetryConfig,
  type TelemetryDataset,
  type TelemetrySample,
} from '@/lib/telemetry';
import { telemetryDemo } from '@/lib/telemetry-demo';
import { useTelemetry, TelemetryScope } from './telemetry-state';
import { TelemetryExplorer } from './telemetry-explorer';
import { EditorDialog } from './editor-dialog';
import { useEditHistory } from './use-edit-history';
import { EditHistoryControls } from './edit-history-controls';
import { useUnsavedChanges } from './workspace-context';
import { sameEditedValue } from '@/lib/edit-history';
import { modifierKey, historyKey, nativeUndoTarget, breakTextGroup } from '@/lib/editor-shortcuts';
const freshId = (prefix: string) => prefix + '-' + crypto.randomUUID().slice(0, 8);
function DirectoryEditor({
  label,
  items,
  change,
}: {
  label: string;
  items: { id: string; name: string }[];
  change: (items: { id: string; name: string }[]) => void;
}) {
  return (
    <details>
      <summary>
        {label} · {items.length}
      </summary>
      {items.map((item, i) => (
        <div className="telemetry-directory-row" key={item.id}>
          <label>
            {label} name
            <input
              value={item.name}
              maxLength={100}
              onChange={(e) =>
                change(items.map((n, j) => (i === j ? { ...n, name: e.target.value } : n)))
              }
            />
          </label>
          <small>
            Adapter code: <code>{item.id}</code>
          </small>
          <button
            type="button"
            disabled={items.length === 1}
            onClick={() => change(items.filter((n) => n.id !== item.id))}
          >
            Remove {item.name}
          </button>
        </div>
      ))}
      <button
        type="button"
        disabled={items.length >= (label === 'Services' ? 30 : 20)}
        onClick={() =>
          change([
            ...items,
            {
              id: freshId(label === 'Services' ? 'service' : label === 'CDNs' ? 'cdn' : 'group'),
              name: 'New ' + label.toLowerCase(),
            },
          ])
        }
      >
        Add {label === 'CDNs' ? 'CDN' : label === 'Services' ? 'service' : 'customer group'}
      </button>
    </details>
  );
}
function TelemetryConfigEditor({
  data,
  path,
  onClose,
  onSaved,
}: {
  data: TelemetryDataset;
  path: string;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const [draft, setDraft, edits] = useEditHistory(structuredClone(data.config));
  const [selected, setSelected] = useState(draft.locations[0].id),
    [cohort, setCohort] = useState(draft.cohorts[0].id),
    [populationLocation, setPopulationLocation] = useState('');
  const [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const lock = useRef(false);
  const dirty = !sameEditedValue(draft, data.config);
  useUnsavedChanges(dirty, busy, true);
  const node = draft.locations.find((n) => n.id === selected) || draft.locations[0];
  const leaves = draft.locations.filter((n) => !draft.locations.some((c) => c.parentId === n.id));
  const leaf = leaves.find((l) => l.id === populationLocation) || leaves[0],
    group = draft.cohorts.find((g) => g.id === cohort) || draft.cohorts[0];
  function edit(fn: (next: TelemetryConfig) => void) {
    setDraft((old) => {
      const next = structuredClone(old);
      fn(next);
      return next;
    });
  }
  function close() {
    if (!busy && (!dirty || confirm('Discard unsaved telemetry configuration?'))) onClose();
  }
  async function save() {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError('');
    try {
      const config = telemetryConfigSchema.parse(draft);
      await request(path, {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ revision: data.revision, config }),
      });
      await onSaved();
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Configuration could not save');
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  return (
    <EditorDialog label="Configure delivery telemetry" close={close}>
      <form
        className="record-editor form-grid"
        onKeyDownCapture={(event) => {
          if (modifierKey(event.nativeEvent, 's') || modifierKey(event.nativeEvent, 'Enter')) {
            event.preventDefault();
            event.stopPropagation();
            if (!event.repeat && !busy) event.currentTarget.requestSubmit();
          }
        }}
        onKeyDown={(event) => {
          const direction = historyKey(event.nativeEvent);
          if (event.defaultPrevented || !direction) return;
          event.stopPropagation();
          event.nativeEvent.stopImmediatePropagation();
          if (nativeUndoTarget(event.target)) {
            breakTextGroup();
            return;
          }
          event.preventDefault();
          if (!busy && !event.repeat) edits.step(direction);
        }}
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <header className="editor-toolbar">
          <div>
            <h3>Configure delivery telemetry</h3>
            <small>Locations, providers, customer distribution and health thresholds</small>
          </div>
          <button type="button" disabled={busy} onClick={close}>
            Close configuration
          </button>
        </header>
        <fieldset className="editor-body form-grid" disabled={busy}>
          <section className="panel form-grid">
            <h4>1. Regions and sub-regions</h4>
            <p>
              Start with the worldwide hierarchy or add your own regions and points of presence. A
              location can be used for customer geography, serving-edge geography, or both.
            </p>
            <label>
              Location to edit
              <select value={node.id} onChange={(e) => setSelected(e.target.value)}>
                {draft.locations.map((n) => (
                  <option key={n.id} value={n.id}>
                    {n.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Location name
              <input
                value={node.name}
                maxLength={100}
                required
                onChange={(e) =>
                  edit((d) => {
                    d.locations.find((n) => n.id === node.id)!.name = e.target.value;
                  })
                }
              />
            </label>
            <label>
              Parent region
              <select
                value={node.parentId || ''}
                onChange={(e) =>
                  edit((d) => {
                    d.locations.find((n) => n.id === node.id)!.parentId = e.target.value || null;
                  })
                }
              >
                <option value="">World</option>
                {draft.locations
                  .filter(
                    (n) => !locationTrail(draft, n.id).some((parent) => parent.id === node.id),
                  )
                  .map((n) => (
                    <option key={n.id} value={n.id}>
                      {n.name}
                    </option>
                  ))}
              </select>
            </label>
            <details>
              <summary>Map position and adapter identity</summary>
              <p>
                Coordinates place the pin; hierarchy controls the drill-down. Adapter codes remain
                stable when names change.
              </p>
              <code>{node.id}</code>
              {(['latitude', 'longitude'] as const).map((key) => (
                <label key={key}>
                  {key === 'latitude' ? 'Latitude' : 'Longitude'}
                  <input
                    type="number"
                    min={key === 'latitude' ? -85 : -180}
                    max={key === 'latitude' ? 85 : 180}
                    step="any"
                    value={node[key]}
                    onChange={(e) =>
                      edit((d) => {
                        d.locations.find((n) => n.id === node.id)![key] = Number(e.target.value);
                      })
                    }
                  />
                </label>
              ))}
            </details>
            <div className="actions">
              <button
                type="button"
                disabled={
                  draft.locations.length >= 250 || locationTrail(draft, node.id).length >= 6
                }
                onClick={() => {
                  if (
                    draft.population.some((p) => p.locationId === node.id) &&
                    !confirm(
                      'Move this location’s configured customer counts to the new sub-region? Existing measurements keep their original location, so the new sub-region needs its own reports.',
                    )
                  )
                    return;
                  const id = freshId('location');
                  edit((d) => {
                    d.population = d.population.map((p) =>
                      p.locationId === node.id ? { ...p, locationId: id } : p,
                    );
                    d.locations.push({
                      id,
                      name: 'New location',
                      parentId: node.id,
                      latitude: node.latitude,
                      longitude: node.longitude,
                    });
                  });
                  setSelected(id);
                }}
              >
                Add sub-region
              </button>
              <button
                type="button"
                disabled={draft.locations.length >= 250}
                onClick={() => {
                  const id = freshId('region');
                  edit((d) =>
                    d.locations.push({
                      id,
                      name: 'New region',
                      parentId: null,
                      latitude: 0,
                      longitude: 0,
                    }),
                  );
                  setSelected(id);
                }}
              >
                Add world region
              </button>
              <button
                type="button"
                disabled={
                  draft.locations.length === 1 ||
                  draft.locations.some((n) => n.parentId === node.id) ||
                  draft.population.some((p) => p.locationId === node.id)
                }
                onClick={() =>
                  edit((d) => {
                    d.locations = d.locations.filter((n) => n.id !== node.id);
                  })
                }
              >
                Remove location
              </button>
            </div>
          </section>
          <section className="panel form-grid">
            <h4>2. Providers and customer groups</h4>
            <DirectoryEditor
              label="CDNs"
              items={draft.cdns}
              change={(items) =>
                edit((d) => {
                  d.cdns = items;
                })
              }
            />
            <DirectoryEditor
              label="Services"
              items={draft.services}
              change={(items) =>
                edit((d) => {
                  d.services = items;
                })
              }
            />
            <DirectoryEditor
              label="Customer groups"
              items={draft.cohorts}
              change={(items) =>
                edit((d) => {
                  d.cohorts = items;
                  d.population = d.population.filter((p) => items.some((c) => c.id === p.cohortId));
                })
              }
            />
            <p>
              Entries already referenced by retained measurements cannot be removed. Rename them
              while keeping their adapter codes.
            </p>
          </section>
          <section className="panel form-grid">
            <h4>3. Customer distribution</h4>
            <p>
              Enter aggregate population counts at the most detailed locations. These are model
              weights, not automatically collected visitor analytics.
            </p>
            <label>
              Customer group for counts
              <select value={group.id} onChange={(e) => setCohort(e.target.value)}>
                {draft.cohorts.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Customer location
              <select
                value={leaf?.id || ''}
                onChange={(e) => setPopulationLocation(e.target.value)}
              >
                {leaves.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.name}
                  </option>
                ))}
              </select>
            </label>
            {leaf && (
              <label>
                Configured customers
                <input
                  type="number"
                  min={0}
                  max={1_000_000_000}
                  step={1}
                  value={
                    draft.population.find(
                      (p) => p.locationId === leaf.id && p.cohortId === group.id,
                    )?.customers || 0
                  }
                  onChange={(e) =>
                    edit((d) => {
                      d.population = d.population.filter(
                        (p) => p.locationId !== leaf.id || p.cohortId !== group.id,
                      );
                      const customers = Number(e.target.value);
                      if (customers)
                        d.population.push({ locationId: leaf.id, cohortId: group.id, customers });
                    })
                  }
                />
              </label>
            )}
            <p>
              {draft.population.length} location/group weights configured. Missing weights remain
              uncovered rather than being guessed.
            </p>
          </section>
          <section className="panel form-grid">
            <h4>4. What needs attention?</h4>
            {(
              [
                'warningErrorRate',
                'criticalErrorRate',
                'warningLatencyMs',
                'criticalLatencyMs',
              ] as const
            ).map((key) => (
              <label key={key}>
                {
                  {
                    warningErrorRate: 'Warning error rate (%)',
                    criticalErrorRate: 'Critical error rate (%)',
                    warningLatencyMs: 'Warning p95 latency bound (ms)',
                    criticalLatencyMs: 'Critical p95 latency bound (ms)',
                  }[key]
                }
                <input
                  type="number"
                  min={key.endsWith('Rate') ? 0 : 1}
                  max={key.endsWith('Rate') ? 100 : 10000}
                  step="any"
                  value={draft.thresholds[key] * (key.endsWith('Rate') ? 100 : 1)}
                  onChange={(e) =>
                    edit((d) => {
                      d.thresholds[key] = Number(e.target.value) / (key.endsWith('Rate') ? 100 : 1);
                    })
                  }
                />
              </label>
            ))}
          </section>
          <details>
            <summary>Import or export the configuration</summary>
            <p>
              For bulk mappings and reusable infrastructure definitions. Measurements are not
              included.
            </p>
            <button type="button" onClick={() => download('telemetry-config.json', draft)}>
              Download configuration
            </button>
            <label>
              Load configuration JSON
              <input
                type="file"
                accept="application/json,.json"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  event.target.value = '';
                  if (!file) return;
                  if (file.size > 500000) {
                    setError('Configuration files must be smaller than 500 KB');
                    return;
                  }
                  void file
                    .text()
                    .then((raw) => setDraft(telemetryConfigSchema.parse(JSON.parse(raw))))
                    .catch((e) => setError(e.message));
                }}
              />
            </label>
          </details>
        </fieldset>
        <footer className="editor-footer actions">
          {error && <p role="alert">{error}</p>}
          <button className="button gold" type="submit" disabled={busy || !dirty}>
            {busy ? 'Saving…' : 'Save telemetry configuration'}
          </button>
          <button type="button" disabled={busy} onClick={close}>
            Cancel
          </button>
          <EditHistoryControls action="configuration edit" {...edits} disabled={busy} />
        </footer>
      </form>
    </EditorDialog>
  );
}
function MeasurementImport({
  data,
  path,
  onClose,
  onSaved,
}: {
  data: TelemetryDataset;
  path: string;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const [raw, setRaw] = useState(''),
    [prepared, setPrepared] = useState<TelemetrySample[] | null>(null),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false);
  const lock = useRef(false);
  useUnsavedChanges(!!raw, busy, true);
  const close = () => {
    if (!busy && (!raw || confirm('Discard the unimported measurements?'))) onClose();
  };
  async function submit() {
    setError('');
    if (!prepared) {
      try {
        const batch = telemetryBatchSchema.parse(JSON.parse(raw));
        validateTelemetryReferences(data.config, batch.samples);
        setPrepared(batch.samples);
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Choose a valid aggregate batch');
      }
      return;
    }
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    try {
      await request(path + '/samples', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ samples: prepared }),
      });
      await onSaved();
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Measurements could not be imported');
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  return (
    <EditorDialog label="Import telemetry measurements" close={close}>
      <form
        className="record-editor form-grid"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
        onKeyDownCapture={(e) => {
          if (modifierKey(e.nativeEvent, 's') || modifierKey(e.nativeEvent, 'Enter')) {
            e.preventDefault();
            e.stopPropagation();
            if (!e.repeat && !busy) e.currentTarget.requestSubmit();
          }
        }}
      >
        <header className="editor-toolbar">
          <h3>{prepared ? 'Review measurements' : 'Import measurements'}</h3>
          <button type="button" disabled={busy} onClick={close}>
            Close import
          </button>
        </header>
        <fieldset className="editor-body form-grid" disabled={busy}>
          {prepared ? (
            <>
              <p>
                {prepared.length} aggregate cells ·{' '}
                {prepared.reduce((n, s) => n + s.requests, 0).toLocaleString()} requests ·{' '}
                {prepared.reduce((n, s) => n + s.errors, 0).toLocaleString()} errors.
              </p>
              <p>
                {prepared.filter((s) => s.synthetic).length} cells are illustrative and will be
                excluded from the live view.
              </p>
              <p>
                Imported source data is immediately visible to authorised workspace members. This
                does not publish a website. Retries keep the same cell identity and revision;
                corrections increase the revision.
              </p>
              <div className="table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>Interval</th>
                      <th>Reporter</th>
                      <th>Requests</th>
                      <th>Errors</th>
                    </tr>
                  </thead>
                  <tbody>
                    {prepared.slice(0, 10).map((s) => (
                      <tr key={s.reporter + ':' + s.id}>
                        <td>{new Date(s.start).toLocaleString()}</td>
                        <td>{s.reporter}</td>
                        <td>{s.requests}</td>
                        <td>{s.errors}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <button type="button" onClick={() => setPrepared(null)}>
                Back to the payload
              </button>
            </>
          ) : (
            <>
              <p>
                Use complete five-minute aggregates from a reporting adapter. Review the payload
                before importing; raw logs and personal identifiers are not needed.
              </p>
              <label>
                Aggregate batch JSON
                <textarea
                  rows={12}
                  value={raw}
                  maxLength={500000}
                  onChange={(e) => setRaw(e.target.value)}
                  required
                />
              </label>
              <label>
                Or upload JSON
                <input
                  type="file"
                  accept="application/json,.json"
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    event.target.value = '';
                    if (!file) return;
                    if (file.size > 500000) {
                      setError('Import files must be smaller than 500 KB');
                      return;
                    }
                    void file
                      .text()
                      .then(setRaw)
                      .catch((e) => setError(e.message));
                  }}
                />
              </label>
              <button
                type="button"
                onClick={() =>
                  setRaw(JSON.stringify({ samples: telemetryDemo().samples.slice(0, 2) }, null, 2))
                }
              >
                Use two clearly marked example measurements
              </button>
            </>
          )}
        </fieldset>
        <footer className="editor-footer actions">
          {error && <p role="alert">{error}</p>}
          <button type="submit" className="button gold" disabled={busy || !raw}>
            {busy
              ? 'Importing…'
              : prepared
                ? 'Import reviewed measurements'
                : 'Review measurements'}
          </button>
          <button type="button" disabled={busy} onClick={close}>
            Cancel
          </button>
        </footer>
      </form>
    </EditorDialog>
  );
}
function Manager({ siteId, resourceId }: { siteId: string; resourceId: string }) {
  const state = useTelemetry(siteId, resourceId, true),
    [editor, setEditor] = useState(false),
    [importing, setImporting] = useState(false),
    [notice, setNotice] = useState('');
  const path = `sites/${siteId}/resources/${resourceId}/telemetry`,
    data = state.data;
  async function saved() {
    await state.refresh();
    setNotice('Telemetry source saved. Refresh the preview if its connection reports an error.');
  }
  return (
    <section className="form-grid">
      <div className="builder-stage-heading">
        <span className="eyebrow">TELEMETRY SOURCE</span>
        <h3>Connect geography to service health</h3>
        <p>Configure regions first, then report aggregates from your CDN or monitoring adapter.</p>
      </div>
      {notice && <p role="status">{notice}</p>}
      <div className="actions">
        <button
          type="button"
          disabled={!data?.canEdit || state.loading || !!state.error}
          onClick={() => setEditor(true)}
        >
          Configure regions and customers
        </button>
        <button
          type="button"
          disabled={!data?.canEdit || state.loading || !!state.error}
          onClick={() => setImporting(true)}
        >
          Import aggregate measurements
        </button>
      </div>
      {data && (
        <details>
          <summary>Connect a reporting adapter</summary>
          <p>
            {data.integrationEnabled
              ? 'The integration endpoint is enabled.'
              : 'Set INTEGRATION_KEY on the API and gateway to enable server-to-server reporting.'}{' '}
            Keep that key in the reporter’s secret settings. It is never returned to this editor.
          </p>
          <pre>{`POST /api/integrations/telemetry/${siteId}/${resourceId}\nAuthorization: Bearer YOUR_INTEGRATION_KEY\nContent-Type: application/json\n\n{"samples":[ ... complete five-minute cells ... ]}`}</pre>
          <p>
            Each cell has a stable reporter/identity, an increasing correction revision, customer
            location, serving edge, CDN, service and customer group. Send disjoint traffic
            partitions; do not send both a provider total and its component regions as additional
            traffic.
          </p>
          <details>
            <summary>Adapter codes and latency buckets</summary>
            <pre>
              {JSON.stringify(
                {
                  locations: data.config.locations.map(({ id, name }) => ({ id, name })),
                  cdns: data.config.cdns,
                  services: data.config.services,
                  cohorts: data.config.cohorts,
                  latencyBucketUpperBoundsMs: [...latencyBounds, 'overflow'],
                },
                null,
                2,
              )}
            </pre>
          </details>
          <p>
            At most 200 cells per request, 5,000 cells per queried window and 100,000 retained cells
            per source. Old cells are pruned on ingestion after 30 days. Direct OTLP, cloud-account
            synchronisation and raw trace storage are not implemented.
          </p>
        </details>
      )}
      {editor && data && (
        <TelemetryConfigEditor
          data={data}
          path={path}
          onClose={() => setEditor(false)}
          onSaved={saved}
        />
      )}
      {importing && data && (
        <MeasurementImport
          data={data}
          path={path}
          onClose={() => setImporting(false)}
          onSaved={saved}
        />
      )}
      <TelemetryExplorer siteId={siteId} resourceId={resourceId} title="Source preview" editing />
    </section>
  );
}
export function TelemetryManager(props: { siteId: string; resourceId: string }) {
  return (
    <TelemetryScope editing>
      <Manager key={props.siteId + props.resourceId} {...props} />
    </TelemetryScope>
  );
}
