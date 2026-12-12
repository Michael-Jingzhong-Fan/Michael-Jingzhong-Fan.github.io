'use client';
import Link from 'next/link';
import { DocumentsLink } from './documents-link';
import { usePathname } from 'next/navigation';
import { useWorkspace } from './workspace-context';
import { workspaceHref } from '@/lib/workspace-navigation';
import { ActionPopover } from './action-popover';
export function WorkspaceNavigation() {
  const path = usePathname();
  const { scope } = useWorkspace();
  if (
    [
      '/studio',
      '/studio/themes',
      '/studio/sites',
      '/studio/write',
      '/studio/interface',
      '/studio/recovery',
    ].includes(path)
  )
    return null;
  if (/^\/studio\/mailing\/(confirm|unsubscribe)$/.test(path)) return null;
  if (/^\/studio\/sites\/[^/]+\/preview(?:\/|$)/.test(path)) return null;
  return (
    <nav className="workspace-navigation workspace-utility-nav" aria-label="Workspace navigation">
      <DocumentsLink>← Documents</DocumentsLink>
      <strong>
        {path.startsWith('/studio/mailing')
          ? 'Mailing lists'
          : (
              {
                '/studio/examples': 'Template examples',
                '/studio/account': 'Account & collaborators',
                '/studio/capabilities': 'Template capabilities',
                '/studio/legacy': 'Legacy content editor',
              } as Record<string, string>
            )[path] || 'Workspace'}
      </strong>
      <ActionPopover
        label="Workspace tools"
        triggerContent="Workspace tools"
        className="workspace-tools"
      >
        {[
          [workspaceHref('write', scope), 'Entries'],
          [workspaceHref('sites', scope), 'Open document editor'],
          ['/studio/examples', 'Template examples'],
          ['/studio/capabilities', 'Template capabilities'],
          ['/studio/account', 'Account & collaborators'],
          ['/studio/mailing', 'Mailing lists'],
          ['/studio/interface', 'Customize editor'],
        ].map(([href, label]) => (
          <Link
            key={href}
            href={href}
            aria-current={path === href.split('?')[0] ? 'page' : undefined}
          >
            {label}
          </Link>
        ))}
      </ActionPopover>
    </nav>
  );
}
