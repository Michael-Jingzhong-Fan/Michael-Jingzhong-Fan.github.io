import { ContentExplorer } from '@/components/content-explorer';
export const metadata = { title: 'Explore the collection' };
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; site?: string; record?: string }>;
}) {
  const params = await searchParams;
  return (
    <main className="container inner-page">
      <h1>Find a connection.</h1>
      <ContentExplorer
        initialQuery={params.q?.slice(0, 200)}
        site={params.site}
        record={params.record}
      />
    </main>
  );
}
