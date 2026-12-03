'use client';
import Markdown from 'react-markdown';
import { RecordPlayback } from './record-playback';
import { CatalogueDetails } from './catalogue-details';
import { StructuredContent } from './structured-content';
import { EntryHistory } from './entry-drafts';
import { EntryLinks } from './entry-links';
import { RecordActivity } from './record-activity';
import { Fragment, type ReactNode } from 'react';
import type { Resource, AppRecord, recordViews } from '@/lib/records';
import {
  entryTemplate,
  entryRegions,
  resolveRecordField,
  type RecordDesign,
} from '@/lib/record-design';
import { siteHref } from '@/lib/site-links';
export function RecordCard({
  record: r,
  resource,
  view,
  design,
  base,
  busy,
  onEdit,
  onDelete,
  draftPreview = false,
}: {
  record: AppRecord;
  resource: Resource;
  view: (typeof recordViews)[number];
  design?: RecordDesign;
  base: string;
  busy: boolean;
  onEdit: () => void;
  onDelete: () => void;
  draftPreview?: boolean;
}) {
  const { order, hidden } = entryTemplate(design);
  const field = (role: Parameters<typeof resolveRecordField>[2]) =>
    resolveRecordField(resource, design, role, r.values);
  const cover = field('image'),
    video = field('video'),
    ratingField = field('rating');
  const value = (f: ReturnType<typeof field>) => (f ? r.values[f.id] : undefined);
  const rating = resource.features?.includes('ranking') ? r.rankingRating : value(ratingField);
  const parts: Record<string, ReactNode> = {
    media: value(video) ? (
      <video
        controls
        preload="metadata"
        playsInline
        src={String(value(video))}
        poster={value(cover) ? String(value(cover)) : undefined}
      />
    ) : value(cover) ? (
      <img src={String(value(cover))} alt={r.title} loading="lazy" />
    ) : null,
    heading: (
      <>
        {!hidden.has('author') && <small>{r.author}</small>}
        {view === 'chat' && (
          <time dateTime={r.createdAt}>{new Date(r.createdAt).toLocaleString()}</time>
        )}
        {view !== 'chat' && <h3>{r.title}</h3>}
      </>
    ),
    rating:
      typeof rating === 'number' ? (
        <p aria-label={`Rating ${rating} out of five`}>
          {'★'.repeat(Math.round(Math.max(0, Math.min(5, rating))))} {rating}/5
        </p>
      ) : null,
    writing: (
      <>
        {view === 'chat' || view === 'inbox' ? (
          <p className="record-writing">{r.body}</p>
        ) : (
          <div className="record-writing article-content">
            <Markdown>{r.body}</Markdown>
          </div>
        )}
        <StructuredContent resource={resource} record={r} />
      </>
    ),
    audio: <RecordPlayback resource={resource} record={r} design={design} />,
    details: (
      <dl>
        {resource.fields
          .filter(
            (f) =>
              !['image', 'audio', 'video', 'ingredients', 'steps', 'gallery'].includes(f.type) &&
              !f.editor &&
              f.id !== ratingField?.id &&
              !(f.id === 'lyrics' && f.type === 'longtext') &&
              !(
                f.id === 'genius' &&
                f.type === 'url' &&
                typeof r.values.genius === 'string' &&
                r.values.genius.startsWith('https://genius.com/')
              ) &&
              r.values[f.id] !== undefined &&
              r.values[f.id] !== '',
          )
          .map((f) => (
            <div key={f.id}>
              <dt>{f.label}</dt>
              <dd>
                {f.type === 'url' ? (
                  <a href={siteHref(base, String(r.values[f.id]))} target="_blank" rel="noreferrer">
                    Open link ↗
                  </a>
                ) : (
                  String(r.values[f.id])
                )}
              </dd>
            </div>
          ))}
      </dl>
    ),
    source: r.sourceUrl ? (
      <a href={r.sourceUrl} target="_blank" rel="noreferrer">
        Original source ↗
      </a>
    ) : null,
  };
  return (
    <article aria-label={r.title} className={`panel record-card${design ? ' custom-entry' : ''}`}>
      {design?.composition !== 'split' &&
        order[0] === 'media' &&
        !hidden.has('media') &&
        parts.media}
      <div className="record-card-content">
        {design?.composition === 'split' ? (
          <div className="entry-designed-layout">
            {Object.entries(entryRegions(design)).map(([region, items]) => (
              <div key={region} className={'entry-region entry-region-' + region}>
                {items.map((part) => (
                  <Fragment key={part}>{parts[part]}</Fragment>
                ))}
              </div>
            ))}
          </div>
        ) : (
          order
            .filter((p) => !hidden.has(p) && !(p === 'media' && order[0] === 'media'))
            .map((p) => <Fragment key={p}>{parts[p]}</Fragment>)
        )}
        <CatalogueDetails resource={resource} record={r} />
        {!draftPreview && !r.canEdit && <EntryLinks resource={resource} record={r} />}
        {!draftPreview && r.canEdit && (
          <>
            <button disabled={busy} type="button" aria-label={'Edit ' + r.title} onClick={onEdit}>
              Edit
            </button>
            <details className="entry-management">
              <summary>Manage entry</summary>
              <EntryLinks resource={resource} record={r} />
              {!resource.project && !resource.game && (
                <EntryHistory resource={resource} record={r} />
              )}
              <button
                className="danger"
                disabled={busy}
                type="button"
                aria-label={'Delete ' + r.title}
                onClick={onDelete}
              >
                Delete entry
              </button>
            </details>
          </>
        )}
        {!draftPreview && !!resource.features?.length && (
          <RecordActivity resource={resource} record={r} design={design} />
        )}
      </div>
    </article>
  );
}
