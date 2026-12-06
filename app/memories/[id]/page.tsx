import { memory } from '@/lib/server';
import { PersonalDetail } from '@/components/personal-renderer';
export const dynamic = 'force-dynamic';
export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  return { title: (await memory((await params).id))?.title || 'Not found' };
}
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <PersonalDetail source="keepsake" id={(await params).id} />;
}
