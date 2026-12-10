'use client';
import { useMemo, useState } from 'react';
import type { SiteBlock } from '@/lib/site-builder';
import { calculateSheet, exportCsv } from '@/lib/spreadsheet';
export function SiteCapability({
  block: b,
  editing = false,
}: {
  block: SiteBlock;
  editing?: boolean;
}) {
  const [joined, setJoined] = useState(false),
    [query, setQuery] = useState('');
  const s = b.settings;
  const cells = useMemo(() => calculateSheet(s.cells || []), [s.cells]);
  if (b.kind === 'audio')
    return (
      <section className="container capability panel">
        <h2>{b.title || 'Audio'}</h2>
        {b.imageUrl && <img className="upload-preview" src={b.imageUrl} alt={b.title} />}
        <p>{b.text}</p>
        {s.audioUrl ? (
          <audio controls preload="none" src={s.audioUrl} />
        ) : (
          <p>
            {editing
              ? 'Drop an audio file here or upload it in Content.'
              : 'No audio has been added yet.'}
          </p>
        )}
      </section>
    );
  if (b.kind === 'video')
    return (
      <section className="container capability panel">
        <h2>{b.title || 'Video'}</h2>
        {s.videoUrl ? (
          <video
            controls
            preload="metadata"
            src={s.videoUrl}
            poster={b.imageUrl || undefined}
            playsInline
          />
        ) : (
          <p>
            {editing
              ? 'Drop a video here or upload it in Content.'
              : 'No video has been added yet.'}
          </p>
        )}
        {b.text && <p>{b.text}</p>}
      </section>
    );
  if (b.kind === 'call') {
    const url = 'https://meet.jit.si/' + encodeURIComponent(s.callRoom || '');
    return (
      <section className="container capability panel">
        <h2>{b.title || 'Meeting room'}</h2>
        <p>
          {b.text ||
            'Join when you are ready. Your browser will ask before sharing your camera or microphone.'}
        </p>
        {!joined || !s.callRoom ? (
          <button
            className="button gold"
            disabled={!s.callRoom || editing}
            onClick={() => setJoined(true)}
          >
            Join meeting
          </button>
        ) : (
          <>
            <iframe
              title={b.title || 'Meeting room'}
              src={url + '#config.prejoinPageEnabled=true'}
              allow="camera; microphone; fullscreen; display-capture; autoplay"
              referrerPolicy="no-referrer"
            />
            <button className="button outline" onClick={() => setJoined(false)}>
              Leave meeting
            </button>
          </>
        )}
        {s.callRoom && (
          <a href={url} target="_blank" rel="noreferrer">
            Open meeting in a new tab ↗
          </a>
        )}
        {!s.callRoom && <p>The meeting room is not available yet.</p>}
        <small>Calls use Jitsi’s service. Starting a room may require moderator sign-in.</small>
      </section>
    );
  }
  if (b.kind === 'product')
    return (
      <article className="container capability panel">
        {b.imageUrl && <img className="upload-preview" src={b.imageUrl} alt={b.title} />}
        <h2>{b.title || 'Product'}</h2>
        <p>{b.text}</p>
        {s.amount !== undefined && (
          <strong>
            {new Intl.NumberFormat('en-GB', {
              style: 'currency',
              currency: s.currency || 'GBP',
            }).format(s.amount)}
          </strong>
        )}
        {editing ? (
          <button type="button" className="button gold" disabled>
            Checkout available in saved preview
          </button>
        ) : s.checkoutUrl ? (
          <a className="button gold" href={s.checkoutUrl} target="_blank" rel="noreferrer">
            Continue to secure checkout ↗
          </a>
        ) : (
          <p>Purchasing is not available yet.</p>
        )}
        <small>Your payment provider shows the final price and processes the purchase.</small>
      </article>
    );
  return (
    <section className="container capability panel">
      <h2>{b.title || 'Spreadsheet'}</h2>
      <p>{b.text}</p>
      <div className="actions">
        <label>
          Filter table
          <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} />
        </label>
        <button
          className="button outline"
          onClick={() => {
            const url = URL.createObjectURL(
              new Blob([exportCsv(s.columnHeaders || [], s.cells || [])], {
                type: 'text/csv;charset=utf-8',
              }),
            );
            const a = document.createElement('a');
            a.href = url;
            a.download = (b.id || 'table') + '.csv';
            a.click();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
          }}
        >
          Download spreadsheet CSV
        </button>
      </div>
      <div className="sheet-scroll">
        <table>
          <thead>
            <tr>
              {s.columnHeaders?.map((h, i) => (
                <th key={i} scope="col">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {cells
              .filter((row) => row.join(' ').toLowerCase().includes(query.toLowerCase()))
              .map((row, r) => (
                <tr key={r}>
                  {row.map((v, c) => (
                    <td key={c}>{v}</td>
                  ))}
                </tr>
              ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
