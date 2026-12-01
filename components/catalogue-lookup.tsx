'use client';
import { useState } from 'react';
import { z } from 'zod';
import { request } from '@/lib/api';
import { mediaUrl } from '@/lib/contracts';
import {
  catalogueSearch,
  catalogueResult,
  type CatalogueKind,
  type CatalogueResult,
} from '@/lib/catalogue';
import type { Resource } from '@/lib/records';
export function lookupKind(resource: Resource): CatalogueKind {
  if (resource.fields.some((f) => f.editor) || resource.fields.some((f) => f.id === 'difficulty'))
    return 'problem';
  if (resource.fields.some((f) => f.id === 'lyrics' || f.id === 'audio')) return 'music';
  if (resource.fields.some((f) => f.id === 'watched' || f.id === 'year')) return 'film';
  return 'image';
}
export function CatalogueLookup({
  resource,
  onSelect,
  onCrop,
  onBusy,
  onError,
}: {
  resource: Resource;
  onSelect: (r: CatalogueResult) => void;
  onCrop: (url: string) => void;
  onBusy: (v: boolean) => void;
  onError: (s: string) => void;
}) {
  const [kind, setKind] = useState<CatalogueKind>(() => lookupKind(resource)),
    [query, setQuery] = useState(''),
    [results, setResults] = useState<CatalogueResult[]>([]),
    [notice, setNotice] = useState(''),
    [busy, setBusy] = useState(false);
  async function search() {
    if (busy) return;
    setBusy(true);
    onError('');
    try {
      const data = catalogueSearch.parse(
        await request('admin/catalogue/search', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ kind, query }),
        }),
      );
      setResults(data.results);
      setNotice(
        data.notice ||
          (!data.results.length
            ? 'No matches found. Try a more specific title, or enter details manually.'
            : ''),
      );
    } catch (e) {
      onError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function use(result: CatalogueResult, artwork: boolean) {
    setBusy(true);
    onBusy(true);
    onError('');
    try {
      let selected = result;
      if (result.catalog.kind === 'problem' && !result.catalog.statement)
        selected = catalogueResult.parse(
          await request('admin/catalogue/detail', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ id: result.id }),
          }),
        );
      let image: string | undefined;
      if (artwork)
        image = z.object({ imageUrl: mediaUrl.unwrap() }).parse(
          await request('admin/catalogue/image', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ id: result.id, site: resource.siteId, resource: resource.id }),
          }),
        ).imageUrl;
      onSelect(selected);
      setResults([]);
      setNotice('Details applied. Your writing is preserved; save the entry when ready.');
      if (image) onCrop(image);
    } catch (e) {
      onError((e as Error).message);
    } finally {
      setBusy(false);
      onBusy(false);
    }
  }
  return (
    <details className="catalogue-lookup" open={lookupKind(resource) !== 'image'}>
      <summary>Find a film, song, image or coding problem</summary>
      <p>
        Search runs only when you ask. Results are cached; nothing is added until you choose it.
      </p>
      <div className="actions">
        <label>
          Look for
          <select
            value={kind}
            disabled={busy}
            onChange={(e) => {
              setKind(e.target.value as CatalogueKind);
              setResults([]);
            }}
          >
            <option value="film">Films</option>
            <option value="music">Music</option>
            <option value="image">Images for a board</option>
            <option value="problem">LeetCode problems</option>
          </select>
        </label>
        <label>
          Title or keywords
          <input
            disabled={busy}
            type="search"
            value={query}
            maxLength={150}
            placeholder={
              kind === 'problem'
                ? 'Two Sum, or a public problem URL'
                : 'Name and optionally artist or year'
            }
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                void search();
              }
            }}
          />
        </label>
        <button
          type="button"
          disabled={busy || query.trim().length < 2}
          onClick={() => void search()}
        >
          {busy ? 'Searching…' : 'Search catalogue'}
        </button>
      </div>
      {notice && <p role="status">{notice}</p>}
      <div className="catalogue-results">
        {results.map((r) => (
          <article key={r.id} className="panel">
            {r.catalog.artworkUrl && (
              <img
                src={r.catalog.artworkUrl}
                alt={r.title}
                loading="lazy"
                referrerPolicy="no-referrer"
              />
            )}
            <h4>{r.title}</h4>
            <p>
              {r.author}
              {r.year ? ' · ' + r.year : ''}
            </p>
            <p>{r.summary.slice(0, 300)}</p>
            <small>{r.catalog.credit}</small>
            <a href={r.catalog.url} target="_blank" rel="noreferrer">
              View source ↗
            </a>
            <div className="actions">
              <button type="button" disabled={busy} onClick={() => void use(r, false)}>
                Use details
              </button>
              {r.catalog.artworkUrl &&
                resource.fields.some((f) => f.type === 'image' || f.type === 'gallery') && (
                  <button type="button" disabled={busy} onClick={() => void use(r, true)}>
                    Use details and crop artwork
                  </button>
                )}
            </div>
          </article>
        ))}
      </div>
    </details>
  );
}
