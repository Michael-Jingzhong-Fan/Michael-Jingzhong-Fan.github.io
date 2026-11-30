import Link from 'next/link';
import type { SiteBlock } from '@/lib/site-builder';
import { siteHref } from '@/lib/site-links';
export function SiteNavigation({
  block: b,
  base = '',
  navigation = [],
  editing = false,
}: {
  block: SiteBlock;
  base?: string;
  navigation?: { label: string; path: string }[];
  editing?: boolean;
}) {
  const edge = b.settings.navigationEdge || 'flow';
  const vertical = edge === 'left' || edge === 'right' || (edge === 'flow' && b.layout === 'list');
  const links = b.settings.navigationLinks?.length ? b.settings.navigationLinks : navigation;
  const contents = (
    <div className="navigation-links">
      {links.map((n, i) => (
        <Link key={i} href={siteHref(base, n.path)}>
          {n.label}
        </Link>
      ))}
      {!links.length && editing && <span>Add menu links in Configure</span>}
    </div>
  );
  return (
    <nav
      aria-label={b.title || 'Page navigation'}
      data-edge={edge}
      className={`module-nav navigation-dock ${vertical ? 'navigation-vertical' : 'navigation-horizontal'} ${b.settings.navigationSticky ? 'navigation-sticky' : ''}`}
    >
      {b.settings.navigationMode === 'collapsible' ? (
        <details open={editing ? true : undefined}>
          <summary>{b.title || 'Menu'}</summary>
          {contents}
        </details>
      ) : (
        contents
      )}
    </nav>
  );
}
