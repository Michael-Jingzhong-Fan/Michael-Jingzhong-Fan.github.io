'use client';
import { useEffect, useState } from 'react';
import type { SitePage } from '@/lib/site-builder';
import { confirmEmbeddedLeave } from '@/lib/embedded-work';
import { siteHref } from '@/lib/site-links';
import { PagePresentationFrame } from './page-presentation-frame';
/** Keep an open projection and its application state stable until it can be refreshed safely. */
export function PalaceWallPage({
  siteId,
  page,
  base,
  dirty,
  summary,
  mode,
}: {
  siteId: string;
  page: SitePage;
  base: string;
  dirty: boolean;
  summary: string;
  mode: string;
}) {
  const href =
    siteHref(base.startsWith('/studio/') ? base : '/sites/' + siteId, page.path) +
    '?presentation=1';
  const [snapshot, setSnapshot] = useState(() => (dirty ? null : { href, revision: 0, mode }));
  useEffect(() => {
    let active = true;
    if (!snapshot && !dirty)
      queueMicrotask(() => {
        if (active) setSnapshot({ href, revision: 0, mode });
      });
    return () => {
      active = false;
    };
  }, [snapshot, dirty, href, mode]);
  return (
    <section className="palace-wall-document" aria-label="Page projected on the wall">
      <header>
        <strong>{page.title}</strong>
        {dirty ? (
          <span>{snapshot ? 'Unsaved changes · showing saved content' : 'Unsaved page'}</span>
        ) : snapshot ? (
          <button
            onClick={() => {
              if (confirmEmbeddedLeave())
                setSnapshot({ href, revision: snapshot.revision + 1, mode });
            }}
          >
            Refresh projection
          </button>
        ) : null}
      </header>
      {(snapshot?.mode || mode) === 'link' ? (
        <p>Link-only page</p>
      ) : snapshot ? (
        <PagePresentationFrame
          key={snapshot.revision}
          href={snapshot.href}
          siteId={siteId}
          path={page.path}
          title={page.title}
          base={base}
          className="palace-wall-frame"
        />
      ) : (
        <div>
          <h2>{page.title}</h2>
          <p>{summary}</p>
          <small>Save this page to project its representative component.</small>
        </div>
      )}
    </section>
  );
}
