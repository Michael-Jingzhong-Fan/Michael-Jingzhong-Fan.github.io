import Link from 'next/link';
import { cookies } from 'next/headers';
import { redirect, notFound } from 'next/navigation';
import { backend } from '@/lib/server';
import { publishedSite, siteBase, siteChrome } from '@/lib/site-builder';
import { address } from '@/lib/contracts';
import { SiteFrame } from '@/components/site-frame';
import { RenderSite } from '@/components/site-renderer';
export const dynamic = 'force-dynamic';
export const metadata = { robots: { index: false, follow: false }, title: 'Private site preview' };
export default async function Page({
  params,
}: {
  params: Promise<{ site: string; path?: string[] }>;
}) {
  const { site, path = [] } = await params;
  if (!address.safeParse(site).success) notFound();
  const jar = await cookies();
  const auth = jar.get('__Host-in-between') || jar.get('in-between');
  const r = await fetch(backend() + '/api/admin/sites/' + site + '/preview', {
    headers: { cookie: auth ? auth.name + '=' + auth.value : '' },
    cache: 'no-store',
    signal: AbortSignal.timeout(10000),
  });
  if (r.status === 401) redirect('/studio');
  if (r.status === 404) notFound();
  if (!r.ok) throw new Error('Preview unavailable');
  const record = publishedSite.parse(await r.json());
  const base = siteBase(site, true);
  return (
    <>
      <aside className="builder-preview-banner">
        PRIVATE SITE DRAFT · Revision {record.revision} ·{' '}
        <Link href="/studio/sites">Return to editor</Link> ·{' '}
        <a href={siteBase(site) + '/'}>Published website</a>
      </aside>
      <SiteFrame site={siteChrome(record.site)} base={base}>
        <RenderSite site={record.site} path={'/' + path.join('/')} base={base} preview />
      </SiteFrame>
    </>
  );
}
