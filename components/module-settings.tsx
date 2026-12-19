'use client';
import { ImageCropper } from './image-cropper';
import { TextWrappingControls } from './text-wrapping-controls';
import { useState } from 'react';
import { useUnsavedChanges } from './workspace-context';
import { telemetryViews, telemetryLayouts } from '@/lib/telemetry';
import { MailingListSetup } from './mailing-list';
import { editorSyntaxes } from '@/lib/project-files';
import { GamePartPicker } from './game-panel';
import type { SiteDefinition, SiteBlock } from '@/lib/site-builder';
import studioKernel from '@/lib/studio-kernel.json';
import {
  moduleSettings,
  interfaceFrames,
  interfaceParts,
  type ModuleSettings,
} from '@/lib/site-modules';
import { MediaFileInput } from './media-file-input';
import { uploadImage, uploadVideo, uploadAudio } from '@/lib/media-upload';
import { ResourceSetup } from './app-records';
import { NavigationLinksEditor } from './navigation-links-editor';
import { columnLabel, parseCsv } from '@/lib/spreadsheet';
export function ModuleSettingsEditor({
  kind,
  value,
  onChange,
  siteId,
  site,
  targets = [],
  contentOnly = false,
  layoutOnly = false,
  appearanceExpanded = false,
  navigation,
}: {
  kind: SiteBlock['kind'];
  site?: SiteDefinition;
  targets?: { id: string; title: string }[];
  siteId?: string;
  value: ModuleSettings;
  contentOnly?: boolean;
  layoutOnly?: boolean;
  appearanceExpanded?: boolean;
  navigation?: SiteDefinition['navigation'];
  onChange: (s: ModuleSettings) => void;
}) {
  const [error, setError] = useState(''),
    [busy, setBusy] = useState(false);
  useUnsavedChanges(false, busy, true);
  function change(patch: Partial<ModuleSettings>) {
    onChange({ ...value, ...patch });
  }
  return (
    <div className="module-settings form-grid">
      {value.textWrap && (
        <TextWrappingControls
          value={value.textWrap}
          onChange={(textWrap) =>
            change({
              textWrap,
              wrapPosition:
                textWrap === 'left'
                  ? { x: 0, y: 0 }
                  : textWrap === 'right'
                    ? { x: 100, y: 0 }
                    : textWrap === 'above'
                      ? undefined
                      : value.wrapPosition,
            })
          }
        />
      )}
      {!layoutOnly && (
        <>
          {['links', 'button'].includes(kind) && (
            <label>
              Link appearance
              <select
                value={value.linkPreview || 'auto'}
                onChange={(e) =>
                  change({ linkPreview: e.target.value as ModuleSettings['linkPreview'] })
                }
              >
                <option value="auto">Automatic destination preview</option>
                <option value="custom">Custom image and link</option>
                <option value="none">Text link only</option>
              </select>
            </label>
          )}
          {kind === 'journal-feed' && (
            <>
              <label>
                Maximum entries (leave empty for searchable journal)
                <input
                  type="number"
                  min={1}
                  max={60}
                  value={value.contentLimit || ''}
                  onChange={(e) =>
                    change({ contentLimit: e.target.value ? Number(e.target.value) : undefined })
                  }
                />
              </label>
              <label className="inline">
                <input
                  type="checkbox"
                  checked={value.contentFeatured || false}
                  onChange={(e) => change({ contentFeatured: e.target.checked })}
                />
                Featured entries first
              </label>
            </>
          )}
          {['personal-entry-tools', 'personal-artwork'].includes(kind) && (
            <details>
              <summary>Entry connection</summary>
              <p>
                Entry templates follow their current entry automatically. Only change this when
                embedding a particular entry elsewhere.
              </p>
              <label>
                Collection
                <select
                  value={value.personalSource || 'journal'}
                  onChange={(e) =>
                    change({ personalSource: e.target.value as 'journal' | 'keepsake' })
                  }
                >
                  <option value="journal">Journal</option>
                  <option value="keepsake">Keepsakes</option>
                </select>
              </label>
              <label>
                Entry address (or {'{{id}}'} to follow the template)
                <input
                  value={value.personalId || '{{id}}'}
                  onChange={(e) => change({ personalId: e.target.value || undefined })}
                />
              </label>
            </details>
          )}

          {kind === 'mailing-list' && siteId && (
            <MailingListSetup
              siteId={siteId}
              value={value.mailingListId || ''}
              onChange={(id) => {
                const next = { ...value };
                if (id) next.mailingListId = id;
                else delete next.mailingListId;
                onChange(next);
              }}
            />
          )}

          {kind === 'telemetry' && siteId && (
            <>
              <ResourceSetup telemetryOnly siteId={siteId} value={value} onChange={onChange} />
              <label>
                Dashboard layout
                <select
                  value={value.telemetryLayout || 'map-first'}
                  onChange={(e) =>
                    change({ telemetryLayout: e.target.value as (typeof telemetryLayouts)[number] })
                  }
                >
                  {telemetryLayouts.map((id) => (
                    <option key={id} value={id}>
                      {
                        {
                          'map-first': 'Map first',
                          operations: 'Operations overview',
                          'customer-impact': 'Customer impact',
                        }[id]
                      }
                    </option>
                  ))}
                </select>
              </label>
              <details>
                <summary>Reuse only part of the dashboard</summary>
                <label>
                  Visible view
                  <select
                    value={value.telemetryView || 'explorer'}
                    onChange={(e) =>
                      change({ telemetryView: e.target.value as (typeof telemetryViews)[number] })
                    }
                  >
                    {telemetryViews.map((id) => (
                      <option key={id} value={id}>
                        {
                          {
                            explorer: 'Complete explorer',
                            map: 'Geographic map',
                            metrics: 'Metrics and timeline',
                            issues: 'Observed issues',
                          }[id]
                        }
                      </option>
                    ))}
                  </select>
                </label>
                <p>
                  Views connected to the same telemetry source share their filters on this page.
                  Layout and appearance can follow a shared page design; source bindings remain
                  local.
                </p>
              </details>
              {!value.resourceId && (
                <label className="inline">
                  <input
                    type="checkbox"
                    checked={value.telemetryDemo !== false}
                    onChange={(e) => change({ telemetryDemo: e.target.checked })}
                  />
                  Show clearly labelled illustrative data until a source is connected
                </label>
              )}
            </>
          )}
          {kind === 'editor-workspace' && siteId && (
            <ResourceSetup projectsOnly siteId={siteId} value={value} onChange={onChange} />
          )}
          {kind === 'text-editor' && (
            <>
              <label>
                Starting text
                <textarea
                  value={value.editorText || ''}
                  maxLength={20000}
                  onChange={(e) => change({ editorText: e.target.value })}
                />
              </label>
              <label>
                Syntax
                <select
                  value={value.editorSyntax || 'text'}
                  onChange={(e) =>
                    change({ editorSyntax: e.target.value as (typeof editorSyntaxes)[number] })
                  }
                >
                  {editorSyntaxes.map((s) => (
                    <option key={s}>{s}</option>
                  ))}
                </select>
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={value.editorReadOnly || false}
                  onChange={(e) => change({ editorReadOnly: e.target.checked })}
                />
                Read only
              </label>
            </>
          )}
          {kind === 'records' && siteId && (
            <ResourceSetup siteId={siteId} value={value} onChange={onChange} />
          )}
          {kind === 'game' && siteId && (
            <>
              <ResourceSetup gamesOnly siteId={siteId} value={value} onChange={onChange} />
              <GamePartPicker value={value} onChange={onChange} />
            </>
          )}
          {kind === 'page-embed' && (
            <>
              <p>
                Use the page’s automatic presentation, or choose a summary, representative component
                or whole page. Only published content from other websites is embedded.
              </p>
              <details>
                <summary>Website connection · advanced</summary>
                <label>
                  Website ID (blank for this website)
                  <input
                    value={value.embedSite || ''}
                    placeholder={siteId}
                    onChange={(e) => {
                      const next = { ...value };
                      if (e.target.value) next.embedSite = e.target.value;
                      else delete next.embedSite;
                      onChange(next);
                    }}
                  />
                </label>
              </details>
            </>
          )}
          {(kind === 'page-embed' ||
            kind === 'pages' ||
            (['links', 'button'].includes(kind) && (value.linkPreview || 'auto') === 'auto')) && (
            <label>
              Embedded presentation
              <select
                value={value.embedMode || 'auto'}
                onChange={(e) =>
                  change({ embedMode: e.target.value as ModuleSettings['embedMode'] })
                }
              >
                {['auto', 'summary', 'component', 'page'].map((m) => (
                  <option key={m} value={m}>
                    {
                      {
                        auto: 'Follow the page’s default',
                        summary: 'Title, introduction & image',
                        component: 'Representative component',
                        page: 'Whole page',
                      }[m]
                    }
                  </option>
                ))}
              </select>
            </label>
          )}
          {kind === 'webpage' && (
            <label>
              Frame height
              <input
                type="number"
                min={200}
                max={1600}
                value={value.frameHeight || 600}
                onChange={(e) => change({ frameHeight: Number(e.target.value) })}
              />
            </label>
          )}
          {kind === 'audio' && (
            <>
              <MediaFileInput
                kind="audio"
                label="Upload audio"
                disabled={busy}
                onFile={(file) => {
                  setBusy(true);
                  setError('');
                  void uploadAudio(file, siteId)
                    .then((audioUrl) => change({ audioUrl }))
                    .catch((e) => setError(e.message))
                    .finally(() => setBusy(false));
                }}
              />
              {value.audioUrl && <audio controls preload="none" src={value.audioUrl} />}
            </>
          )}
          {kind === 'pages' && (
            <>
              <label>
                Directory content
                <select
                  value={value.directoryMode || 'links'}
                  onChange={(e) =>
                    change({ directoryMode: e.target.value as 'links' | 'previews' })
                  }
                >
                  <option value="links">Links</option>
                  <option value="previews">Page presentations</option>
                </select>
              </label>
              <label>
                Pages under
                <select
                  value={value.parentPath || '/'}
                  onChange={(e) => change({ parentPath: e.target.value })}
                >
                  <option value="/">All pages</option>
                  {site?.pages
                    .filter((p) => p.path !== '/')
                    .map((p) => (
                      <option key={p.id} value={p.path}>
                        {p.title}
                      </option>
                    ))}
                </select>
              </label>
            </>
          )}
          {kind === 'button' && (
            <>
              <label>
                When clicked
                <select
                  value={value.action || 'navigate'}
                  onChange={(e) =>
                    change({ action: e.target.value as 'navigate' | 'scroll' | 'toggle' })
                  }
                >
                  <option value="navigate">Open the configured link</option>
                  <option value="scroll">Scroll to a section</option>
                  <option value="toggle">Show or hide a section</option>
                </select>
              </label>
              {value.action && value.action !== 'navigate' && (
                <label>
                  Target section
                  <select
                    value={value.targetId || ''}
                    onChange={(e) => {
                      const next = { ...value };
                      if (e.target.value) next.targetId = e.target.value;
                      else delete next.targetId;
                      onChange(next);
                    }}
                  >
                    <option value="">Choose a section</option>
                    {targets.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.title || t.id}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </>
          )}
          {kind === 'instance' &&
            site &&
            site.snippets
              .filter((s) => s.id === value.snippetId)
              .map((s) => (
                <div key={s.id}>
                  <p>
                    {s.description ||
                      'Linked design. Change its content here; edit the shared design in the Library.'}
                  </p>
                  {s.versions
                    .find((v) => v.version === value.snippetVersion)
                    ?.inputs.map((input) => (
                      <label key={input.id}>
                        {input.label}
                        <textarea
                          aria-label={input.label}
                          value={value.overrides?.[input.id] ?? ''}
                          placeholder="Use shared default"
                          onChange={(e) =>
                            change({
                              overrides: { ...value.overrides, [input.id]: e.target.value },
                            })
                          }
                        />
                        <button
                          type="button"
                          onClick={() => {
                            const overrides = { ...value.overrides };
                            delete overrides[input.id];
                            change({ overrides });
                          }}
                        >
                          Reset to shared default
                        </button>
                      </label>
                    ))}
                </div>
              ))}
          {(kind === 'navigation' || (kind === 'layout' && !!value.navigationEdge)) && (
            <>
              <details open={contentOnly || undefined}>
                <summary>Custom menu links</summary>
                <NavigationLinksEditor
                  value={value.navigationLinks}
                  defaults={navigation ?? site?.navigation ?? []}
                  site={site}
                  onChange={(navigationLinks) => change({ navigationLinks })}
                />
              </details>
            </>
          )}
          {kind === 'video' && (
            <>
              <label>
                Uploaded video URL
                <input
                  value={value.videoUrl || ''}
                  onChange={(e) => {
                    const next = { ...value };
                    if (e.target.value) next.videoUrl = e.target.value;
                    else delete next.videoUrl;
                    onChange(next);
                  }}
                />
              </label>
              <MediaFileInput
                kind="video"
                label="Upload MP4 / WebM (up to 64 MiB)"
                disabled={busy}
                onFile={(file) => {
                  setBusy(true);
                  setError('');
                  void uploadVideo(file, siteId)
                    .then((videoUrl) => change({ videoUrl }))
                    .catch((e) => setError(e.message))
                    .finally(() => setBusy(false));
                }}
              />
              {busy && <p role="status">Uploading video…</p>}
            </>
          )}
          {kind === 'call' && (
            <>
              <label>
                Meeting room ID
                <input
                  value={value.callRoom || ''}
                  onChange={(e) => change({ callRoom: e.target.value })}
                />
              </label>
              <p>
                Share the room link with participants. Nothing connects until Join meeting is
                pressed. Jitsi may require the host to sign in.
              </p>
            </>
          )}
          {kind === 'product' && (
            <>
              <label>
                Hosted checkout URL
                <input
                  type="url"
                  value={value.checkoutUrl || ''}
                  onChange={(e) => {
                    const next = { ...value };
                    if (e.target.value) next.checkoutUrl = e.target.value;
                    else delete next.checkoutUrl;
                    onChange(next);
                  }}
                  placeholder="https://buy.stripe.com/…"
                />
              </label>
              <label>
                Displayed price
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={value.amount ?? 0}
                  onChange={(e) => change({ amount: Number(e.target.value) })}
                />
              </label>
              <label>
                Currency
                <select
                  value={value.currency || 'GBP'}
                  onChange={(e) => change({ currency: e.target.value })}
                >
                  {['GBP', 'EUR', 'USD', 'CAD', 'AUD', 'JPY', 'CNY', 'INR'].map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </select>
              </label>
              <p>
                Use your payment provider’s hosted checkout. Its checkout sets the final charge;
                this site does not store payment credentials or claim stock/fulfillment support.
              </p>
            </>
          )}
          {kind === 'spreadsheet' && (
            <>
              <p>
                Use cell references (A1), arithmetic, SUM, AVERAGE, MIN, MAX and COUNT. Formulas run
                in a limited local engine.
              </p>
              <div className="sheet-scroll">
                <table>
                  <thead>
                    <tr>
                      <th scope="col">Row</th>
                      {(value.columnHeaders || []).map((h, i) => (
                        <th key={i}>
                          <label>
                            {columnLabel(i)}
                            <input
                              aria-label={'Column ' + columnLabel(i) + ' heading'}
                              value={h}
                              onChange={(e) =>
                                change({
                                  columnHeaders: value.columnHeaders!.map((v, n) =>
                                    n === i ? e.target.value : v,
                                  ),
                                })
                              }
                            />
                          </label>
                        </th>
                      ))}
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(value.cells || []).map((row, r) => (
                      <tr key={r}>
                        <th scope="row">{r + 1}</th>
                        {row.map((v, c) => (
                          <td key={c}>
                            <input
                              aria-label={'Cell ' + columnLabel(c) + (r + 1)}
                              value={v}
                              maxLength={1000}
                              onChange={(e) =>
                                change({
                                  cells: value.cells!.map((row, i) =>
                                    i === r
                                      ? row.map((cell, j) => (j === c ? e.target.value : cell))
                                      : row,
                                  ),
                                })
                              }
                            />
                          </td>
                        ))}
                        <td>
                          <button
                            type="button"
                            onClick={() =>
                              change({ cells: value.cells!.filter((_, i) => i !== r) })
                            }
                          >
                            Remove row {r + 1}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="actions">
                <button
                  type="button"
                  disabled={(value.cells?.length || 0) >= 200}
                  onClick={() =>
                    change({
                      cells: [...(value.cells || []), (value.columnHeaders || []).map(() => '')],
                    })
                  }
                >
                  Add table row
                </button>
                <button
                  type="button"
                  disabled={(value.columnHeaders?.length || 0) >= 12}
                  onClick={() =>
                    change({
                      columnHeaders: [
                        ...(value.columnHeaders || []),
                        'Column ' + columnLabel(value.columnHeaders?.length || 0),
                      ],
                      cells: (value.cells || []).map((r) => [...r, '']),
                    })
                  }
                >
                  Add table column
                </button>
                <button
                  type="button"
                  disabled={(value.columnHeaders?.length || 0) <= 1}
                  onClick={() =>
                    change({
                      columnHeaders: value.columnHeaders!.slice(0, -1),
                      cells: value.cells!.map((r) => r.slice(0, -1)),
                    })
                  }
                >
                  Remove last column
                </button>
              </div>
              <label>
                Import CSV (first row is headings)
                <input
                  type="file"
                  accept="text/csv,.csv"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (!file) return;
                    setError('');
                    void file
                      .text()
                      .then((raw) => {
                        const [headers, ...rows] = parseCsv(raw);
                        const width = headers?.length || 0;
                        if (!width || width > 12 || rows.length > 200)
                          throw Error('Use 1–12 columns and up to 200 data rows');
                        const next = {
                          ...value,
                          columnHeaders: headers,
                          cells: rows.map((row) => headers.map((_, i) => row[i] || '')),
                        };
                        moduleSettings.parse(next);
                        onChange(next);
                      })
                      .catch((e) => setError(e.message));
                  }}
                />
              </label>
            </>
          )}
          {error && (
            <p role="alert" className="error">
              {error}
            </p>
          )}
        </>
      )}
      {!contentOnly && (
        <ModuleLayoutSettings
          kind={kind}
          site={site}
          value={value}
          onChange={onChange}
          appearanceExpanded={appearanceExpanded}
        />
      )}
    </div>
  );
}

/** Layout controls are shared by the focused canvas dock and the full settings editor. */
function ModuleLayoutSettings({
  kind,
  site,
  value,
  onChange,
  appearanceExpanded,
}: {
  kind: SiteBlock['kind'];
  site?: SiteDefinition;
  value: ModuleSettings;
  onChange: (value: ModuleSettings) => void;
  appearanceExpanded: boolean;
}) {
  const change = (patch: Partial<ModuleSettings>) => onChange({ ...value, ...patch });
  return (
    <>
      {['text-editor', 'editor-workspace'].includes(kind) && (
        <label>
          <input
            type="checkbox"
            checked={value.editorWrap !== false}
            onChange={(e) => change({ editorWrap: e.target.checked })}
          />
          Wrap long lines
        </label>
      )}
      {kind === 'instance' && site && (
        <>
          <label>
            Reusable component
            <select
              value={value.snippetId || ''}
              onChange={(e) => {
                const snippet = site.snippets.find((s) => s.id === e.target.value);
                if (snippet)
                  change({
                    snippetId: snippet.id,
                    snippetVersion: snippet.versions.at(-1)!.version,
                    overrides: {},
                  });
              }}
            >
              <option value="">Choose a component</option>
              {site.snippets.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
          {site.snippets
            .filter((s) => s.id === value.snippetId)
            .map((s) => (
              <label key={s.id}>
                Pinned version
                <select
                  value={value.snippetVersion || 1}
                  onChange={(e) => {
                    const version = s.versions.find((v) => v.version === Number(e.target.value))!;
                    if (
                      window.confirm(
                        `Use version ${version.version} of ${s.name}? Layout changes will apply here. Matching content inputs are preserved; removed inputs are dropped. Review the canvas before saving.`,
                      )
                    )
                      change({
                        snippetVersion: version.version,
                        overrides: Object.fromEntries(
                          Object.entries(value.overrides || {}).filter(([key]) =>
                            version.inputs.some((i) => i.id === key),
                          ),
                        ),
                      });
                  }}
                >
                  {s.versions.map((v) => (
                    <option key={v.version} value={v.version}>
                      Version {v.version}
                      {v.version === s.versions.at(-1)!.version ? ' · latest' : ''}
                    </option>
                  ))}
                </select>
              </label>
            ))}
        </>
      )}
      {kind === 'interface-frame' && (
        <>
          <p>
            Document commands stay pinned above the work area. Arrange the working panels and change
            their appearance here.
          </p>
          <label>
            Workspace frame
            <select
              value={value.interfaceFrame || ''}
              onChange={(e) =>
                change({ interfaceFrame: e.target.value as ModuleSettings['interfaceFrame'] })
              }
            >
              <option value="">Choose frame</option>
              {interfaceFrames.map((f) => (
                <option key={f} value={f}>
                  {f}
                </option>
              ))}
            </select>
          </label>
          <label>
            Panel arrangement
            <select
              value={value.interfaceLayout || 'standard'}
              onChange={(e) =>
                change({ interfaceLayout: e.target.value as ModuleSettings['interfaceLayout'] })
              }
            >
              <option value="standard">Standard</option>
              {['documents', 'canvas', 'canvas-panes'].includes(value.interfaceFrame || '') && (
                <option value="sidebar-right">Navigation / components on the right</option>
              )}
              {value.interfaceFrame !== 'canvas-panes' && (
                <option value="compact">Compact commands</option>
              )}
            </select>
          </label>
        </>
      )}
      {kind === 'interface-part' && (
        <label>
          Working panel
          <select
            value={value.interfacePart || ''}
            onChange={(e) =>
              change({ interfacePart: e.target.value as ModuleSettings['interfacePart'] })
            }
          >
            <option value="">Choose panel</option>
            {interfaceParts.map((p) => (
              <option key={p} value={p}>
                {studioKernel.parts[p]}
              </option>
            ))}
          </select>
        </label>
      )}
      {kind === 'split-pane' && (
        <>
          <label>
            Pane direction
            <select
              value={value.paneDirection || 'horizontal'}
              onChange={(e) =>
                change({ paneDirection: e.target.value as 'horizontal' | 'vertical' })
              }
            >
              <option value="horizontal">Side by side</option>
              <option value="vertical">Stacked</option>
            </select>
          </label>
          <label>
            First pane size (%)
            <input
              type="number"
              min={15}
              max={85}
              value={value.paneRatio || 50}
              onChange={(e) => change({ paneRatio: Number(e.target.value) })}
            />
          </label>
        </>
      )}
      {kind === 'tabs' && (
        <label>
          <input
            type="checkbox"
            checked={value.keepMounted || false}
            onChange={(e) => change({ keepMounted: e.target.checked })}
          />
          Keep inactive views mounted (preserve interactive state)
        </label>
      )}
      {kind === 'toggle' && (
        <label className="inline">
          <input
            type="checkbox"
            checked={value.initiallyOpen || false}
            onChange={(e) => change({ initiallyOpen: e.target.checked })}
          />
          Start expanded
        </label>
      )}
      {kind === 'layout' && (
        <>
          <label>
            Columns
            <select
              value={value.columns || 2}
              onChange={(e) => change({ columns: Number(e.target.value) })}
            >
              <option value={1}>Vertical stack / shared section</option>
              <option value={2}>Two responsive columns</option>
              <option value={3}>Three responsive columns</option>
            </select>
          </label>
          <label>
            Column proportions
            <select
              value={value.ratio || 'even'}
              onChange={(e) =>
                change({ ratio: e.target.value as 'even' | 'sidebar-left' | 'sidebar-right' })
              }
            >
              <option value="even">Equal columns</option>
              <option value="sidebar-left">Narrow left / wide right</option>
              <option value="sidebar-right">Wide left / narrow right</option>
            </select>
          </label>
          <label>
            Section width
            <select
              value={value.width || 'wide'}
              onChange={(e) => change({ width: e.target.value as 'wide' | 'reading' })}
            >
              <option value="wide">Wide / dashboard</option>
              <option value="reading">Reading width</option>
            </select>
          </label>
          <label>
            Spacing
            <select
              value={value.gap || 'medium'}
              onChange={(e) => change({ gap: e.target.value as 'small' | 'medium' | 'large' })}
            >
              <option>small</option>
              <option>medium</option>
              <option>large</option>
            </select>
          </label>
        </>
      )}
      {(kind === 'navigation' || (kind === 'layout' && !!value.navigationEdge)) && (
        <>
          <label>
            Menu behavior
            <select
              value={value.navigationMode || 'expanded'}
              onChange={(e) =>
                change({
                  navigationMode: e.target.value as 'expanded' | 'collapsible' | 'responsive',
                })
              }
            >
              <option value="expanded">Always visible</option>
              <option value="collapsible">Collapsible menu</option>
              <option value="responsive">Collapse on phones</option>
            </select>
          </label>
          <label className="inline">
            <input
              type="checkbox"
              checked={value.navigationSticky || false}
              onChange={(e) => change({ navigationSticky: e.target.checked })}
            />
            Keep menu visible while scrolling
          </label>
          <p>
            Drag this menu to a page edge, or use its Actions menu to snap it there. Top/bottom
            menus are horizontal; side menus are vertical.
          </p>
        </>
      )}
      {
        <details className="appearance-options" open={appearanceExpanded || undefined}>
          <summary>Appearance & responsive options</summary>
          {(
            [
              ['surface', 'Surface', ['plain', 'panel', 'accent']],
              ['align', 'Text alignment', ['start', 'center', 'end']],
              ['space', 'Spacing', ['compact', 'comfortable', 'spacious']],
              ['device', 'Show on', ['all', 'desktop', 'mobile']],
              ['mobileColumns', 'Columns on mobile', ['stack', 'keep']],
            ] as const
          ).map(([key, label, options]) => (
            <label key={key}>
              {label}
              <select
                value={value.appearance?.[key] || ''}
                onChange={(e) => {
                  const appearance = { ...value.appearance };
                  if (e.target.value) Object.assign(appearance, { [key]: e.target.value });
                  else delete appearance[key];
                  change({ appearance });
                }}
              >
                <option value="">Use theme / automatic</option>
                {options.map((v) => (
                  <option key={v} value={v}>
                    {v}
                  </option>
                ))}
              </select>
            </label>
          ))}
          <p>Device visibility changes presentation only; it does not protect private content.</p>
        </details>
      }
    </>
  );
}

export function ModuleImagePicker({
  value,
  onChange,
  siteId,
}: {
  value: string | null;
  siteId?: string;
  onChange: (url: string | null) => void;
}) {
  const [cropping, setCropping] = useState(false);
  const [error, setError] = useState(''),
    [busy, setBusy] = useState(false);
  useUnsavedChanges(false, busy, true);
  return (
    <div className="module-settings">
      <details>
        <summary>Image address · advanced</summary>
        <label>
          Uploaded image URL
          <input value={value || ''} onChange={(e) => onChange(e.target.value || null)} />
        </label>
      </details>
      <MediaFileInput
        kind="image"
        label="Upload photograph"
        disabled={busy}
        onFile={(file) => {
          setBusy(true);
          setError('');
          void uploadImage(file, siteId)
            .then(onChange)
            .catch((e) => setError(e.message))
            .finally(() => setBusy(false));
        }}
      />
      {value && (
        <>
          <img src={value} className="upload-preview" alt="Selected photograph" />
          <button type="button" disabled={busy} onClick={() => setCropping(true)}>
            Crop or rotate image
          </button>
          {cropping && (
            <ImageCropper
              url={value}
              onCancel={() => setCropping(false)}
              onApply={async (file) => {
                setBusy(true);
                try {
                  onChange(await uploadImage(file, siteId));
                  setCropping(false);
                } finally {
                  setBusy(false);
                }
              }}
            />
          )}
          <button disabled={busy} onClick={() => onChange(null)}>
            Remove image
          </button>
        </>
      )}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
