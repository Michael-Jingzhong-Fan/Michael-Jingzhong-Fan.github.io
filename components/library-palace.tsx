'use client';
import { useEffect, useMemo, useState, useRef } from 'react';
import Link from 'next/link';
import { Palace } from './palace';
import { request } from '@/lib/api';
import { siteRecord, siteBase, type SiteDefinition } from '@/lib/site-builder';
import { documentHref, type LibraryDocument } from '@/lib/document-library';
import { documentPalace, pageTrail } from '@/lib/library-palace';
import { PageRooms } from './page-rooms';
import { confirmEmbeddedLeave } from '@/lib/embedded-work';
import { expandSnippets, walkBlocks } from '@/lib/site-library';
import { pagePreview } from '@/lib/page-presentation';
export function LibraryPalace({
  documents,
  siteId,
  pageId,
  hall,
  roomId,
  onNavigate,
  onOpen,
  canEdit,
}: {
  documents: LibraryDocument[];
  siteId?: string;
  pageId?: string;
  hall?: number;
  roomId?: string;
  onNavigate: (site?: string, page?: string, hall?: number, room?: string) => void;
  onOpen: (document: LibraryDocument) => void;
  canEdit: boolean;
}) {
  const [loaded, setLoaded] = useState<{ id: string; site: SiteDefinition } | null>(null),
    [failure, setFailure] = useState<{ id: string; message: string } | null>(null),
    [retry, setRetry] = useState(0);
  const title = useRef<HTMLHeadingElement>(null),
    previous = useRef('');
  const document = documents.find((d) => d.id === siteId);
  const selectedDocumentId = document?.id;
  const error = failure && failure.id === siteId ? failure.message : '';
  useEffect(() => {
    if (!siteId || !selectedDocumentId) return;
    const controller = new AbortController();
    void request('admin/sites/' + siteId, { signal: controller.signal })
      .then((raw) => {
        if (!controller.signal.aborted) {
          setLoaded({ id: siteId, site: siteRecord.parse(raw).draft });
          setFailure(null);
        }
      })
      .catch((e) => {
        if (!controller.signal.aborted) setFailure({ id: siteId, message: e.message });
      });
    return () => controller.abort();
  }, [siteId, selectedDocumentId, retry]);
  const site = loaded && loaded.id === siteId && document ? loaded.site : null;
  const page = site?.pages.find((p) => p.id === pageId);
  const spatial = useMemo(() => documentPalace(documents, hall), [documents, hall]);
  const trail = site ? pageTrail(site, page) : [];
  const preview =
    site && page
      ? pagePreview(
          page,
          expandSnippets(site, [
            ...(site.templates.find((t) => t.id === page.templateId)?.blocks || []),
            ...page.blocks,
          ]),
        )
      : null;
  const related =
    site && page
      ? new Set(
          walkBlocks(expandSnippets(site, page.blocks))
            .map((b) => b.settings.embedSite)
            .filter((id) => id && id !== site.id),
        )
      : new Set<string>();
  const href =
    document && site
      ? documentHref({
          ...document,
          resume: {
            pageId: page?.id || site.pages.find((p) => p.path === '/')!.id,
            pagePath: page?.path || '/',
            mode: 'content',
          },
        })
      : '';
  useEffect(() => {
    const next = (siteId || '') + ':' + (pageId || '');
    if (previous.current !== next) {
      previous.current = next;
      title.current?.focus({ preventScroll: true });
      title.current?.scrollIntoView({ block: 'nearest' });
    }
  }, [siteId, pageId, site]);
  return (
    <section className="library-palace" aria-label="Document memory palace">
      <header>
        <nav aria-label="Palace location">
          <button
            onClick={() =>
              onNavigate(
                undefined,
                undefined,
                document?.palacePosition === undefined
                  ? undefined
                  : Math.floor(document.palacePosition / 96),
                document?.palacePosition === undefined
                  ? undefined
                  : 'room-' + Math.floor(document.palacePosition / 8),
              )
            }
          >
            Documents palace
          </button>
          {document && (
            <>
              <span aria-hidden="true"> / </span>
              <button onClick={() => onNavigate(document.id)}>{document.name}</button>
            </>
          )}
          {trail.map((p) => (
            <span key={p.id}>
              <span aria-hidden="true"> / </span>
              <button
                aria-current={p.id === page?.id ? 'location' : undefined}
                onClick={() => onNavigate(siteId, p.id)}
              >
                {p.title}
              </button>
            </span>
          ))}
        </nav>
        <div className="palace-location-heading">
          <div>
            <h2 ref={title} tabIndex={-1}>
              {page?.title || document?.name || 'Your documents, as a place'}
            </h2>
            <p>
              {siteId
                ? 'Page doors follow this website’s hierarchy and links.'
                : 'Every document has a door. Enter it to explore the pages inside.'}
            </p>
          </div>
          {document && site && (
            <div className="actions">
              <Link
                className="button gold"
                href={canEdit ? href : siteBase(site.id, true) + (page?.path || '/')}
                onClick={() =>
                  onOpen({
                    ...document,
                    resume: {
                      pageId: page?.id || site.pages.find((p) => p.path === '/')!.id,
                      pagePath: page?.path || '/',
                      mode: 'content',
                    },
                  })
                }
              >
                {canEdit ? (page ? 'Edit this page' : 'Open editor') : 'Open saved preview'}
              </Link>
              <a
                href={siteBase(site.id, true) + (page?.path || '/')}
                target="_blank"
                rel="noreferrer"
              >
                Preview ↗
              </a>
            </div>
          )}
        </div>
      </header>
      {siteId && !document ? (
        <p role="status">
          This document is outside the current view or no longer exists.{' '}
          <button onClick={() => onNavigate()}>Return to the document doors</button>
        </p>
      ) : siteId && !site ? (
        error ? (
          <div role="alert">
            {error}
            <button
              onClick={() => {
                setFailure(null);
                setRetry((n) => n + 1);
              }}
            >
              Try again
            </button>
            <button onClick={() => onNavigate()}>Back to documents</button>
          </div>
        ) : (
          <p role="status">Opening this website’s palace…</p>
        )
      ) : (
        <>
          {pageId && !page && (
            <p role="status">That page no longer exists. Showing this website’s doors.</p>
          )}
          {!site && spatial.halls.length > 1 && (
            <label className="palace-hall-picker">
              Hall
              <select
                value={spatial.hall}
                onChange={(e) => onNavigate(siteId, pageId, Number(e.target.value))}
              >
                {spatial.halls.map((h) => (
                  <option key={h} value={h}>
                    Rooms {h * 12 + 1}–{h * 12 + 12}
                  </option>
                ))}
              </select>
            </label>
          )}
          {site ? (
            <PageRooms
              site={site}
              pageId={page?.id}
              showExcerpt={false}
              onEnter={(id) => {
                if (confirmEmbeddedLeave()) onNavigate(site.id, id);
              }}
            />
          ) : spatial.items.length ? (
            <Palace
              key={(siteId || 'documents') + ':' + (page?.id || '') + ':' + spatial.hall}
              memories={spatial.items}
              providedLayout={spatial.layout}
              mode="navigation"
              activeRoom={roomId}
              onActiveRoom={(room) => onNavigate(siteId, pageId, spatial.hall, room)}
              itemStyle="door"
              onSelectPage={(item) => onNavigate(spatial.targets[item.id])}
            />
          ) : (
            <p className="palace-path-end">
              {page
                ? 'This page has no child pages or outgoing page links. Use Edit this page, or choose a place in the breadcrumb above.'
                : 'New documents will appear here automatically.'}
            </p>
          )}
          {preview && (
            <article className="palace-page-excerpt">
              {preview.imageUrl && <img src={preview.imageUrl} alt="" />}
              <div>
                <strong>From this page</strong>
                <p>
                  {preview.description || 'Open the editor to add writing, images and components.'}
                </p>
              </div>
            </article>
          )}
          {!!related.size && (
            <section aria-label="Connected websites">
              <h3>Doors to connected websites</h3>
              {documents
                .filter((d) => related.has(d.id))
                .map((d) => (
                  <button key={d.id} onClick={() => onNavigate(d.id)}>
                    Enter {d.name} →
                  </button>
                ))}
            </section>
          )}
        </>
      )}
    </section>
  );
}
