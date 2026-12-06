import { entry } from '@/lib/server';
import { PersonalDetail } from '@/components/personal-renderer';
export const dynamic = 'force-dynamic';
export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const e = await entry((await params).slug);
  return { title: e?.title || 'Not found', description: e?.excerpt };
}
export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  return <PersonalDetail source="journal" id={(await params).slug} />;
}
