'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import Markdown from 'react-markdown';
import {
  publishedSite,
  resolveBlocks,
  type SiteBlock,
  type SiteDefinition,
} from '@/lib/site-builder';
import { pagePreview } from '@/lib/page-presentation';
import { internalPageTarget } from '@/lib/page-links';
import { siteBase, siteHref } from '@/lib/site-links';
import { capabilities } from '@/lib/capabilities';
import { useRecordData } from './use-record-data';
import { resolveRecordField } from '@/lib/record-design';
import { calculateSheet } from '@/lib/spreadsheet';
import { request } from '@/lib/api';

function PreviewRecords({ block, site }: { block: SiteBlock; site: SiteDefinition }) {
  const { data, loadError } = useRecordData(
    site.id,
    block.settings.resourceId,
    '',
    0,
    0,
    block.settings.recordId ? 'record=' + encodeURIComponent(block.settings.recordId) : '',
  );
  if (!block.settings.resourceId) return <p>Connect a content collection to show its entries.</p>;
  if (loadError) return <p>Entry preview is unavailable. Open the page to try again.</p>;
  if (!data || data.resource.id !== block.settings.resourceId) return <p>Loading entries…</p>;
  const entries = data.records
    .filter((r) => !block.settings.recordId || r.id === block.settings.recordId)
    .slice(0, 3);
  return (
    <div className="page-preview-records">
      {entries.map((r) => {
        const image = resolveRecordField(
          data.resource,
          block.settings.recordDesign,
          'image',
          r.values,
        );
        return (
          <article key={r.id}>
            {image && typeof r.values[image.id] === 'string' && (
              <img src={String(r.values[image.id])} alt="" loading="lazy" />
            )}
            <h4>{r.title}</h4>
            <p>{r.body.slice(0, 350)}</p>
          </article>
        );
      })}
      {!entries.length && <p>No entries to preview yet.</p>}
    </div>
  );
}

/** Read-only presentation. Canvas previews never mount another site's working editors or providers. */
function PreviewPart({
  block: b,
  site,
  depth = 0,
}: {
  block: SiteBlock;
  site: SiteDefinition;
  depth?: number;
}) {
  if (depth > 2) return null;
  return (
    <div className={'page-preview-part preview-' + b.kind}>
      {b.kind !== 'layout' && !b.settings.composedContent && b.title && <h4>{b.title}</h4>}
      {b.imageUrl && <img src={b.imageUrl} alt="" loading="lazy" />}
      {!b.settings.composedContent &&
        b.text &&
        (b.settings.textStyle === 'heading' ? (
          <h4>{b.text.slice(0, 1400)}</h4>
        ) : (
          <Markdown>{b.text.slice(0, 1400)}</Markdown>
        ))}
      {b.kind === 'records' && <PreviewRecords block={b} site={site} />}
      {b.kind === 'spreadsheet' && (
        <table>
          <tbody>
            {b.settings.columnHeaders && (
              <tr>
                {b.settings.columnHeaders.map((v, i) => (
                  <th key={i}>{v}</th>
                ))}
              </tr>
            )}
            {(b.settings.cells ? calculateSheet(b.settings.cells) : [])
              .slice(0, 4)
              .map((row, i) => (
                <tr key={i}>
                  {row.map((v, j) => (
                    <td key={j}>{v}</td>
                  ))}
                </tr>
              ))}
          </tbody>
        </table>
      )}
      {b.kind === 'collection' && (
        <ul>
          {site.collections
            .find((c) => c.id === b.collectionId)
            ?.items.slice(0, 4)
            .map((i) => (
              <li key={i.id}>{i.title}</li>
            ))}
        </ul>
      )}
      {!b.text &&
        !b.imageUrl &&
        !b.children.length &&
        !['spreadsheet', 'heading', 'records'].includes(b.kind) && (
          <p className="page-preview-kind">{capabilities[b.kind].name}</p>
        )}
      {b.children.slice(0, 6).map((child) => (
        <PreviewPart key={child.id} block={child} site={site} depth={depth + 1} />
      ))}
    </div>
  );
}
export function PageLinkPreview({
  block,
  site,
  base,
  compact = false,
}: {
  block: SiteBlock;
  site: SiteDefinition;
  base: string;
  compact?: boolean;
}) {
  const linked = block.kind !== 'page-embed' || block.settings.clickable === undefined;
  const target = internalPageTarget(site, block);
  const siteId = target?.siteId,
    path = target?.path;
  const [remote, setRemote] = useState<{ id: string; site?: SiteDefinition; error?: string }>();
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    if (!siteId || siteId === site.id) return;
    const abort = new AbortController();
    request('sites/' + encodeURIComponent(siteId), { signal: abort.signal })
      .then((value) => {
        const parsed = publishedSite.parse(value);
        if (!abort.signal.aborted) setRemote({ id: siteId, site: parsed?.site });
      })
      .catch(() => {
        if (!abort.signal.aborted)
          setRemote({ id: siteId, error: 'This website has no accessible published preview.' });
      });
    return () => abort.abort();
  }, [siteId, site.id, retry]);
  if (!target) return <p data-canvas-guidance>Choose an internal page to show its preview.</p>;
  const document =
    siteId === site.id ? site : remote && remote.id === siteId ? remote.site : undefined;
  const href = siteHref(siteId === site.id ? base : siteBase(siteId!), path!);
  const page = document?.pages.find((p) => p.path === path);
  if (!document || !page)
    return (
      <section className="panel page-embed page-link-preview">
        <h3>
          {!linked ? (
            block.title || 'Page preview'
          ) : (
            <Link href={href}>{block.title || 'Open page'} ↗</Link>
          )}
        </h3>
        <p>
          {document
            ? 'This page is unavailable.'
            : remote && remote.id === siteId && remote.error
              ? remote.error
              : 'Loading page preview…'}
        </p>
        {remote && remote.id === siteId && remote.error && (
          <button data-editor-action onClick={() => setRetry((v) => v + 1)}>
            Retry preview
          </button>
        )}
      </section>
    );
  const preview = pagePreview(page, resolveBlocks(document, page), block.settings.embedMode);
  return (
    <section
      className={'panel page-embed page-link-preview' + (compact ? ' compact-page-preview' : '')}
      data-preview-page={siteId + ':' + page.id}
    >
      <header>
        <h3>
          {!linked ? (
            block.title || page.title
          ) : (
            <Link href={href}>{block.title || page.title} ↗</Link>
          )}
        </h3>
        {preview.description &&
          (preview.presentation.mode === 'summary' ||
            !!page.description ||
            (compact && !!preview.imageUrl)) && <p>{preview.description}</p>}
      </header>
      {preview.presentation.mode !== 'link' &&
        (compact ? (
          preview.imageUrl ? (
            <img src={preview.imageUrl} alt="" loading="lazy" />
          ) : (
            <div className="page-preview-thumbnail" aria-label="Page thumbnail">
              {preview.presentation.blocks.slice(0, 1).map((b) => (
                <PreviewPart key={b.id} block={b} site={document} />
              ))}
            </div>
          )
        ) : preview.presentation.mode === 'summary' ? (
          preview.imageUrl && <img src={preview.imageUrl} alt="" loading="lazy" />
        ) : (
          <div className="page-preview-thumbnail">
            {preview.presentation.blocks.map((b) => (
              <PreviewPart key={b.id} block={b} site={document} />
            ))}
          </div>
        ))}
    </section>
  );
}
