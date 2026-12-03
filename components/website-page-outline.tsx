'use client';
import Link from 'next/link';
import { useState, useRef, useEffect } from 'react';
import { BuilderStageHeading } from './builder-stage-heading';
import { siteBase, pageSchema, type SiteDefinition, type SitePage } from '@/lib/site-builder';
import { pageOutline, workspaceHref } from '@/lib/workspace-navigation';
import { readBuilderClipboard, rememberBuilderClipboard } from '@/lib/builder-clipboard';
/** One page navigator, independent of the selected page's layout or application format. */
export function WebsitePageOutline({
  site,
  selected,
  onSelect,
  managing,
  onManage,
  onDuplicate,
  onDelete,
  onPaste,
  onOptions,
  canEdit = true,
}: {
  site: SiteDefinition;
  selected: number;
  onSelect: (index: number) => void;
  managing: boolean;
  onManage: () => void;
  onDuplicate?: (index: number) => void;
  onDelete?: (index: number) => void;
  onPaste?: (page: SitePage) => void;
  onOptions?: (index: number) => void;
  canEdit?: boolean;
}) {
  const [details, setDetails] = useState(false);
  const [query, setQuery] = useState('');
  const [context, setContext] = useState<{ index: number; x: number; y: number } | null>(null);
  const [clipboardNotice, setClipboardNotice] = useState('');
  const list = useRef<HTMLOListElement>(null);
  function copyPage() {
    const packet = {
      format: 'in-between-page' as const,
      siteId: site.id,
      page: site.pages[selected],
    };
    rememberBuilderClipboard(packet);
    setClipboardNotice('Page copied. Paste it into this website outline.');
    return packet;
  }
  function pastePage(packet: { siteId: string; page: SitePage }) {
    if (packet.siteId !== site.id) {
      setClipboardNotice(
        'Use File → Merge to copy pages and their entry sources between documents.',
      );
      return;
    }
    onPaste?.(pageSchema.parse(packet.page));
    setClipboardNotice('Page pasted with its own content and linked layout.');
  }
  useEffect(() => {
    const reveal = () => {
      const box = list.current,
        item = box?.querySelector<HTMLElement>('[aria-current="page"]');
      if (!box || !item) return;
      const parent = box.getBoundingClientRect(),
        child = item.getBoundingClientRect();
      if (child.bottom > parent.bottom) box.scrollTop += child.bottom - parent.bottom;
      else if (child.top < parent.top) box.scrollTop -= parent.top - child.top;
    };
    reveal();
    window.addEventListener('resize', reveal);
    return () => window.removeEventListener('resize', reveal);
  }, [selected, details, site.pages.length]);
  return (
    <nav
      className="page-outline panel"
      aria-label="Website pages"
      onKeyDown={(e) => {
        if ((e.target as HTMLElement).closest('input,textarea,select,[contenteditable=true]'))
          return;
        if (e.key === 'Escape') setContext(null);
        if (canEdit && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'c') copyPage();
        if (canEdit && onPaste && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'v') {
          const packet = readBuilderClipboard();
          if (packet?.format === 'in-between-page') {
            e.preventDefault();
            pastePage(packet);
          }
        }
        if (canEdit && (e.key === 'Delete' || e.key === 'Backspace')) {
          e.preventDefault();
          onDelete?.(selected);
        }
        if (canEdit && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd') {
          e.preventDefault();
          onDuplicate?.(selected);
        }
      }}
      onCopy={(e) => {
        if (
          !canEdit ||
          (e.target as HTMLElement).closest('input,textarea,select,[contenteditable=true]')
        )
          return;
        e.preventDefault();
        e.clipboardData.setData('text/plain', JSON.stringify(copyPage()));
      }}
      onPaste={(e) => {
        if (
          !canEdit ||
          !onPaste ||
          (e.target as HTMLElement).closest('input,textarea,select,[contenteditable=true]')
        )
          return;
        const raw = e.clipboardData.getData('text/plain');
        if (raw.length > 900000) return;
        try {
          const data = JSON.parse(raw);
          if (data.format !== 'in-between-page') return;
          e.preventDefault();
          pastePage({ siteId: data.siteId, page: pageSchema.parse(data.page) });
        } catch {
          setClipboardNotice('This clipboard does not contain a valid page.');
        }
      }}
    >
      <BuilderStageHeading eyebrow="WEBSITE OUTLINE" title="Pages in this website" />
      <label className="inline">
        <input type="checkbox" checked={details} onChange={(e) => setDetails(e.target.checked)} />
        Show page details
      </label>
      {details && <p>Subpages sit below their parent. Menus choose which pages visitors see.</p>}
      {site.pages.length > 8 && (
        <label>
          Find a page
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Page name or address"
          />
        </label>
      )}
      <ol ref={list}>
        {pageOutline(site.pages)
          .filter(
            ({ page }) =>
              !query || (page.title + ' ' + page.path).toLowerCase().includes(query.toLowerCase()),
          )
          .map(({ page, index, depth }) => (
            <li key={page.id} style={{ paddingInlineStart: Math.min(depth, 5) * 16 }}>
              <button
                type="button"
                aria-current={index === selected ? 'page' : undefined}
                onClick={() => onSelect(index)}
                onContextMenu={(e) => {
                  if (!canEdit) return;
                  e.preventDefault();
                  onSelect(index);
                  setContext({ index, x: e.clientX, y: e.clientY });
                }}
              >
                {page.title}
                {(details || !!query) && <small>{page.path === '/' ? 'Home' : page.path}</small>}
              </button>
            </li>
          ))}
      </ol>
      {clipboardNotice && <p role="status">{clipboardNotice}</p>}
      {context && (
        <div
          role="menu"
          aria-label="Page actions"
          className="design-context-menu"
          style={{
            position: 'fixed',
            left: Math.max(8, Math.min(context.x, window.innerWidth - 270)),
            top: Math.max(8, Math.min(context.y, window.innerHeight - 220)),
          }}
          onBlur={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget)) setContext(null);
          }}
        >
          <button
            role="menuitem"
            autoFocus
            onClick={() => {
              onDuplicate?.(context.index);
              setContext(null);
            }}
          >
            Duplicate page
          </button>
          <button
            role="menuitem"
            onClick={() => {
              onOptions?.(context.index);
              setContext(null);
            }}
          >
            Page and shared layout options
          </button>
          <button
            role="menuitem"
            disabled={site.pages[context.index]?.path === '/'}
            onClick={() => {
              onDelete?.(context.index);
              setContext(null);
            }}
          >
            Delete page
          </button>
          <button role="menuitem" onClick={() => setContext(null)}>
            Close page menu
          </button>
        </div>
      )}
      <div className="actions">
        <button type="button" onClick={onManage}>
          {managing ? 'Design selected page' : 'Page settings & new pages'}
        </button>
        <Link href={siteBase(site.id, true) + (site.pages[selected]?.path || '/')}>
          Preview selected page ↗
        </Link>
        <Link href={workspaceHref('write', { siteId: site.id })}>Write entries ↗</Link>
      </div>
    </nav>
  );
}
