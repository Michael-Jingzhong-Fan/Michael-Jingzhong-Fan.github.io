'use client';
import { confirmEmbeddedLeave } from '@/lib/embedded-work';
import { useState } from 'react';
import { pagePreview, pagePresentationLabels } from '@/lib/page-presentation';
import { expandSnippets } from '@/lib/site-library';
import { siteHref } from '@/lib/site-links';
import type { SiteDefinition, SitePage } from '@/lib/site-builder';
import { PagePresentationFrame } from './page-presentation-frame';
export function PalacePagePreview({
  site,
  page,
  base,
  draftDirty = false,
}: {
  site: SiteDefinition;
  page: SitePage;
  base: string;
  draftDirty?: boolean;
}) {
  // Keep the mounted document stable while its containing draft is being rearranged.
  const [opened, setOpened] = useState<{ url: string; title: string } | null>(null);
  const blocks = expandSnippets(site, [
    ...(site.templates.find((t) => t.id === page.templateId)?.blocks || []),
    ...page.blocks,
  ]);
  const { presentation } = pagePreview(page, blocks);
  const route = base.startsWith('/studio/') ? base : '/sites/' + site.id;
  return (
    <section className="form-grid" aria-label="Page presentation">
      <p>
        Showing: {pagePresentationLabels[presentation.mode]}. Uses this page’s shared embed
        settings.
      </p>
      {presentation.mode !== 'link' && (
        <button
          type="button"
          disabled={!opened && draftDirty}
          onClick={() => {
            if (opened && !confirmEmbeddedLeave()) return;
            setOpened(
              opened
                ? null
                : { url: siteHref(route, page.path) + '?presentation=1', title: page.title },
            );
          }}
        >
          {opened ? 'Close embedded preview' : 'Open embedded preview'}
        </button>
      )}
      {draftDirty && (
        <small>
          Save the website draft before opening this preview. It displays the last saved page.
        </small>
      )}
      {opened && presentation.mode !== 'link' && (
        <PagePresentationFrame
          href={opened.url}
          siteId={site.id}
          path={page.path}
          base={base}
          key={page.id}
          className="palace-page-preview"
          title={opened.title}
        />
      )}
    </section>
  );
}
