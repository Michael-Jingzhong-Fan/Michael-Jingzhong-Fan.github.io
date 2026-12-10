'use client';
import { confirmEmbeddedLeave } from '@/lib/embedded-work';
import { useState, useMemo, useRef } from 'react';
import Link from 'next/link';
import { PagePresentationEditor } from './page-presentation-editor';
import { PalacePagePreview } from './palace-page-preview';
import { PalaceEditor } from './palace-editor';
import { arrangeWebsite, palacePages, placeUnarrangedPages } from '@/lib/website-palace';
import { movePage } from '@/lib/page-navigation';
import { canNestDocumentPage } from '@/lib/page-creation';
import { siteBase, type SiteDefinition } from '@/lib/site-builder';
import { pageGraph, connectPages, disconnectPages } from '@/lib/page-graph';
import { PageRooms } from './page-rooms';
import { PageConnectionGraph } from './page-connection-graph';
type PageConnectionsProps = {
  site: SiteDefinition;
  onChange: (site: SiteDefinition) => void;
  onSelect: (index: number) => void;
  onSave: () => void;
  busy?: boolean;
  dirty?: boolean;
  canEdit?: boolean;
  view?: 'palace' | 'graph';
  pageId?: string;
  onPageChange?: (id: string) => void;
  onAddPage?: (parentId: string) => void;
};
export function WebsitePalaceView(props: PageConnectionsProps) {
  const {
    site,
    onChange,
    onSelect,
    busy = false,
    dirty = false,
    canEdit = true,
    view = 'palace',
    onAddPage,
  } = props;
  const [selected, setSelected] = useState(
    props.pageId || site.pages.find((p) => p.path === '/')!.id,
  );
  const [target, setTarget] = useState(''),
    [error, setError] = useState(''),
    [custom, setCustom] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const detailsTrigger = useRef<HTMLButtonElement>(null);
  const graph = useMemo(() => pageGraph(site), [site]);
  const node = graph.nodes.find((n) => n.page.id === (props.pageId || selected)) || graph.nodes[0],
    page = node.page;
  const links = graph.edges.filter((e) => e.from === page.id && e.kind === 'link');
  const children = graph.nodes.filter((n) => n.parentId === page.id);
  function choosePage(id: string) {
    setSelected(id);
    props.onPageChange?.(id);
  }
  function enter(id: string) {
    if (confirmEmbeddedLeave()) {
      choosePage(id);
      setTarget('');
      setError('');
    }
  }
  function edit(action: () => SiteDefinition) {
    if (!canEdit || busy) return false;
    try {
      onChange(action());
      setError('');
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The connection could not be changed.');
      return false;
    }
  }
  return (
    <section className="page-connections" aria-label="Website memory palace">
      <header>
        <h2>{view === 'graph' ? 'Pages & connections' : 'Your website as rooms'}</h2>
        <button
          className="room-details-trigger"
          ref={detailsTrigger}
          aria-expanded={detailsOpen}
          onClick={() => {
            if (!detailsOpen || confirmEmbeddedLeave()) setDetailsOpen(!detailsOpen);
          }}
        >
          Page details
        </button>
        <label>
          Selected page
          <select value={page.id} onChange={(e) => enter(e.target.value)}>
            {site.pages.map((p) => (
              <option key={p.id} value={p.id}>
                {p.title}
              </option>
            ))}
          </select>
        </label>
      </header>
      <p className="graph-legend">
        Each page is a room. Parent rooms define the website hierarchy; page links create doors.
        Both views use the same document.
      </p>
      {error && <p role="alert">{error}</p>}
      <div className="page-connections-workspace">
        {view === 'graph' ? (
          <PageConnectionGraph
            site={site}
            selected={page.id}
            onSelect={enter}
            disabled={busy || !canEdit}
            onMove={(id, parent) => {
              if (confirmEmbeddedLeave() && edit(() => movePage(site, id, parent))) choosePage(id);
            }}
          />
        ) : (
          <PageRooms
            site={site}
            pageId={page.id}
            onEnter={enter}
            base={siteBase(site.id, true)}
            draftDirty={dirty}
          />
        )}
        <aside
          className="page-connections-properties"
          aria-label="Page connections"
          data-mobile-open={detailsOpen}
        >
          <button
            className="close-room-details"
            onClick={() => {
              if (confirmEmbeddedLeave()) {
                setDetailsOpen(false);
                detailsTrigger.current?.focus({ preventScroll: true });
              }
            }}
          >
            Close page details
          </button>
          <span className="eyebrow">SELECTED ROOM · LEVEL {node.depth}</span>
          <h3>{page.title}</h3>
          <button
            className="button gold"
            disabled={!canEdit}
            onClick={() => {
              if (confirmEmbeddedLeave()) onSelect(site.pages.indexOf(page));
            }}
          >
            Edit this page
          </button>
          <Link
            href={siteBase(site.id, true) + (page.path === '/' ? '' : page.path)}
            target="_blank"
            rel="noreferrer"
          >
            Open page preview ↗
          </Link>
          <fieldset disabled={!canEdit || busy}>
            <label>
              Parent page
              <select
                value={node.parentId}
                disabled={page.path === '/'}
                onChange={(e) => edit(() => movePage(site, page.id, e.target.value))}
              >
                <option value="">{page.path === '/' ? 'Home · top level' : 'Top level'}</option>
                {site.pages
                  .filter(
                    (p) =>
                      p.id !== page.id &&
                      canNestDocumentPage(site, p.path) &&
                      !(page.path !== '/' && p.path.startsWith(page.path + '/')),
                  )
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.title}
                    </option>
                  ))}
              </select>
            </label>
            <small>Moving a room moves its child pages and updates their website links.</small>
            {onAddPage && (
              <button
                disabled={!canNestDocumentPage(site, page.path)}
                onClick={() => onAddPage(page.id)}
              >
                Add a child page
              </button>
            )}
            {!!children.length && (
              <details>
                <summary>Child pages ({children.length})</summary>
                <ul className="connection-links">
                  {children.map((child) => (
                    <li key={child.page.id}>
                      <button onClick={() => enter(child.page.id)}>{child.page.title} →</button>
                    </li>
                  ))}
                </ul>
              </details>
            )}
            <details open>
              <summary>Additional page links</summary>
              {links.length ? (
                <ul className="connection-links">
                  {links.map((edge) => (
                    <li key={edge.id}>
                      <span>
                        {site.pages.find((p) => p.id === edge.to)?.title}
                        {edge.sources.some((s) => !s.owned) && <small> · Shared design</small>}
                      </span>
                      <button
                        disabled={edge.sources.some((s) => !s.owned)}
                        aria-label={
                          'Remove link to ' + site.pages.find((p) => p.id === edge.to)?.title
                        }
                        onClick={() => edit(() => disconnectPages(site, page.id, edge.to))}
                      >
                        Remove
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p>No additional page links.</p>
              )}
              <label>
                Link this page to
                <select value={target} onChange={(e) => setTarget(e.target.value)}>
                  <option value="">Choose a destination</option>
                  {site.pages
                    .filter((p) => p.id !== page.id && !links.some((e) => e.to === p.id))
                    .map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.title}
                      </option>
                    ))}
                </select>
              </label>
              <button
                disabled={!target}
                onClick={() => {
                  edit(() => connectPages(site, page.id, target));
                  setTarget('');
                }}
              >
                Add page link
              </button>
            </details>
            <details>
              <summary>What this page shows when embedded or placed in the palace</summary>
              <PagePresentationEditor
                site={site}
                page={page}
                onChange={(presentation) => {
                  if (confirmEmbeddedLeave())
                    edit(() => ({
                      ...site,
                      pages: site.pages.map((p) => (p.id === page.id ? { ...p, presentation } : p)),
                    }));
                }}
              />
            </details>
          </fieldset>
          <details>
            <summary>Embedded preview</summary>
            <PalacePagePreview
              key={page.id}
              site={site}
              page={page}
              base={siteBase(site.id, true)}
              draftDirty={dirty}
            />
          </details>
        </aside>
      </div>
      <details onToggle={(e) => setCustom(e.currentTarget.open)}>
        <summary>Custom gallery arrangement · advanced</summary>
        <p>
          This decorative gallery is separate from navigation. Rooms and connections above always
          follow the website.
        </p>
        {custom && <CustomWebsiteGallery {...props} />}
      </details>
    </section>
  );
}
function CustomWebsiteGallery({
  site,
  onChange,
  onSave,
  busy = false,
  dirty = false,
  canEdit = true,
}: PageConnectionsProps) {
  const palace = useMemo(() => arrangeWebsite(site), [site]);
  const memories = palacePages(site, palace);
  return (
    <section className="panel form-grid" aria-label="Decorative page gallery">
      <fieldset disabled={!canEdit || busy}>
        <button onClick={() => onChange({ ...site, pagePalace: placeUnarrangedPages(palace) })}>
          Place unarranged pages
        </button>
        <PalaceEditor
          itemLabel="page"
          value={palace.layout}
          memories={memories}
          change={(layout) => onChange({ ...site, pagePalace: { ...palace, layout } })}
          busy={busy}
          onSave={onSave}
          error=""
          dirty={dirty}
        />
      </fieldset>
    </section>
  );
}
