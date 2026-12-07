'use client';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { useWorkspace } from './workspace-context';
import { workspaceHref, pageOutline } from '@/lib/workspace-navigation';
import { DocumentsLink } from './documents-link';
export function PreviewNavigation({
  base,
  name,
  pages,
  revision,
}: {
  base: string;
  name: string;
  pages: { path: string; title: string }[];
  revision: number;
}) {
  const path = usePathname(),
    router = useRouter();
  const { setScope } = useWorkspace();
  const siteId = base.split('/')[3],
    pagePath = path.slice(base.length) || '/';
  useEffect(() => {
    setScope({ siteId, pagePath });
  }, [siteId, pagePath, setScope]);
  return (
    <nav className="builder-preview-banner preview-navigation" aria-label="Preview navigation">
      <div>
        <strong>PRIVATE SITE DRAFT · {name}</strong>
        <small>Revision {revision}</small>
      </div>
      <div className="actions">
        <Link href={base + '/'}>Website home</Link>
        <Link href="/studio/examples">Template examples</Link>
        <Link
          href={
            workspaceHref('sites', { siteId, pagePath }, { tool: 'content' }) + '&editor=content'
          }
        >
          Edit this page
        </Link>
        <Link href={workspaceHref('write', { siteId })}>Edit entries</Link>
        <DocumentsLink>Documents</DocumentsLink>
      </div>
      <label>
        Go to page
        <select
          value={path.slice(base.length) || '/'}
          onChange={(e) => router.push(base + (e.target.value === '/' ? '/' : e.target.value))}
        >
          {pageOutline(pages).map(({ page: p, depth }) => (
            <option key={p.path} value={p.path}>
              {'— '.repeat(depth)}
              {p.title}
            </option>
          ))}
        </select>
      </label>
    </nav>
  );
}
