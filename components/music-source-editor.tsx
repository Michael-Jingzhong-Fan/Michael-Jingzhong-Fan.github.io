'use client';
import { useState } from 'react';
import { z } from 'zod';
import { request } from '@/lib/api';
import { soundcloudTrack } from '@/lib/catalogue';
import type { RecordInput } from '@/lib/records';
const matches = z.object({
  results: z.array(
    z.object({
      id: z.number(),
      title: z.string(),
      artist: z.string(),
      instrumental: z.boolean(),
      lyrics: z.string().max(5000),
      source: z.url(),
    }),
  ),
});
export function MusicSourceEditor({
  draft,
  change,
  error,
}: {
  draft: RecordInput;
  change: (fn: (draft: RecordInput) => RecordInput) => void;
  error: (message: string) => void;
}) {
  const [link, setLink] = useState(
      draft.catalog?.playback?.kind === 'soundcloud' ? draft.catalog.playback.url : '',
    ),
    [results, setResults] = useState<z.infer<typeof matches>['results']>([]),
    [busy, setBusy] = useState(false);
  async function lookup() {
    setBusy(true);
    error('');
    setResults([]);
    try {
      const found = matches.parse(
        await request('admin/catalogue/lyrics', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ title: draft.title, artist: String(draft.values.artist || '') }),
        }),
      );
      setResults(found.results);
      if (!found.results.length)
        error('No matching lyrics. You can still write or paste your own.');
    } catch (e) {
      error(e instanceof Error ? e.message : 'Lyrics lookup failed');
    } finally {
      setBusy(false);
    }
  }
  return (
    <details className="music-source-editor">
      <summary>Music playback and lyrics</summary>
      <p>
        Apple search includes an excerpt. Add a SoundCloud track for provider-hosted playback, or
        upload audio you may share.
      </p>
      <label>
        SoundCloud track URL
        <input type="url" value={link} onChange={(e) => setLink(e.target.value)} />
      </label>
      <button
        type="button"
        onClick={() => {
          if (!soundcloudTrack(link)) {
            error('Use a canonical https://soundcloud.com/artist/track URL');
            return;
          }
          change((d) => ({
            ...d,
            catalog: {
              ...(d.catalog || {
                kind: 'music',
                provider: 'web',
                externalId: 'soundcloud',
                url: link,
                credit: 'SoundCloud · playback supplied by the track owner',
              }),
              playback: { kind: 'soundcloud', url: link },
            },
          }));
          error('');
        }}
      >
        Use SoundCloud track
      </button>
      {draft.catalog?.playback && (
        <button
          type="button"
          onClick={() =>
            change((d) => ({
              ...d,
              catalog: d.catalog ? { ...d.catalog, playback: undefined } : undefined,
            }))
          }
        >
          Remove linked playback
        </button>
      )}
      <p>
        Lyrics lookup uses LRCLIB. Check the artist and version before applying; this replaces the
        lyrics field.
      </p>
      <button
        type="button"
        disabled={busy || !draft.title || !draft.values.artist}
        onClick={() => void lookup()}
      >
        {busy ? 'Finding lyrics…' : 'Find lyrics for this title and artist'}
      </button>
      {results.map((r) => (
        <div className="panel" key={r.id}>
          <strong>
            {r.title} · {r.artist}
          </strong>
          <small>{r.instrumental ? 'Instrumental' : `${r.lyrics.length} characters`}</small>
          <a href={r.source} target="_blank" rel="noreferrer">
            LRCLIB source ↗
          </a>
          <button
            type="button"
            onClick={() => {
              if (draft.values.lyrics && !window.confirm('Replace existing lyrics?')) return;
              change((d) => ({
                ...d,
                catalog: {
                  ...(d.catalog || {
                    kind: 'music',
                    provider: 'web',
                    externalId: 'lyrics-' + r.id,
                    url: r.source,
                    credit: 'Lyrics: LRCLIB',
                  }),
                  lyricsSource: r.source,
                },
                values: {
                  ...d.values,
                  lyrics: r.lyrics,
                  ...(Object.hasOwn(d.values, 'lyrics-source')
                    ? { 'lyrics-source': r.source }
                    : {}),
                },
              }));
              setResults([]);
            }}
          >
            Use these lyrics
          </button>
        </div>
      ))}
    </details>
  );
}
