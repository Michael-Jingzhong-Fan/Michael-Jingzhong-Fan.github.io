import { notFound } from 'next/navigation';
import Link from 'next/link';
import { memory } from '@/lib/server';
import { Art } from '@/components/art';
export const dynamic = 'force-dynamic';
export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  return { title: (await memory((await params).id))?.title || 'Not found' };
}
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const m = await memory((await params).id);
  if (!m) notFound();
  return (
    <article className="container article-page">
      <div className="eyebrow">
        {m.category} · KEEPSAKE {m.mark}
      </div>
      <h1>{m.title}</h1>
      <p className="article-deck">{m.subtitle}</p>
      {m.imageUrl ? (
        <img className="article-cover" alt={m.title} src={m.imageUrl} />
      ) : (
        <Art kind={m.art} />
      )}
      <div className="article-content">
        <p>{m.note}</p>
      </div>
      {m.sample && (
        <p className="sample-notice">An imagined sample keepsake. Replace it with your own.</p>
      )}
      <Link className="button outline" href="/palace">
        Find a room in the palace ↗
      </Link>
    </article>
  );
}
