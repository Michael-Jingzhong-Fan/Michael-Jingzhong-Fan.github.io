'use client';
import { useEffect, useState } from 'react';
import { z } from 'zod';
import { request } from '@/lib/api';
import { publishedSite, type SiteDefinition } from '@/lib/site-builder';
export function SiteLinkPicker({
  site,
  value,
  pageId,
  onChange,
  targetSite,
  allowWebsites = false,
}: {
  site: Pick<SiteDefinition, 'pages'> & { id?: string };
  value: string;
  pageId?: string;
  targetSite?: string;
  allowWebsites?: boolean;
  onChange: (value: string, pageId?: string, siteId?: string) => void;
}) {
  const [websites, setWebsites] = useState<{ id: string; name: string }[]>([]);
  const [remote, setRemote] = useState<{
    id: string;
    pages: SiteDefinition['pages'];
    error?: string;
  }>();
  const [retry, setRetry] = useState(0);
  const other = !!targetSite && targetSite !== site.id;
  useEffect(() => {
    if (!allowWebsites) return;
    const abort = new AbortController();
    request('sites', { signal: abort.signal })
      .then((v) => {
        if (!abort.signal.aborted)
          setWebsites(
            z.object({ sites: z.array(z.object({ id: z.string(), name: z.string() })) }).parse(v)
              .sites,
          );
      })
      .catch(() => {});
    return () => abort.abort();
  }, [allowWebsites]);
  useEffect(() => {
    if (!other || !targetSite) return;
    const abort = new AbortController();
    request('sites/' + encodeURIComponent(targetSite), { signal: abort.signal })
      .then((v) => {
        const doc = publishedSite.parse(v);
        if (!abort.signal.aborted) setRemote({ id: targetSite, pages: doc.site.pages });
      })
      .catch(() => {
        if (!abort.signal.aborted)
          setRemote({
            id: targetSite,
            pages: [],
            error: 'No accessible published pages. You can still enter the page address.',
          });
      });
    return () => abort.abort();
  }, [other, targetSite, retry]);
  const pages = other ? (remote?.id === targetSite ? remote.pages : []) : site.pages;
  const selected =
    !other && pageId && pages.some((p) => p.id === pageId)
      ? pageId
      : other
        ? pages.find((p) => p.path === value)?.id || ''
        : '';
  return (
    <div className="form-grid">
      {allowWebsites && (
        <label>
          Website
          <select
            value={targetSite || site.id || ''}
            onChange={(e) => onChange('', undefined, e.target.value)}
          >
            <option value={site.id || ''}>This website</option>
            {targetSite && targetSite !== site.id && !websites.some((s) => s.id === targetSite) && (
              <option value={targetSite}>Linked website</option>
            )}
            {websites
              .filter((s) => s.id !== site.id)
              .map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
          </select>
        </label>
      )}
      <label>
        Link to a page
        <select
          value={selected}
          onChange={(e) => {
            const page = pages.find((p) => p.id === e.target.value);
            onChange(page?.path || '', other ? undefined : page?.id, targetSite);
          }}
        >
          <option value="">Custom address or external website</option>
          {pages.map((p) => (
            <option key={p.id} value={p.id}>
              {p.title} · {p.path}
            </option>
          ))}
        </select>
      </label>
      {!selected && (
        <label>
          Link address
          <input value={value} onChange={(e) => onChange(e.target.value, undefined, targetSite)} />
        </label>
      )}
      {other && remote?.id === targetSite && remote.error && (
        <p role="status">
          {remote.error} <button onClick={() => setRetry((v) => v + 1)}>Retry pages</button>
        </p>
      )}
      <small>
        {other
          ? 'Only published pages from other websites are used.'
          : 'Page links follow the page when its address changes.'}
      </small>
    </div>
  );
}
