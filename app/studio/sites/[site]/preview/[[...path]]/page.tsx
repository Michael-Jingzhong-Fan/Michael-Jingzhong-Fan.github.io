import { componentizeSiteHeaders } from '@/lib/component-header';
import { PreviewNavigation } from '@/components/preview-navigation';
import { cookies } from 'next/headers';
import { redirect, notFound } from 'next/navigation';
import { backend } from '@/lib/server';
import { publishedSite, siteBase, siteChrome } from '@/lib/site-builder';
import { address } from '@/lib/contracts';
import { SiteFrame } from '@/components/site-frame';
import { RenderSite, RenderPagePresentation } from '@/components/site-renderer';
export const dynamic = 'force-dynamic';
export const metadata = { robots: { index: false, follow: false }, title: 'Private site preview' };
export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ site: string; path?: string[] }>;
  searchParams: Promise<{ presentation?: string; version?: string; saved?: string }>;
}) {
  const { site, path = [] } = await params;
  if (!address.safeParse(site).success) notFound();
  const query = await searchParams;
  const historical = !!query.version;
  if (historical && !/^[1-9][0-9]{0,14}$/.test(query.version!)) notFound();
  const jar = await cookies();
  const auth = jar.get('__Host-in-between') || jar.get('in-between');
  const r = await fetch(
    backend() +
      '/api/admin/sites/' +
      site +
      (historical ? '/versions/' + query.version : '/preview'),
    {
      headers: { cookie: auth ? auth.name + '=' + auth.value : '' },
      cache: 'no-store',
      signal: AbortSignal.timeout(10000),
    },
  );
  if (r.status === 401) redirect('/studio');
  if (r.status === 404) notFound();
  if (!r.ok) throw new Error('Preview unavailable');
  const payload = await r.json();
  if (historical && query.saved && String(payload.savedRevision) !== query.saved)
    return <p role="alert">This version changed. Refresh history and preview it again.</p>;
  const record = publishedSite.parse(payload);
  record.site = componentizeSiteHeaders(record.site);
  const base = siteBase(site, true);
  if (query.presentation === '1' && !historical)
    return (
      <RenderPagePresentation site={record.site} path={'/' + path.join('/')} base={base} preview />
    );
  const content = (
    <SiteFrame site={siteChrome(record.site)} base={base}>
      <RenderSite site={record.site} path={'/' + path.join('/')} base={base} preview />
    </SiteFrame>
  );
  if (historical)
    return (
      <div inert className="historical-document-preview">
        {content}
      </div>
    );
  return (
    <>
      <PreviewNavigation
        base={base}
        name={record.site.name}
        revision={record.revision}
        pages={record.site.pages}
      />
      {content}
    </>
  );
}
