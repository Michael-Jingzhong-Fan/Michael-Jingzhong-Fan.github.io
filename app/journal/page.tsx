import { MainPage } from '@/components/site-renderer';
export const dynamic = 'force-dynamic';
export default function Page() {
  return <MainPage path="/journal" />;
}

export async function generateMetadata() {
  const { sitePageMetadata } = await import('@/lib/server');
  return sitePageMetadata('main', '/journal');
}
