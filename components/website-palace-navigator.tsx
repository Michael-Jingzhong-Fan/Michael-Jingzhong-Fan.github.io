'use client';
import { confirmEmbeddedLeave } from '@/lib/embedded-work';
import Link from 'next/link';
import { useState } from 'react';
import { PalacePagePreview } from './palace-page-preview';
import { PageRooms } from './page-rooms';
import type { SiteDefinition } from '@/lib/site-builder';
export function WebsitePalaceNavigator({
  site,
  base = '',
  initialPageId = '',
}: {
  site: SiteDefinition;
  base?: string;
  initialPageId?: string;
}) {
  const [pageId, setPageId] = useState(initialPageId);
  const [opened, setOpened] = useState(false);
  if (site.pages.length < 2 && !site.pagePalace) return null;
  const page = site.pages.find((p) => p.id === pageId);
  return (
    <details
      className="panel"
      onToggle={(event) => {
        if (event.currentTarget.open) setOpened(true);
      }}
    >
      <summary>Explore this website as a memory palace</summary>
      {opened && (
        <PageRooms
          site={site}
          base={base}
          pageId={pageId}
          onEnter={(id) => {
            if (confirmEmbeddedLeave()) setPageId(id);
          }}
        />
      )}
      {page && (
        <section aria-live="polite">
          <h2>{page.title}</h2>
          <PalacePagePreview
            key={page.id + JSON.stringify(page.presentation)}
            site={site}
            page={page}
            base={base}
          />
          <Link className="button gold" href={base + (page.path === '/' ? '/' : page.path)}>
            Open {page.title} ↗
          </Link>
        </section>
      )}
    </details>
  );
}
