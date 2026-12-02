'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
export function WorkspaceNavigation() {
  const path = usePathname();
  if (/^\/studio\/sites\/[^/]+\/preview(?:\/|$)/.test(path)) return null;
  return (
    <nav className="workspace-navigation" aria-label="Workspace navigation">
      {[
        ['/', 'Home'],
        ['/studio', 'Studio'],
        ['/studio/write', 'Write & publish'],
        ['/studio/sites', 'Website builder'],
        ['/studio/examples', 'Examples'],
        ['/studio/capabilities', 'Capabilities'],
        ['/studio/account', 'Account'],
      ].map(([href, label]) => (
        <Link key={href} href={href} aria-current={path === href ? 'page' : undefined}>
          {label}
        </Link>
      ))}
    </nav>
  );
}
