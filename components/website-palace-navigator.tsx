'use client';
import { confirmEmbeddedLeave } from '@/lib/embedded-work';
import { useRevealEditor } from './use-reveal-editor';
import Link from 'next/link';
import { useState } from 'react';
import { PalacePagePreview } from './palace-page-preview';
import { Palace } from './palace';
import { palacePages } from '@/lib/website-palace';
import type { SiteDefinition } from '@/lib/site-builder';
export function WebsitePalaceNavigator({
  site,
  base = '',
}: {
  site: SiteDefinition;
  base?: string;
}) {
  const [pageId, setPageId] = useState('');
  const selectionPanel = useRevealEditor(pageId);
  if (!site.pagePalace) return null;
  const page = site.pages.find((p) => p.id === pageId);
  return (
    <details className="panel">
      <summary>Explore this website as a memory palace</summary>
      <Palace
        memories={palacePages(site, site.pagePalace)}
        providedLayout={site.pagePalace.layout}
        onSelectPage={(memory) => {
          if (confirmEmbeddedLeave()) setPageId(site.pagePalace!.pages[memory.id]);
        }}
      />
      {page && (
        <section ref={selectionPanel} aria-live="polite">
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
