'use client';
import { useState } from 'react';
import type { SiteBlock } from '@/lib/site-builder';
import { moduleSettings, type ModuleSettings } from '@/lib/site-modules';
import { uploadImage, uploadVideo } from '@/lib/media-upload';
import { columnLabel, parseCsv } from '@/lib/spreadsheet';
export function ModuleSettingsEditor({
  kind,
  value,
  onChange,
  siteId,
}: {
  kind: SiteBlock['kind'];
  siteId?: string;
  value: ModuleSettings;
  onChange: (s: ModuleSettings) => void;
}) {
  const [error, setError] = useState(''),
    [busy, setBusy] = useState(false);
  function change(patch: Partial<ModuleSettings>) {
    onChange({ ...value, ...patch });
  }
  return (
    <div className="module-settings form-grid">
      {kind === 'layout' && (
        <>
          <label>
            Columns
            <select
              value={value.columns || 2}
              onChange={(e) => change({ columns: Number(e.target.value) })}
            >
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
      {kind === 'navigation' && (
        <>
          <label>
            Menu behavior
            <select
              value={value.navigationMode || 'expanded'}
              onChange={(e) =>
                change({ navigationMode: e.target.value as 'expanded' | 'collapsible' })
              }
            >
              <option value="expanded">Always visible</option>
              <option value="collapsible">Collapsible menu</option>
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
          <details>
            <summary>Custom menu links</summary>
            <p>Leave empty to use the website links.</p>
            {(value.navigationLinks || []).map((n, i) => (
              <div className="form-grid" key={i}>
                <label>
                  Link label
                  <input
                    value={n.label}
                    onChange={(e) =>
                      change({
                        navigationLinks: value.navigationLinks!.map((v, j) =>
                          j === i ? { ...v, label: e.target.value } : v,
                        ),
                      })
                    }
                  />
                </label>
                <label>
                  Link path
                  <input
                    value={n.path}
                    onChange={(e) =>
                      change({
                        navigationLinks: value.navigationLinks!.map((v, j) =>
                          j === i ? { ...v, path: e.target.value } : v,
                        ),
                      })
                    }
                  />
                </label>
                <button
                  type="button"
                  onClick={() =>
                    change({ navigationLinks: value.navigationLinks!.filter((_, j) => j !== i) })
                  }
                >
                  Remove link {i + 1}
                </button>
              </div>
            ))}
            <button
              type="button"
              disabled={(value.navigationLinks?.length || 0) >= 16}
              onClick={() =>
                change({
                  navigationLinks: [
                    ...(value.navigationLinks || []),
                    { label: 'New link', path: '/' },
                  ],
                })
              }
            >
              Add menu link
            </button>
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
          <label>
            Upload MP4 / WebM (up to 64 MiB)
            <input
              type="file"
              accept="video/mp4,video/webm"
              disabled={busy}
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (!file) return;
                setBusy(true);
                setError('');
                void (async () => {
                  try {
                    change({ videoUrl: await uploadVideo(file, siteId) });
                  } catch (e) {
                    setError(e instanceof Error ? e.message : 'Upload failed');
                  } finally {
                    setBusy(false);
                  }
                })();
              }}
            />
          </label>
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
            Share the room link with participants. Nothing connects until Join meeting is pressed.
            Jitsi may require the host to sign in.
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
            Use your payment provider’s hosted checkout. Its checkout sets the final charge; this
            site does not store payment credentials or claim stock/fulfillment support.
          </p>
        </>
      )}
      {kind === 'spreadsheet' && (
        <>
          <p>
            Use cell references (A1), arithmetic, SUM, AVERAGE, MIN, MAX and COUNT. Formulas run in
            a limited local engine.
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
                        onClick={() => change({ cells: value.cells!.filter((_, i) => i !== r) })}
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
    </div>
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
  const [error, setError] = useState(''),
    [busy, setBusy] = useState(false);
  return (
    <div className="module-settings">
      <label>
        Uploaded image URL
        <input value={value || ''} onChange={(e) => onChange(e.target.value || null)} />
      </label>
      <label>
        Upload photograph
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp"
          disabled={busy}
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (!file) return;
            setBusy(true);
            setError('');
            void (async () => {
              try {
                onChange(await uploadImage(file, siteId));
              } catch (e) {
                setError(e instanceof Error ? e.message : 'Upload failed');
              } finally {
                setBusy(false);
              }
            })();
          }}
        />
      </label>
      {value && <img src={value} className="upload-preview" alt="Selected photograph" />}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
