import { SiteWorkshop } from '@/components/site-workshop';
export const metadata = { title: 'Website builder', robots: { index: false, follow: false } };
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{
    site?: string;
    page?: string;
    tool?: string;
    source?: string;
    editor?: string;
  }>;
}) {
  const q = await searchParams;
  const site =
    typeof q.site === 'string' && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(q.site) ? q.site : 'main';
  return (
    <SiteWorkshop
      key={site + ':' + (q.page || '') + ':' + (q.tool || '')}
      initialEditor={q.editor}
      initialSiteId={site}
      initialPage={q.page}
      initialTool={q.tool}
      initialSourceId={q.source}
    />
  );
}
