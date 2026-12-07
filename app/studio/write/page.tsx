import { AuthoringHome } from '@/components/authoring-home';
import { authoringTool } from '@/lib/writing-source';
export const metadata = {
  title: 'Your writing workspace',
  robots: { index: false, follow: false },
};
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ site?: string; source?: string; view?: string }>;
}) {
  const q = await searchParams;
  const site =
    typeof q.site === 'string' && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(q.site) ? q.site : 'main';
  return (
    <AuthoringHome
      key={site + ':' + (q.source || '')}
      initialSiteId={site}
      initialTool={authoringTool(q.view)}
      initialSourceId={typeof q.source === 'string' ? q.source : undefined}
    />
  );
}
