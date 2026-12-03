import { notFound } from 'next/navigation';
import { siteDefinition } from '@/lib/server';
import { siteBase, siteChrome } from '@/lib/site-builder';
import { OwnerPageControls } from '@/components/owner-page-controls';
import { SiteFrame } from '@/components/site-frame';
import { RenderSite } from '@/components/site-renderer';
export default async function Page({
  params,
}: {
  params: Promise<{ site: string; path?: string[] }>;
}) {
  const { site, path = [] } = await params;
  if (site === 'main') notFound();
  const record = await siteDefinition(site);
  if (!record) notFound();
  const base = siteBase(site);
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
  return sitePageMetadata(site, '/' + path.join('/'));
}
