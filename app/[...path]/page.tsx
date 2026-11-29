import { MainPage } from '@/components/site-renderer';
export default async function Page({ params }: { params: Promise<{ path: string[] }> }) {
  const { path } = await params;
  return <MainPage path={'/' + path.join('/')} />;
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
