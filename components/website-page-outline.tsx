'use client';
import Link from 'next/link';
import { useState, useRef, useEffect } from 'react';
import { BuilderStageHeading } from './builder-stage-heading';
import { siteBase, type SiteDefinition } from '@/lib/site-builder';
import { pageOutline, workspaceHref } from '@/lib/workspace-navigation';
/** One page navigator, independent of the selected page's layout or application format. */
export function WebsitePageOutline({
  site,
  selected,
  onSelect,
  managing,
  onManage,
}: {
  site: SiteDefinition;
  selected: number;
  onSelect: (index: number) => void;
  managing: boolean;
  onManage: () => void;
}) {
  const [details, setDetails] = useState(false);
  const list = useRef<HTMLOListElement>(null);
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
    <nav className="page-outline panel" aria-label="Website pages">
      <BuilderStageHeading eyebrow="WEBSITE OUTLINE" title="Pages in this website" />
      <label className="inline">
        <input type="checkbox" checked={details} onChange={(e) => setDetails(e.target.checked)} />
        Show page details
      </label>
      {details && <p>Subpages sit below their parent. Menus choose which pages visitors see.</p>}
      <ol ref={list}>
        {pageOutline(site.pages).map(({ page, index, depth }) => (
          <li key={page.id} style={{ paddingInlineStart: Math.min(depth, 5) * 16 }}>
            <button
              type="button"
              aria-current={index === selected ? 'page' : undefined}
              onClick={() => onSelect(index)}
            >
              {page.title}
              {details && <small>{page.path === '/' ? 'Home' : page.path}</small>}
            </button>
          </li>
        ))}
      </ol>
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
