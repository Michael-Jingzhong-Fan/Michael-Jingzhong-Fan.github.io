import { notFound } from 'next/navigation';
import { siteDefinition } from '@/lib/server';
import { siteBase, siteChrome } from '@/lib/site-builder';
import { OwnerPageControls } from '@/components/owner-page-controls';
import { SiteFrame } from '@/components/site-frame';
import { RenderSite, RenderPagePresentation } from '@/components/site-renderer';
export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ site: string; path?: string[] }>;
  searchParams: Promise<{ presentation?: string }>;
}) {
  const { site, path = [] } = await params;
  const presentation = (await searchParams).presentation === '1';
  if (site === 'main' && !presentation) notFound();
  const record = await siteDefinition(site);
  if (!record) notFound();
  const base = siteBase(site);
  if (presentation)
    return <RenderPagePresentation site={record.site} path={'/' + path.join('/')} base={base} />;
  return (
    <SiteFrame site={siteChrome(record.site)} base={base}>
      {record.site.pages.some((p) => p.path === '/' + path.join('/')) && (
        <OwnerPageControls siteId={site} path={'/' + path.join('/')} />
      )}
      <RenderSite site={record.site} path={'/' + path.join('/')} base={base} />
    </SiteFrame>
  );
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ site?: string; path?: string[] }>;
}) {
  const { site = 'main', path = [] } = await params;
  const { sitePageMetadata } = await import('@/lib/server');
  return {
    ...(await sitePageMetadata(site, '/' + path.join('/'))),
    robots: { index: false, follow: false },
  };
}
