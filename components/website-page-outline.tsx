'use client';
import Link from 'next/link';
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
  return (
    <nav className="page-outline panel" aria-label="Website pages">
      <h2>Pages in this website</h2>
      <p>Subpages sit below their parent. Menus choose which pages visitors see.</p>
      <ol>
        {pageOutline(site.pages).map(({ page, index, depth }) => (
          <li key={page.id} style={{ paddingInlineStart: Math.min(depth, 5) * 16 }}>
            <button
              type="button"
              aria-current={index === selected ? 'page' : undefined}
              onClick={() => onSelect(index)}
            >
              {page.title}
              <small>{page.path === '/' ? 'Home' : page.path}</small>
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
