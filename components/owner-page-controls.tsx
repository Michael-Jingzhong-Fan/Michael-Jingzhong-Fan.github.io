'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { request } from '@/lib/api';
export function OwnerPageControls({ siteId, path }: { siteId: string; path: string }) {
  const [owner, setOwner] = useState(false);
  useEffect(() => {
    const c = new AbortController();
    void request('accounts/me', { signal: c.signal })
      .then((v) => {
        if (!c.signal.aborted)
          setOwner(!!v && typeof v === 'object' && 'role' in v && v.role === 'owner');
      })
      .catch(() => {});
    return () => c.abort();
  }, []);
  if (!owner) return null;
  const query = new URLSearchParams({
    site: siteId,
    page: path,
    tool: 'content',
    editor: 'content',
  });
  return (
    <nav className="owner-page-controls" aria-label="Owner page tools">
      <Link href={'/studio/sites?' + query}>Edit content</Link>
      <Link
        href={'/studio/sites?' + new URLSearchParams({ site: siteId, page: path, tool: 'design' })}
      >
        Edit layout
      </Link>
    </nav>
  );
}
