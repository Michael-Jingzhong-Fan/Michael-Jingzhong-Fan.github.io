'use client';
import { useState, useRef, useEffect } from 'react';
import { BuilderStageHeading } from './builder-stage-heading';
import limits from '@/lib/builder-limits.json';
import { pageSchema, type SiteDefinition, type SitePage } from '@/lib/site-builder';
import { pageOutline } from '@/lib/workspace-navigation';
import { canNestDocumentPage } from '@/lib/page-creation';
import {
  readBuilderClipboard,
  rememberBuilderClipboard,
  writeBuilderClipboard,
} from '@/lib/builder-clipboard';
import { useBuilderPaste } from './use-builder-paste';
import {
  textTarget,
  selectedText,
  modifierKey,
  historyKey,
  focusOutsideMenu,
} from '@/lib/editor-shortcuts';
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
  onAddPage,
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
  onAddPage?: (parentId?: string) => void;
}) {
  const [details, setDetails] = useState(false);
  const [query, setQuery] = useState('');
  const [context, setContext] = useState<{ index: number; x: number; y: number } | null>(null);
  const [clipboardNotice, setClipboardNotice] = useState('');
  const list = useRef<HTMLOListElement>(null);
  const visible = pageOutline(site.pages).filter(
    ({ page }) =>
      !query || (page.title + ' ' + page.path).toLowerCase().includes(query.toLowerCase()),
  );
  const clipboard = useBuilderPaste((packet) => {
    if (canEdit && onPaste && packet.format === 'in-between-page') pastePage(packet, true);
  }, site.id);
  function copyPage(index = selected) {
    const packet = {
      format: 'in-between-page' as const,
      siteId: site.id,
      page: site.pages[index],
    };
    rememberBuilderClipboard(packet);
    setClipboardNotice('Page copied. Paste it into this website outline.');
    return packet;
  }
  function pastePage(packet: { siteId: string; page: SitePage }, fallback = false) {
    if (packet.siteId !== site.id) {
      setClipboardNotice(
        'Use File → Merge to copy pages and their entry sources between documents.',
      );
      return;
    }
    onPaste?.(pageSchema.parse(packet.page));
    setContext(null);
    setClipboardNotice(
      fallback
        ? 'Pasted the last builder copy; the system clipboard was unavailable.'
        : 'Page pasted with its own content and linked layout.',
    );
  }
  function copyToClipboard(index = selected) {
    void writeBuilderClipboard(JSON.stringify(copyPage(index))).then((ok) => {
      if (!ok)
        setClipboardNotice(
          'Copied inside this builder. Use Paste copied page if the system clipboard is unavailable.',
        );
    });
  }
  function deletePage(index: number) {
    // Keep subsequent Undo in this editor when the focused row itself disappears.
    list.current?.focus({ preventScroll: true });
    onDelete?.(index);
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
        if (e.defaultPrevented || e.nativeEvent.isComposing || textTarget(e.target)) return;
        const focused = Number(
          (e.target as HTMLElement).closest('[data-page-index]')?.getAttribute('data-page-index') ??
            selected,
        );
        if (historyKey(e.nativeEvent) || modifierKey(e.nativeEvent, 's')) {
          clipboard.flush();
          setContext(null);
        }
        if (e.key === 'Escape') setContext(null);
        if (canEdit && modifierKey(e.nativeEvent, 'c') && !selectedText(e.target))
          copyToClipboard(focused);
        if (canEdit && onPaste && modifierKey(e.nativeEvent, 'v')) clipboard.schedule();
        if (
          canEdit &&
          !e.ctrlKey &&
          !e.metaKey &&
          !e.altKey &&
          (e.key === 'Delete' || e.key === 'Backspace')
        ) {
          e.preventDefault();
          if (!e.repeat) deletePage(focused);
        }
        if (canEdit && modifierKey(e.nativeEvent, 'd')) {
          e.preventDefault();
          if (!e.repeat) onDuplicate?.(focused);
        }
        if (list.current?.contains(e.target as Node) && !e.ctrlKey && !e.metaKey && !e.altKey) {
          if (['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(e.key)) {
            e.preventDefault();
            const position = visible.findIndex((item) => item.index === focused);
            const next =
              visible[
                e.key === 'Home'
                  ? 0
                  : e.key === 'End'
                    ? visible.length - 1
                    : Math.max(
                        0,
                        Math.min(visible.length - 1, position + (e.key === 'ArrowUp' ? -1 : 1)),
                      )
              ];
            if (next) {
              onSelect(next.index);
              requestAnimationFrame(() =>
                list.current
                  ?.querySelector<HTMLButtonElement>(`[data-page-index="${next.index}"]`)
                  ?.focus({ preventScroll: true }),
              );
            }
          }
          if (e.shiftKey && e.key === 'F10' && canEdit) {
            e.preventDefault();
            const box = (e.target as HTMLElement).getBoundingClientRect();
            onSelect(focused);
            setContext({ index: focused, x: box.left, y: box.bottom });
          }
        }
      }}
      onCopy={(e) => {
        if (!canEdit || textTarget(e.target) || selectedText(e.target)) return;
        e.preventDefault();
        const focused = Number(
          (e.target as HTMLElement).closest('[data-page-index]')?.getAttribute('data-page-index') ??
            selected,
        );
        e.clipboardData.setData('text/plain', JSON.stringify(copyPage(focused)));
      }}
      onPaste={(e) => {
        clipboard.cancel();
        if (!canEdit || !onPaste || textTarget(e.target)) return;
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
      <BuilderStageHeading eyebrow="WEBSITE OUTLINE" title="Pages in this website">
        {site.pages.length} {site.pages.length === 1 ? 'page' : 'pages'}
      </BuilderStageHeading>
      {canEdit && onAddPage && (
        <button
          className="page-outline-add button outline"
          disabled={site.pages.length >= limits.pages}
          onClick={() => onAddPage()}
        >
          <span aria-hidden="true">+</span> Add page
        </button>
      )}
      <details className="page-list-options">
        <summary>Page list options</summary>
        <label className="inline">
          <input type="checkbox" checked={details} onChange={(e) => setDetails(e.target.checked)} />
          Show page details
        </label>
      </details>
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
      <ol ref={list} tabIndex={-1}>
        {visible.map(({ page, index, depth }) => (
          <li key={page.id} style={{ paddingInlineStart: Math.min(depth, 5) * 16 }}>
            <button
              type="button"
              data-page-index={index}
              tabIndex={
                index ===
                (visible.some((item) => item.index === selected) ? selected : visible[0]?.index)
                  ? 0
                  : -1
              }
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
            top: Math.max(
              8,
              Math.min(context.y, window.innerHeight - Math.min(380, window.innerHeight - 16)),
            ),
            maxHeight: Math.min(380, window.innerHeight - 16),
            overflowY: 'auto',
          }}
          onBlur={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget)) setContext(null);
          }}
          onKeyDown={(event) => {
            if (event.key === 'Tab') {
              event.preventDefault();
              event.stopPropagation();
              const anchor =
                list.current?.querySelector<HTMLButtonElement>(`[data-page-index="${selected}"]`) ||
                null;
              setContext(null);
              focusOutsideMenu(anchor, event.shiftKey);
              return;
            }
            if (event.key === 'Escape') {
              event.preventDefault();
              event.stopPropagation();
              setContext(null);
              requestAnimationFrame(() =>
                list.current
                  ?.querySelector<HTMLButtonElement>(`[data-page-index="${selected}"]`)
                  ?.focus(),
              );
            }
            if (['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) {
              event.preventDefault();
              event.stopPropagation();
              const items = Array.from(
                event.currentTarget.querySelectorAll<HTMLButtonElement>('button:not(:disabled)'),
              );
              const index = items.indexOf(document.activeElement as HTMLButtonElement);
              items[
                event.key === 'Home'
                  ? 0
                  : event.key === 'End'
                    ? items.length - 1
                    : (index + (event.key === 'ArrowUp' ? -1 : 1) + items.length) % items.length
              ]?.focus();
            }
          }}
        >
          <button
            role="menuitem"
            onClick={() => {
              copyToClipboard(context.index);
              setContext(null);
            }}
          >
            Copy page
          </button>
          <button
            role="menuitem"
            disabled={readBuilderClipboard()?.format !== 'in-between-page'}
            onClick={() => {
              const packet = readBuilderClipboard();
              if (packet?.format === 'in-between-page') pastePage(packet);
            }}
          >
            Paste copied page
          </button>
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
          {onAddPage && (
            <button
              role="menuitem"
              disabled={
                site.pages.length >= limits.pages ||
                !canNestDocumentPage(site, site.pages[context.index].path)
              }
              onClick={() => {
                onAddPage(
                  site.pages[context.index].path === '/' ? '' : site.pages[context.index].id,
                );
                setContext(null);
              }}
            >
              Add subpage
            </button>
          )}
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
              deletePage(context.index);
              setContext(null);
            }}
          >
            Delete page
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setContext(null);
              onManage();
            }}
          >
            {managing ? 'Design selected page' : 'Page settings & new pages'}
          </button>
          <button role="menuitem" onClick={() => setContext(null)}>
            Close page menu
          </button>
        </div>
      )}
      <div className="actions">
        {canEdit && (
          <button
            type="button"
            aria-haspopup="menu"
            onClick={(e) => {
              const bounds = e.currentTarget.getBoundingClientRect();
              setContext({ index: selected, x: bounds.left, y: bounds.top });
            }}
          >
            Page actions ⋯
          </button>
        )}
      </div>
    </nav>
  );
}
