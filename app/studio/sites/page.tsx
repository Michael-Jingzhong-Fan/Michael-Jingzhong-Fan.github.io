import { SiteWorkshop } from '@/components/site-workshop';
import { redirect } from 'next/navigation';
export const metadata = { title: 'Document editor', robots: { index: false, follow: false } };
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{
    site?: string;
    page?: string;
    tool?: string;
    source?: string;
    editor?: string;
    template?: string;
  }>;
}) {
  const q = await searchParams;
  if (typeof q.site !== 'string' || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(q.site)) redirect('/studio');
  const site = q.site;
  return (
    <SiteWorkshop
      key={site + ':' + (q.page || '') + ':' + (q.tool || '')}
      initialEditor={q.editor}
      initialSiteId={site}
      initialPage={q.page}
      initialTool={q.tool}
      initialSourceId={q.source}
      initialTemplateId={typeof q.template === 'string' ? q.template : undefined}
    />
  );
}
