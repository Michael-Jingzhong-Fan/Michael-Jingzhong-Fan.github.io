'use client';
import Link from 'next/link';
import { DocumentsLink } from './documents-link';
import { usePathname } from 'next/navigation';
import { useWorkspace } from './workspace-context';
import { workspaceHref } from '@/lib/workspace-navigation';
export function WorkspaceNavigation() {
  const path = usePathname();
  const { scope } = useWorkspace();
  if (
    ['/studio', '/studio/sites', '/studio/write', '/studio/interface', '/studio/recovery'].includes(
      path,
    )
  )
    return null;
  if (/^\/studio\/mailing\/(confirm|unsubscribe)$/.test(path)) return null;
  if (/^\/studio\/sites\/[^/]+\/preview(?:\/|$)/.test(path)) return null;
  return (
    <nav className="workspace-navigation" aria-label="Workspace navigation">
      {[
        ['/', 'Home'],
        ['/studio', 'Documents'],
        [workspaceHref('write', scope), 'Entries'],
        [workspaceHref('sites', scope), 'Website builder'],
        ['/studio/examples', 'Examples'],
        ['/studio/account', 'Account'],
      ].map(([href, label]) =>
        href === '/studio' ? (
          <DocumentsLink key={href}>{label}</DocumentsLink>
        ) : (
          <Link
            key={href}
            href={href}
            aria-current={path === href.split('?')[0] ? 'page' : undefined}
          >
            {label}
          </Link>
        ),
      )}
    </nav>
  );
}
