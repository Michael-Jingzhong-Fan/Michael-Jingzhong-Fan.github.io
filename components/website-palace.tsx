'use client';
import { confirmEmbeddedLeave } from '@/lib/embedded-work';
import { useState, useMemo } from 'react';
import Link from 'next/link';
import { useRevealEditor } from './use-reveal-editor';
import { PagePresentationEditor } from './page-presentation-editor';
import { PalacePagePreview } from './palace-page-preview';
import { Palace } from './palace';
import { PalaceEditor } from './palace-editor';
import { arrangeWebsite, palacePages, type WebsitePalace } from '@/lib/website-palace';
import { movePage, disconnectPageLink } from '@/lib/page-navigation';
import { newBlock, siteBase, type SiteDefinition } from '@/lib/site-builder';
import { walkBlocks } from '@/lib/site-library';
export function WebsitePalaceView({
  site,
  onChange,
  onSelect,
  onSave,
  busy = false,
  dirty = false,
  canEdit = true,
}: {
  site: SiteDefinition;
  onChange: (site: SiteDefinition) => void;
  onSelect: (index: number) => void;
  onSave: () => void;
  busy?: boolean;
  dirty?: boolean;
  canEdit?: boolean;
}) {
  const palace = useMemo(() => arrangeWebsite(site), [site]);
  const [selected, setSelected] = useState(site.pages[0].id);
  const [target, setTarget] = useState('');
  const [selectionTick, setSelectionTick] = useState(0);
  const selectionPanel = useRevealEditor(selectionTick);

  const memories = palacePages(site, palace);
  const page = site.pages.find((p) => p.id === selected) || site.pages[0];
  function change(value: WebsitePalace) {
    onChange({ ...site, pagePalace: value });
  }
  const outgoing = walkBlocks(page.blocks).filter((b) => b.settings.pageId);
  return (
    <section className="panel form-grid" aria-label="Website memory palace">
      <h2>Your website as a place</h2>
      <p>
        The same pages as your outline. Arrange their locations, explore in 3D, or select a page to
        edit its relationships. Moving an object keeps its address and links unchanged.
      </p>
      {canEdit && (
        <button
          disabled={busy}
          onClick={() => {
            const next = structuredClone(palace);
            Object.keys(next.pages).forEach((id, i) => {
              if (next.layout.placements[id]) return;
              const room = next.layout.rooms[Math.floor(i / 16) % next.layout.rooms.length];
              next.layout.placements[id] = {
                room: room.id,
                x: Math.max(
                  -room.width / 2 + 0.5,
                  Math.min(room.width / 2 - 0.5, ((i % 4) - 1.5) * 1.5),
                ),
                z: Math.max(
                  -room.depth / 2 + 0.5,
                  Math.min(room.depth / 2 - 0.5, ((Math.floor(i / 4) % 4) - 1.5) * 1.5),
                ),
                yaw: 0,
              };
            });
            change(next);
          }}
        >
          Place unarranged pages
        </button>
      )}
      <Palace
        key={site.id + ':' + palace.layout.rooms.map((r) => r.id).join(',')}
        memories={memories}
        providedLayout={palace.layout}
        onSelectPage={(m) => {
          if (!confirmEmbeddedLeave()) return;
          setSelected(palace.pages[m.id]);
          setSelectionTick((t) => t + 1);
        }}
      />
      <label ref={selectionPanel as React.RefObject<HTMLLabelElement>}>
        Selected page
        <select
          value={page.id}
          onChange={(e) => {
            if (confirmEmbeddedLeave()) setSelected(e.target.value);
          }}
        >
          {site.pages.map((p) => (
            <option key={p.id} value={p.id}>
              {p.title}
            </option>
          ))}
        </select>
      </label>
      <PalacePagePreview
        key={page.id + JSON.stringify(page.presentation)}
        site={site}
        page={page}
        base={siteBase(site.id, true)}
        draftDirty={dirty}
      />
      <div className="actions">
        <button
          onClick={() => {
            if (confirmEmbeddedLeave()) onSelect(site.pages.indexOf(page));
          }}
        >
          Edit this page
        </button>
        <Link href={siteBase(site.id, true) + (page.path === '/' ? '' : page.path)} target="_blank">
          Open page preview ↗
        </Link>
      </div>
      <fieldset disabled={!canEdit || busy}>
        <details>
          <summary>What this page shows when embedded or placed in the palace</summary>
          <PagePresentationEditor
            site={site}
            page={page}
            onChange={(presentation) => {
              if (!confirmEmbeddedLeave()) return;
              onChange({
                ...site,
                pages: site.pages.map((p) => (p.id === page.id ? { ...p, presentation } : p)),
              });
            }}
          />
        </details>
        <label>
          Parent page
          <select
            value={
              site.pages
                .filter((p) => page.path.startsWith(p.path + '/'))
                .sort((a, b) => b.path.length - a.path.length)[0]?.id || ''
            }
            disabled={page.path === '/'}
            onChange={(e) => onChange(movePage(site, page.id, e.target.value))}
          >
            <option value="">Top level</option>
            {site.pages
              .filter((p) => p.id !== page.id && !p.path.startsWith(page.path + '/'))
              .map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title}
                </option>
              ))}
          </select>
        </label>
        <label>
          Link this page to
          <select value={target} onChange={(e) => setTarget(e.target.value)}>
            <option value="">Choose a destination</option>
            {site.pages
              .filter((p) => p.id !== page.id)
              .map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title}
                </option>
              ))}
          </select>
        </label>
        <button
          disabled={!target || outgoing.some((b) => b.settings.pageId === target)}
          onClick={() => {
            const destination = site.pages.find((p) => p.id === target)!;
            onChange({
              ...site,
              pages: site.pages.map((p) =>
                p.id === page.id
                  ? {
                      ...p,
                      blocks: [
                        ...p.blocks,
                        {
                          ...newBlock('button'),
                          title: destination.title,
                          href: destination.path,
                          settings: { pageId: destination.id },
                        },
                      ],
                    }
                  : p,
              ),
            });
          }}
        >
          Add page link
        </button>
        <section aria-label="Page links">
          <h3>Links from this page</h3>
          {outgoing.length ? (
            <ul>
              {outgoing.map((block) => {
                const target = site.pages.find((p) => p.id === block.settings.pageId);
                return (
                  <li key={block.id}>
                    {target?.title || 'Unavailable page'}{' '}
                    <button onClick={() => onChange(disconnectPageLink(site, page.id, block.id))}>
                      Remove link to {target?.title || 'page'}
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p>No page links yet.</p>
          )}
        </section>
        <PalaceEditor
          itemLabel="page"
          value={palace.layout}
          memories={memories}
          change={(layout) => change({ ...palace, layout })}
          busy={busy}
          onSave={onSave}
          error=""
          dirty={dirty}
        />
      </fieldset>
      <p>
        Save privately in the workshop. Publishing this website publishes its saved page arrangement
        with its design.
      </p>
    </section>
  );
}
