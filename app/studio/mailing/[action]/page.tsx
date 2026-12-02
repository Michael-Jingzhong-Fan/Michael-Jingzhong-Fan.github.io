import { MailingAction } from '@/components/mailing-list';
import { notFound } from 'next/navigation';
export const metadata = {
  title: 'Mailing list subscription',
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
};
export default async function Page({ params }: { params: Promise<{ action: string }> }) {
  const { action } = await params;
  if (action !== 'confirm' && action !== 'unsubscribe') notFound();
  return <MailingAction action={action} />;
}
