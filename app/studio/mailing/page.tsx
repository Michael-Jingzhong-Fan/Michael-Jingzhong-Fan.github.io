import { MailingManager } from '@/components/mailing-list';
export const metadata = { title: 'Mailing lists', robots: { index: false, follow: false } };
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ site?: string; list?: string }>;
}) {
  const q = await searchParams;
  return (
    <MailingManager
      initialSiteId={typeof q.site === 'string' ? q.site : undefined}
      initialListId={typeof q.list === 'string' ? q.list : undefined}
    />
  );
}
