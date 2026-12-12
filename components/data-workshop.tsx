'use client';
import { TelemetryManager } from './telemetry-manager';
import { useEffect, useState } from 'react';
import { z } from 'zod';
import { request } from '@/lib/api';
import {
  resourceDefinition,
  activityFeatures,
  toggleActivityFeature,
  resourceSchema,
  resourcePresets,
  recordViews,
  type ResourceDefinition,
  type Resource,
  type RecordInput,
} from '@/lib/records';
import { csvRecords, candidateRecords, sourceCandidate } from '@/lib/source-import';
import { featureLabels } from '@/lib/record-activity';
import { GameRulesEditor } from './game-rules-editor';
import { GamePanel } from './game-panel';
import { EditorWorkspace } from './editor-workspace';
import { SourcePresetOptions } from './source-preset-options';
import { RecordView } from './app-records';
import { catalogueKind } from '@/lib/catalogue-kind';
import { EditorDialog } from './editor-dialog';
import { useUnsavedChanges } from './workspace-context';
import { modifierKey, historyKey, nativeUndoTarget, breakTextGroup } from '@/lib/editor-shortcuts';
import { useEditHistory } from './use-edit-history';
import { EditHistoryControls } from './edit-history-controls';
export function DataWorkshop({
  siteId,
  initialSourceId = '',
  onSelect,
}: {
  siteId: string;
  initialSourceId?: string;
  onSelect?: (id: string) => void;
}) {
  const [resources, setResources] = useState<Resource[]>([]),
    [selected, setSelected] = useState(initialSourceId),
    [revision, setRevision] = useState(0),
    [editing, setEditing] = useState(false),
    [startingDefinition, setStartingDefinition] = useState(''),
    [view, setView] = useState<(typeof recordViews)[number]>('cards'),
    [arrangement, setArrangement] = useState<'grid' | 'list'>('grid'),
    [automaticTiers, setAutomaticTiers] = useState(false),
    [error, setError] = useState(''),
    [notice, setNotice] = useState(''),
    [busy, setBusy] = useState(false),
    [epoch, setEpoch] = useState(0),
    [url, setUrl] = useState(''),
    [imports, setImports] = useState<RecordInput[]>([]),
    [owner, setOwner] = useState(false);
  useEffect(() => {
    const c = new AbortController();
    void request(`admin/sites/${siteId}/resources`, { signal: c.signal })
      .then((v) => {
        const items = z.object({ resources: z.array(resourceSchema) }).parse(v).resources;
        setResources(items);
        setSelected((old) => (items.some((i) => i.id === old) ? old : items[0]?.id || ''));
      })
      .catch((e) => {
        if (!c.signal.aborted) setError(e.message);
      });
    return () => c.abort();
  }, [siteId, epoch]);
  useEffect(() => {
    void request('accounts/me')
      .then((v) => setOwner(z.object({ role: z.string() }).parse(v).role === 'owner'))
      .catch(() => {});
  }, []);
  const resource = resources.find((r) => r.id === selected);
  const [draft, setDraft, draftEdits] = useEditHistory<ResourceDefinition>(
    structuredClone(resourcePresets.find((p) => p.id === 'notes')!.definition),
  );
  useEffect(() => {
    if (selected) onSelect?.(selected);
  }, [selected, onSelect]);
  useUnsavedChanges(editing && JSON.stringify(draft) !== startingDefinition, editing && busy);
  function closeEditor() {
    if (busy) return;
    if (
      JSON.stringify(draft) !== startingDefinition &&
      !window.confirm('Discard unsaved section settings?')
    )
      return;
    setEditing(false);
  }
  function change(fn: (d: ResourceDefinition) => void) {
    setDraft((d) => {
      const copy = structuredClone(d);
      fn(copy);
      return copy;
    });
  }
  async function save() {
    setBusy(true);
    setError('');
    try {
      const definition = resourceDefinition.parse(draft);
      if (
        definition.read === 'public' &&
        !window.confirm(
          'When connected to a page shared with anyone who has the link, entries, discussions and shared activity totals become readable, including future contributions. Personal notes and progress stay private. Allow these reads?',
        )
      )
        return;
      const result = resourceSchema.parse(
        await request(`admin/sites/${siteId}/resources` + (revision ? '/' + selected : ''), {
          method: revision ? 'PUT' : 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(revision ? { revision, definition } : definition),
        }),
      );
      setSelected(result.id);
      setEpoch((v) => v + 1);
      setEditing(false);
      setNotice(
        'Data source saved. Record permissions apply to the entries. Use Share to control access to the document.',
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save');
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="form-grid data-workshop">
      <h2>Sections &amp; apps</h2>
      <p>
        Create data once, then connect any number of page modules to it. Records stay separate from
        page drafts and design history. Your code preview has its own isolated database.
      </p>
      <div className="actions">
        <label>
          Data source
          <select
            value={selected}
            disabled={busy}
            onChange={(e) => {
              setSelected(e.target.value);
              setImports([]);
            }}
          >
            <option value="">Choose a source</option>
            {resources.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </select>
        </label>
        <button
          onClick={() => {
            const definition = structuredClone(
              resourcePresets.find((p) => p.id === 'notes')!.definition,
            );
            setRevision(0);
            draftEdits.reset(definition);
            setStartingDefinition(JSON.stringify(definition));
            setError('');
            setEditing(true);
          }}
        >
          Create data source
        </button>
        {resource && owner && (
          <button
            onClick={() => {
              const { id: _id, siteId: _siteId, revision, ...definition } = resource;
              void _id;
              void _siteId;
              setRevision(revision);
              draftEdits.reset(definition);
              setStartingDefinition(JSON.stringify(definition));
              setError('');
              setEditing(true);
            }}
          >
            Configure data source
          </button>
        )}
      </div>
      {error && <p role="alert">{error}</p>}
      {notice && (
        <p role="status" aria-label="Data operation">
          {notice}
        </p>
      )}
      {editing && (
        <EditorDialog label={revision ? 'Configure section' : 'Create section'} close={closeEditor}>
          <form
            className="panel form-grid record-editor"
            onKeyDown={(event) => {
              if (event.defaultPrevented || event.nativeEvent.isComposing) return;
              const direction = historyKey(event.nativeEvent);
              if (direction) {
                event.stopPropagation();
                event.nativeEvent.stopImmediatePropagation();
                if (nativeUndoTarget(event.target)) {
                  breakTextGroup();
                  return;
                }
                event.preventDefault();
                if (!busy && !event.repeat) draftEdits.step(direction);
                return;
              }
              if (!modifierKey(event.nativeEvent, 's') && !modifierKey(event.nativeEvent, 'Enter'))
                return;
              event.preventDefault();
              event.stopPropagation();
              if (!busy && !event.repeat) event.currentTarget.requestSubmit();
            }}
            onSubmit={(e) => {
              e.preventDefault();
              void save();
            }}
          >
            <header className="editor-toolbar">
              <h3>{revision ? 'Configure source' : 'New source'}</h3>
              <button type="button" disabled={busy} onClick={closeEditor}>
                Close settings
              </button>
            </header>
            <fieldset className="editor-body" disabled={busy}>
              {!revision && (
                <label>
                  Starting point
                  <select
                    defaultValue="notes"
                    onChange={(e) => {
                      const p = resourcePresets.find((p) => p.id === e.target.value)!;
                      setDraft(structuredClone(p.definition));
                      setView(p.view);
                      setArrangement(p.id === 'tiers' || p.id === 'ranked-tiers' ? 'list' : 'grid');
                      setAutomaticTiers(p.id === 'ranked-tiers');
                    }}
                  >
                    <SourcePresetOptions />
                  </select>
                </label>
              )}
              <label>
                Name
                <input
                  required
                  value={draft.name}
                  maxLength={100}
                  onChange={(e) =>
                    change((d) => {
                      d.name = e.target.value;
                    })
                  }
                />
              </label>
              <label>
                Description
                <textarea
                  value={draft.description}
                  maxLength={500}
                  onChange={(e) =>
                    change((d) => {
                      d.description = e.target.value;
                    })
                  }
                />
              </label>
              {draft.game && (
                <GameRulesEditor
                  value={draft.game}
                  siteId={siteId}
                  onChange={(game) =>
                    change((d) => {
                      d.game = game;
                    })
                  }
                />
              )}
              {draft.telemetry ? (
                <p>
                  Telemetry sources are private, shared editor data. Configure regions, customer
                  counts and reporting below.
                </p>
              ) : draft.conversations || draft.people ? (
                <p>
                  Rooms are private to selected participants. Entry fields and public access do not
                  apply to conversations.
                </p>
              ) : (
                <>
                  <label>
                    Entry lookup catalogue
                    <select
                      value={catalogueKind(draft)}
                      onChange={(e) =>
                        change((d) => {
                          d.lookup = e.target.value as typeof d.lookup;
                        })
                      }
                    >
                      <option value="none">No catalogue · write manually</option>
                      <option value="film">Films</option>
                      <option value="music">Music</option>
                      <option value="image">Images</option>
                      <option value="problem">Coding problems</option>
                    </select>
                  </label>
                  <details>
                    <summary>Community features</summary>
                    <p>
                      Enable only the behaviours this source needs. Participation uses invited
                      accounts.
                    </p>
                    {activityFeatures.map((feature) => (
                      <label key={feature}>
                        <input
                          type="checkbox"
                          checked={draft.features?.includes(feature) || false}
                          onChange={(e) =>
                            change((d) => {
                              d.features = toggleActivityFeature(
                                d.features || [],
                                feature,
                                e.target.checked,
                              );
                            })
                          }
                        />
                        {featureLabels[feature]}
                      </label>
                    ))}
                  </details>
                  <details>
                    <summary>Fields and access</summary>
                    <p>
                      Existing field types and choices stay compatible with saved records. New
                      optional fields can be added.
                    </p>
                    {draft.fields.map((f, i) => (
                      <div className="resource-field" key={i}>
                        <label>
                          Field name
                          <input
                            value={f.label}
                            onChange={(e) =>
                              change((d) => {
                                d.fields[i].label = e.target.value;
                              })
                            }
                          />
                        </label>
                        <label>
                          Field key
                          <input
                            value={f.id}
                            onChange={(e) =>
                              change((d) => {
                                d.fields[i].id = e.target.value;
                              })
                            }
                          />
                        </label>
                        <label>
                          Field type
                          <select
                            value={f.type}
                            onChange={(e) =>
                              change((d) => {
                                d.fields[i].type = e.target.value as typeof f.type;
                              })
                            }
                          >
                            {[
                              'text',
                              'longtext',
                              'number',
                              'date',
                              'url',
                              'image',
                              'audio',
                              'video',
                              'boolean',
                              'select',
                              'ingredients',
                              'steps',
                              'gallery',
                            ].map((v) => (
                              <option key={v}>{v}</option>
                            ))}
                          </select>
                        </label>
                        {f.type === 'select' && (
                          <label>
                            Choices, one per line
                            <textarea
                              value={f.options?.join('\n') || ''}
                              onChange={(e) =>
                                change((d) => {
                                  d.fields[i].options = e.target.value.split('\n');
                                })
                              }
                            />
                          </label>
                        )}
                        <label className="inline">
                          <input
                            type="checkbox"
                            checked={f.required}
                            onChange={(e) =>
                              change((d) => {
                                d.fields[i].required = e.target.checked;
                              })
                            }
                          />
                          Required
                        </label>
                        <button
                          type="button"
                          onClick={() =>
                            change((d) => {
                              d.fields.splice(i, 1);
                            })
                          }
                        >
                          Remove field
                        </button>
                      </div>
                    ))}
                    <button
                      type="button"
                      disabled={draft.fields.length >= 20}
                      onClick={() =>
                        change((d) => {
                          d.fields.push({
                            id: 'field-' + crypto.randomUUID().slice(0, 8),
                            label: 'New field',
                            type: 'text',
                            required: false,
                          });
                        })
                      }
                    >
                      Add field
                    </button>
                    <label>
                      Who can read?
                      <select
                        disabled={!owner}
                        value={draft.read}
                        onChange={(e) =>
                          change((d) => {
                            d.read = e.target.value as typeof d.read;
                          })
                        }
                      >
                        <option value="workspace">Signed-in workspace members</option>
                        <option value="public">
                          Anyone with the link, when the document is shared
                        </option>
                      </select>
                    </label>
                    <label>
                      Who can add entries?
                      <select
                        value={draft.write}
                        onChange={(e) =>
                          change((d) => {
                            d.write = e.target.value as typeof d.write;
                          })
                        }
                      >
                        <option value="editors">Owners and editors</option>
                        <option value="members">All invited members</option>
                      </select>
                    </label>
                    <label>
                      Record visibility
                      <select
                        value={draft.scope}
                        onChange={(e) =>
                          change((d) => {
                            d.scope = e.target.value as typeof d.scope;
                          })
                        }
                      >
                        <option value="all">Share all records in this source</option>
                        <option value="own">
                          Each member sees their own; owners administer all
                        </option>
                      </select>
                    </label>
                  </details>
                </>
              )}
            </fieldset>
            <footer className="editor-footer actions">
              {error && <p role="alert">{error}</p>}
              <button className="button gold" type="submit" disabled={busy}>
                Save data source
              </button>
              <button type="button" disabled={busy} onClick={closeEditor}>
                Cancel
              </button>
              <EditHistoryControls action="settings edit" {...draftEdits} disabled={busy} />
            </footer>
          </form>
        </EditorDialog>
      )}
      {resource && (
        <>
          {!resource.telemetry &&
            !resource.game &&
            !resource.project &&
            !resource.conversations &&
            !resource.people && (
              <>
                <details className="panel">
                  <summary>Import records with review</summary>
                  <p>
                    Import a CSV, including an extracted Letterboxd diary, ratings or review CSV.
                    The first row supplies field names. Import up to 100 entries at once. Duplicate
                    source URLs are skipped; existing records are preserved.
                  </p>
                  <label>
                    Choose CSV
                    <input
                      type="file"
                      disabled={busy}
                      accept=".csv,text/csv"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        e.target.value = '';
                        if (!f) return;
                        setError('');
                        setImports([]);
                        if (f.size > 900000) {
                          setError('CSV imports must be under 900 KB');
                          return;
                        }
                        setBusy(true);
                        void f
                          .text()
                          .then((csv) => setImports(csvRecords(csv, resource)))
                          .catch((e) => setError(e.message))
                          .finally(() => setBusy(false));
                      }}
                    />
                  </label>
                  <p>
                    Owners can inspect public HTML or RSS/Atom feeds on enabled source hosts. Robots
                    policies, network limits and source refusals are respected. Images remain source
                    links until you upload an image you can use.
                  </p>
                  <label>
                    Public source URL
                    <input
                      type="url"
                      value={url}
                      onChange={(e) => setUrl(e.target.value)}
                      placeholder="https://letterboxd.com/your-name/rss/"
                    />
                  </label>
                  <button
                    disabled={busy || !owner}
                    onClick={() => {
                      setBusy(true);
                      setError('');
                      setImports([]);
                      void request('admin/sources/inspect', {
                        method: 'POST',
                        headers: { 'content-type': 'application/json' },
                        body: JSON.stringify({ url }),
                      })
                        .then((v) =>
                          setImports(
                            candidateRecords(
                              z.object({ candidates: z.array(sourceCandidate) }).parse(v)
                                .candidates,
                              resource,
                            ),
                          ),
                        )
                        .catch((e) => setError(e.message))
                        .finally(() => setBusy(false));
                    }}
                  >
                    Inspect source
                  </button>
                  {imports.length > 0 && (
                    <div className="import-record-review">
                      <h3>Review {imports.length} entries</h3>
                      <p>
                        These will be written to {resource.name}.{' '}
                        {resource.read === 'public'
                          ? 'This source may be visible to visitors.'
                          : ''}
                      </p>
                      {imports.map((r, i) => (
                        <article key={i}>
                          <strong>{r.title}</strong>
                          <p>{r.body.slice(0, 220)}</p>
                          {r.sourceUrl && <small>{r.sourceUrl}</small>}
                          <button
                            onClick={() => setImports((rows) => rows.filter((_, j) => j !== i))}
                          >
                            Exclude {r.title}
                          </button>
                        </article>
                      ))}
                      <button
                        disabled={busy}
                        onClick={() => {
                          setBusy(true);
                          setError('');
                          void request(`admin/sites/${siteId}/resources/${resource.id}/import`, {
                            method: 'POST',
                            headers: { 'content-type': 'application/json' },
                            body: JSON.stringify({ records: imports }),
                          })
                            .then((v) => {
                              const created = z.object({ created: z.number() }).parse(v).created;
                              setNotice(
                                `${created} entries imported; duplicate imported entries were skipped.`,
                              );
                              setImports([]);
                              setEpoch((v) => v + 1);
                            })
                            .catch((e) => setError(e.message))
                            .finally(() => setBusy(false));
                        }}
                      >
                        Import reviewed entries
                      </button>
                      <button disabled={busy} onClick={() => setImports([])}>
                        Cancel import
                      </button>
                    </div>
                  )}
                </details>
                <label>
                  View data as
                  <select value={view} onChange={(e) => setView(e.target.value as typeof view)}>
                    {recordViews.map((v) => (
                      <option key={v}>{v}</option>
                    ))}
                  </select>
                </label>
                {view === 'board' && (
                  <label>
                    Board layout
                    <select
                      value={arrangement}
                      onChange={(e) => setArrangement(e.target.value as 'grid' | 'list')}
                    >
                      <option value="grid">Columns</option>
                      <option value="list">Tier rows</option>
                    </select>
                  </label>
                )}
                {view === 'board' && resource.features?.includes('ranking') && (
                  <label>
                    <input
                      type="checkbox"
                      checked={automaticTiers}
                      onChange={(e) => setAutomaticTiers(e.target.checked)}
                    />
                    Assign tiers from relative ratings
                  </label>
                )}
              </>
            )}
          {resource.telemetry ? (
            <TelemetryManager siteId={siteId} resourceId={resource.id} />
          ) : resource.project ? (
            <EditorWorkspace instanceId="data-workshop" siteId={siteId} resourceId={resource.id} />
          ) : resource.game ? (
            <GamePanel key={resource.id + epoch} siteId={siteId} resourceId={resource.id} />
          ) : (
            <RecordView
              design={automaticTiers ? { automaticTiers: true } : undefined}
              key={resource.id + '-' + epoch + '-' + automaticTiers}
              siteId={siteId}
              resourceId={resource.id}
              view={view}
              layout={arrangement}
            />
          )}
        </>
      )}
    </div>
  );
}
