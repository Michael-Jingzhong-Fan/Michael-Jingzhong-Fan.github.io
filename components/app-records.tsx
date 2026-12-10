'use client';
import { useEffect, useState } from 'react';
import { useRevealEditor } from './use-reveal-editor';
import { useUnsavedChanges } from './workspace-context';
import { z } from 'zod';
import { request, download } from '@/lib/api';
import Link from 'next/link';
import {
  resourceSchema,
  resourcePresets,
  recordViews,
  type Resource,
  type RecordInput,
  type AppRecord,
} from '@/lib/records';
import { SourcePresetOptions } from './source-preset-options';
import { RelativeRanking } from './relative-ranking';
import { useRecordData } from './use-record-data';
import { RecordDesignEditor } from './record-design-editor';
import { PeopleDirectory } from './people-directory';
import { ConversationRooms } from './conversation-rooms';
import { EntryDrafts, stageEntry } from './entry-drafts';
import { RecordForm } from './record-form';
export { RecordForm } from './record-form';
import { RecordCard } from './record-card';
import { RecordCollection } from './record-collection';
import { resolveRecordField, type RecordDesign } from '@/lib/record-design';
import { saveRecord, deleteRecord } from '@/lib/record-client';
import type { ModuleSettings } from '@/lib/site-modules';
import { siteBase } from '@/lib/site-links';
import { workspaceHref } from '@/lib/workspace-navigation';
export function ResourceSetup({
  siteId,
  value,
  onChange,
  gamesOnly = false,
  projectsOnly = false,
  telemetryOnly = false,
}: {
  gamesOnly?: boolean;
  projectsOnly?: boolean;
  telemetryOnly?: boolean;
  siteId: string;
  value: ModuleSettings;
  onChange: (v: ModuleSettings) => void;
}) {
  const [entryOptions, setEntryOptions] = useState<{ id: string; title: string; source: string }[]>(
    [],
  );
  const [entryQuery, setEntryQuery] = useState('');
  const [otherSources, setOtherSources] = useState(false);
  const [resources, setResources] = useState<Resource[]>([]),
    [preset, setPreset] = useState(
      telemetryOnly
        ? 'edge-observatory'
        : projectsOnly
          ? 'editor-workspace'
          : gamesOnly
            ? 'castle-strategy'
            : resourcePresets.some((p) => p.id === value.resourcePreset)
              ? value.resourcePreset!
              : 'notes',
    ),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false),
    [reload, setReload] = useState(0);
  useUnsavedChanges(false, busy, true);
  const application = resourcePresets.find((p) => p.id === value.resourcePreset);
  function compatible(r: Resource) {
    if (!application || otherSources || r.id === value.resourceId) return true;
    const expected = application.definition;
    return (
      !!r.conversations === !!expected.conversations &&
      !!r.people === !!expected.people &&
      expected.fields.every((field) =>
        r.fields.some((candidate) => candidate.id === field.id && candidate.type === field.type),
      )
    );
  }
  useEffect(() => {
    const c = new AbortController();
    void request(`admin/sites/${siteId}/resources`, { signal: c.signal })
      .then((v) => {
        if (!c.signal.aborted)
          setResources(z.object({ resources: z.array(resourceSchema) }).parse(v).resources);
      })
      .catch((e) => {
        if (!c.signal.aborted) setError(e.message);
      });
    return () => c.abort();
  }, [siteId, reload]);
  useEffect(() => {
    if (!value.resourceId || projectsOnly || gamesOnly || telemetryOnly) return;
    const c = new AbortController();
    void request(
      `sites/${siteId}/resources/${value.resourceId}?limit=100&q=${encodeURIComponent(entryQuery)}`,
      { signal: c.signal },
    )
      .then((v) => {
        if (!c.signal.aborted)
          setEntryOptions(
            z
              .object({ records: z.array(z.object({ id: z.uuid(), title: z.string() })) })
              .parse(v)
              .records.map((r) => ({ ...r, source: value.resourceId! })),
          );
      })
      .catch((e) => {
        if (!c.signal.aborted) setError('Entries could not be loaded: ' + e.message);
      });
    return () => c.abort();
  }, [value.resourceId, siteId, projectsOnly, gamesOnly, telemetryOnly, entryQuery]);
  return (
    <div className="form-grid">
      <label>
        {value.resourcePreset ? 'Entries for this application' : 'Data source'}
        <select
          value={value.resourceId || ''}
          onChange={(e) => {
            const next = { ...value };
            delete next.recordId;
            setEntryQuery('');
            if (e.target.value) next.resourceId = e.target.value;
            else delete next.resourceId;
            onChange(next);
          }}
        >
          <option value="">Choose or create data</option>
          {resources
            .filter(compatible)
            .filter((r) =>
              telemetryOnly
                ? !!r.telemetry
                : projectsOnly
                  ? !!r.project
                  : gamesOnly
                    ? !!r.game
                    : !r.game && !r.project && !r.telemetry,
            )
            .map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
        </select>
      </label>
      {value.resourceId && !gamesOnly && !projectsOnly && !telemetryOnly && (
        <Link
          target="_blank"
          rel="noreferrer"
          href={workspaceHref('write', { siteId, sourceId: value.resourceId })}
        >
          Edit entries ↗
        </Link>
      )}
      {application && (
        <details>
          <summary>Other data connections · advanced</summary>
          <label className="inline">
            <input
              type="checkbox"
              checked={otherSources}
              onChange={(e) => setOtherSources(e.target.checked)}
            />
            Show sections with a different structure
          </label>
        </details>
      )}
      {!telemetryOnly &&
        !gamesOnly &&
        !projectsOnly &&
        !(
          resources.find((r) => r.id === value.resourceId)?.conversations ||
          resources.find((r) => r.id === value.resourceId)?.people
        ) && (
          <>
            <label>
              Find an entry to embed
              <input
                type="search"
                value={entryQuery}
                onChange={(e) => setEntryQuery(e.target.value)}
                placeholder="Search this section, or leave blank"
                maxLength={200}
              />
            </label>
            <label>
              Display entries
              <select
                value={value.recordId || ''}
                onChange={(e) => {
                  const next = { ...value };
                  if (e.target.value) next.recordId = e.target.value;
                  else delete next.recordId;
                  onChange(next);
                }}
              >
                <option value="">Entire section</option>
                {value.recordId &&
                  !entryOptions.some(
                    (r) => r.id === value.recordId && r.source === value.resourceId,
                  ) && <option value={value.recordId}>Previously selected entry</option>}
                {entryOptions
                  .filter((r) => r.source === value.resourceId)
                  .map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.title}
                    </option>
                  ))}
              </select>
            </label>
            <label>
              Show as
              <select
                value={value.recordView || 'cards'}
                onChange={(e) =>
                  onChange({ ...value, recordView: e.target.value as (typeof recordViews)[number] })
                }
              >
                {recordViews.map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </select>
            </label>
            <RecordDesignEditor
              value={value.recordDesign}
              resource={resources.find((r) => r.id === value.resourceId)}
              onChange={(design) => {
                const next = { ...value };
                if (design) next.recordDesign = design;
                else delete next.recordDesign;
                onChange(next);
              }}
            />
          </>
        )}
      <details open={value.resourcePreset && !value.resourceId ? true : undefined}>
        <summary>
          {value.resourcePreset ? 'Set up this application' : 'Create a data source'}
        </summary>
        <label>
          Starting point
          <select value={preset} onChange={(e) => setPreset(e.target.value)}>
            <SourcePresetOptions
              presets={resourcePresets.filter((p) =>
                application
                  ? p.id === application.id
                  : telemetryOnly
                    ? !!p.definition.telemetry
                    : projectsOnly
                      ? !!p.definition.project
                      : gamesOnly
                        ? !!p.definition.game
                        : !p.definition.game && !p.definition.project && !p.definition.telemetry,
              )}
            />
          </select>
        </label>
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            setBusy(true);
            setError('');
            const p = resourcePresets.find((p) => p.id === preset)!;
            void request(`admin/sites/${siteId}/resources`, {
              method: 'POST',
              headers: { 'content-type': 'application/json' },
              body: JSON.stringify(p.definition),
            })
              .then((v) => {
                const r = resourceSchema.parse(v);
                const next = { ...value, resourceId: r.id, recordView: p.view };
                delete next.recordId;
                setEntryQuery('');
                onChange(next);
                setReload((v) => v + 1);
              })
              .catch((e) => setError(e.message))
              .finally(() => setBusy(false));
          }}
        >
          Create and connect data
        </button>
      </details>
      <small>
        Records are saved independently of page designs. Everyone in a code preview uses its
        isolated test database.
      </small>
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
export function RecordView({
  siteId,
  resourceId,
  recordId,
  view = 'cards',
  title,
  base,
  layout = 'grid',
  design,
  management = false,
  refreshKey = 0,
  onReviewDrafts,
}: {
  siteId: string;
  resourceId?: string;
  recordId?: string;
  view?: (typeof recordViews)[number];
  title?: string;
  base?: string;
  layout?: 'grid' | 'list';
  design?: RecordDesign;
  /** A focused entry list reuses the same editing and draft contracts as published collections. */
  management?: boolean;
  refreshKey?: number;
  onReviewDrafts?: () => void;
}) {
  const [notice, setNotice] = useState('');
  const noticeRef = useRevealEditor(notice);
  const [error, setError] = useState(''),
    [query, setQuery] = useState(''),
    [filters, setFilters] = useState({
      field: '',
      choice: '',
      personal: '',
      sort: '',
      order: '',
      following: '',
    }),
    [offset, setOffset] = useState(0),
    [epoch, setEpoch] = useState(0),
    [busy, setBusy] = useState(false),
    [form, setForm] = useState<{ initial: RecordInput; record?: AppRecord } | null>(null),
    [profile, setProfile] = useState(0),
    [message, setMessage] = useState(''),
    [month, setMonth] = useState(() => new Date().toISOString().slice(0, 7));
  const { data, loadError, needsSignIn } = useRecordData(
    siteId,
    resourceId,
    query,
    offset,
    epoch + refreshKey,
    new URLSearchParams(
      Object.fromEntries(
        Object.entries({ ...filters, ...(recordId ? { record: recordId } : {}) }).filter(
          ([k, v]) => k !== 'following' || v,
        ),
      ),
    ).toString(),
  );
  const path = `admin/sites/${siteId}/resources/${resourceId}`;
  useEffect(() => {
    if (view !== 'chat' || form || data?.resource.conversations) return;
    const timer = setInterval(() => {
      if (!document.hidden) setEpoch((v) => v + 1);
    }, 5000);
    return () => clearInterval(timer);
  }, [view, form, data?.resource.conversations]);
  async function save(input: RecordInput) {
    setNotice('');
    setBusy(true);
    setError('');
    try {
      if (data && (management || data.resource.read === 'public'))
        await stageEntry(data.resource, input, form?.record);
      else await saveRecord(path, input, form?.record);
      setForm(null);
      setNotice(
        management || data?.resource.read === 'public'
          ? 'Private draft saved. Review Drafts & publishing before updating the visible entry.'
          : 'Entry saved.',
      );
      setOffset(0);
      setEpoch((v) => v + 1);
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Save failed');
      return false;
    } finally {
      setBusy(false);
    }
  }
  async function move(record: AppRecord, field: string, stage: string) {
    setBusy(true);
    setError('');
    try {
      await saveRecord(
        path,
        {
          title: record.title,
          body: record.body,
          sourceUrl: record.sourceUrl,
          catalog: record.catalog,
          values: { ...record.values, [field]: stage },
        },
        record,
      );
      setEpoch((v) => v + 1);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Move failed');
    } finally {
      setBusy(false);
    }
  }
  if (!resourceId)
    return (
      <section className="container panel">
        <h2>{title || 'Live application'}</h2>
        <p>Connect a data source in Configure to activate this module.</p>
      </section>
    );
  if (!data || data.resource.id !== resourceId)
    return (
      <section className="container panel">
        <h2>{title || 'Live application'}</h2>
        <p role={error || loadError ? 'alert' : 'status'}>
          {error || loadError || 'Loading records…'}
        </p>
        {needsSignIn && (
          <Link className="button gold" href="/studio/account">
            Sign in
          </Link>
        )}
      </section>
    );
  const total = loadError ? 0 : data.total;
  const resource = data.resource,
    records = loadError ? [] : data.records.filter((r) => !recordId || r.id === recordId),
    stageField = resolveRecordField(resource, design, 'group'),
    dateField = resolveRecordField(resource, design, 'date');
  function edit(r: AppRecord) {
    setError('');
    setForm({
      record: r,
      initial: {
        title: r.title,
        body: r.body,
        values: r.values,
        sourceUrl: r.sourceUrl,
        catalog: r.catalog,
      },
    });
  }
  function card(r: AppRecord) {
    return (
      <RecordCard
        key={r.id}
        record={r}
        resource={resource}
        view={view}
        design={design}
        base={base ?? siteBase(siteId)}
        busy={busy}
        onEdit={() => edit(r)}
        onDelete={() => {
          if (
            !window.confirm(
              `Delete “${r.title}”? This removes the shared entry everywhere it is displayed.`,
            )
          )
            return;
          setBusy(true);
          setError('');
          void deleteRecord(path, r)
            .then(() => setEpoch((v) => v + 1))
            .catch((e) => setError(e.message))
            .finally(() => setBusy(false));
        }}
      />
    );
  }
  const entryEditor = form ? (
    <RecordForm
      key={form.record?.id || 'new'}
      resource={resource}
      editing={!!form.record}
      initial={form.initial}
      onSave={(v) => void save(v)}
      onCancel={() => setForm(null)}
      busy={busy}
      error={error}
    />
  ) : null;
  const feedback = notice ? (
    <div
      className="record-feedback"
      ref={noticeRef as React.RefObject<HTMLDivElement>}
      role="status"
    >
      <p>{notice}</p>
      {management && onReviewDrafts && (
        <button type="button" onClick={onReviewDrafts}>
          Review drafts
        </button>
      )}
      <button type="button" onClick={() => setNotice('')}>
        Dismiss message
      </button>
    </div>
  ) : null;
  if (recordId)
    return (
      <section className="container embedded-entry" aria-label={title || 'Embedded entry'}>
        {(error || loadError) && <p role="alert">{error || loadError}</p>}
        {feedback}
        {records.map(card)}
        {!records.length && <p>This entry is unavailable or private.</p>}
        {data.canCreate && (
          <EntryDrafts
            resource={resource}
            recordId={recordId}
            epoch={epoch}
            onPublished={() => setEpoch((v) => v + 1)}
          />
        )}
        {entryEditor}
      </section>
    );
  if (resource.people) return <PeopleDirectory key={resource.id} resource={resource} />;
  if (resource.conversations)
    return <ConversationRooms key={resource.id} resource={resource} heading={title} />;
  return (
    <section
      className={`container live-records view-${view} layout-${layout}${management ? ' management-records' : ''}`}
      aria-label={title || resource.name}
    >
      {feedback}
      <header className="records-heading">
        <div>
          <small>
            {resource.read === 'public' ? 'Public section' : 'Private section'}
            {resource.scope === 'own' ? ' · Your personal entries' : ''}
          </small>
          <h2>{title || resource.name}</h2>
          <p>{resource.description}</p>
        </div>
        <div className="actions">
          {resource.features?.includes('ranking') && (
            <RelativeRanking resource={resource} onSaved={() => setEpoch((v) => v + 1)} />
          )}
          {data.canCreate && !management && (
            <button
              className="button gold"
              disabled={busy || !!form}
              onClick={() => {
                setError('');
                setForm({
                  initial: {
                    title: '',
                    body: '',
                    values:
                      filters.field && filters.choice ? { [filters.field]: filters.choice } : {},
                  },
                });
              }}
            >
              Add entry
            </button>
          )}
          <details className="collection-tools">
            <summary>More tools</summary>
            <div className="form-grid">
              <button type="button" onClick={() => setEpoch((v) => v + 1)}>
                Refresh entries
              </button>{' '}
              <button
                onClick={() =>
                  download(resource.name + '-page.json', {
                    resource,
                    records: records.map(({ canEdit: _canEdit, ...r }) => {
                      void _canEdit;
                      return r;
                    }),
                  })
                }
              >
                Export displayed entries
              </button>
            </div>
          </details>
        </div>
      </header>
      <label>
        Search entries
        <input
          type="search"
          value={query}
          maxLength={200}
          onChange={(e) => {
            setQuery(e.target.value);
            setOffset(0);
            setProfile(0);
          }}
        />
      </label>
      {stageField &&
        !(view === 'board' && design?.automaticTiers && resource.features?.includes('ranking')) && (
          <label>
            {stageField.label}
            <select
              aria-label={'Filter ' + stageField.label}
              value={filters.choice}
              onChange={(e) => {
                setFilters({
                  ...filters,
                  field: e.target.value ? stageField.id : '',
                  choice: e.target.value,
                });
                setOffset(0);
                setProfile(0);
              }}
            >
              <option value="">All</option>
              {stageField.options?.map((v) => (
                <option key={v}>{v}</option>
              ))}
            </select>
          </label>
        )}
      <details>
        <summary>Filter and sort entries</summary>
        <label>
          Sort entries
          <select
            value={
              filters.sort.startsWith('field-') ? filters.sort + ':' + filters.order : filters.sort
            }
            onChange={(e) => {
              const [sort, order = ''] = e.target.value.split(':');
              setFilters({ ...filters, sort, order });
              setOffset(0);
              setProfile(0);
            }}
          >
            <option value="">Automatic order</option>
            {resource.features?.includes('ranking') && (
              <option value="ranking">Relative rating</option>
            )}
            <option value="updated">Recently updated</option>
            <option value="newest">Newest first</option>
            <option value="oldest">Oldest first</option>
            <option value="title">Title</option>
            {resource.fields
              .filter((f) => ['number', 'date'].includes(f.type))
              .flatMap((f) => [
                <option key={f.id + 'asc'} value={'field-asc:' + f.id}>
                  {f.label}: ascending
                </option>,
                <option key={f.id + 'desc'} value={'field-desc:' + f.id}>
                  {f.label}: descending
                </option>,
              ])}
          </select>
        </label>
        {resource.features?.includes('tracking') && (
          <label>
            Personal list
            <select
              value={filters.personal}
              onChange={(e) => {
                setFilters({ ...filters, personal: e.target.value });
                setOffset(0);
                setProfile(0);
              }}
            >
              {[
                ['', 'All entries'],
                ['saved', 'My saved entries'],
                ['planned', 'My planned entries'],
                ['in-progress', 'My in-progress entries'],
                ['completed', 'My completed entries'],
                ['on-hold', 'My on-hold entries'],
                ['dropped', 'My dropped entries'],
              ].map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        )}
      </details>
      {!!data.peopleDirectories.length && (
        <label>
          Show posts from
          <select
            value={filters.following}
            onChange={(e) => {
              setFilters({ ...filters, following: e.target.value });
              setOffset(0);
            }}
          >
            <option value="">Everyone in this source</option>
            {data.peopleDirectories.map((p) => (
              <option key={p.id} value={p.id}>
                People I follow in {p.name}
              </option>
            ))}
          </select>
        </label>
      )}
      {(error || loadError) && <p role="alert">{error || loadError}</p>}
      {needsSignIn && (
        <Link className="button gold" href="/studio/account">
          Sign in
        </Link>
      )}
      {data.canCreate &&
        !management &&
        !resource.project &&
        !resource.game &&
        (view !== 'chat' || resource.read === 'public') && (
          <EntryDrafts
            resource={resource}
            epoch={epoch}
            onPublished={() => setEpoch((v) => v + 1)}
          />
        )}
      {entryEditor}
      {view === 'chat' && data.canCreate && !form && !resource.fields.some((f) => f.required) && (
        <form
          className="panel form-grid chat-composer"
          onSubmit={(e) => {
            e.preventDefault();
            if (!message.trim()) return;
            void save({
              title: Array.from(message.trim()).slice(0, 80).join(''),
              body: message.trim(),
              values: filters.field && filters.choice ? { [filters.field]: filters.choice } : {},
            }).then((ok) => {
              if (ok) setMessage('');
            });
          }}
        >
          <label>
            Message
            <textarea
              value={message}
              maxLength={5000}
              required
              disabled={busy}
              onChange={(e) => setMessage(e.target.value)}
            />
          </label>
          <small>
            {resource.read === 'public'
              ? 'Messages are saved as private drafts. Review them in Drafts & publishing before sharing.'
              : 'Messages are visible to the invited members who can read this source.'}
          </small>
          <button className="button gold" disabled={busy || !message.trim()}>
            {resource.read === 'public' ? 'Save message draft' : 'Send message'}
          </button>
        </form>
      )}
      {view === 'board' && design?.automaticTiers && resource.features?.includes('ranking') && (
        <p>Tiers follow relative ratings. Use Rank entries to change placement and spacing.</p>
      )}
      <RecordCollection
        resource={resource}
        summary={management}
        automaticTiers={design?.automaticTiers}
        records={records}
        view={view}
        busy={busy}
        stageField={stageField}
        dateField={dateField}
        imageField={resolveRecordField(resource, design, 'image')}
        card={card}
        onEdit={edit}
        move={move}
        month={month}
        setMonth={setMonth}
        profile={profile}
        setProfile={setProfile}
      />
      {!records.length && <p>No entries yet.</p>}
      {view === 'board' && !stageField && <p>Add a choice field to use board lanes.</p>}
      {view === 'calendar' && !dateField && <p>Add a date field to use a calendar.</p>}
      <div className="records-pagination">
        <span>
          {total ? offset + 1 : 0}–{Math.min(offset + records.length, total)} of {total} entries
        </span>
        <button
          disabled={offset === 0}
          onClick={() => {
            setOffset((v) => Math.max(0, v - 50));
            setProfile(0);
          }}
        >
          Previous entries
        </button>
        <button
          disabled={offset + records.length >= total}
          onClick={() => {
            setOffset((v) => v + 50);
            setProfile(0);
          }}
        >
          Next entries
        </button>
      </div>
    </section>
  );
}
