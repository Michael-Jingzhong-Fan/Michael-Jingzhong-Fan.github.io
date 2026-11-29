import { notFound } from 'next/navigation';
import Markdown from 'react-markdown';
import { entry } from '@/lib/server';
import { formatDate } from '@/lib/contracts';
import { ReadTracker, SaveButton, CopyLink } from '@/components/reading';
import { Art } from '@/components/art';
export const dynamic = 'force-dynamic';
export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const e = await entry((await params).slug);
  return { title: e?.title || 'Not found', description: e?.excerpt };
}
export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const e = await entry((await params).slug);
  if (!e) notFound();
  return (
    <article className="container article-page">
      <ReadTracker slug={e.slug} />
      <div className="eyebrow">
        {e.category} · {e.minutes} MIN READ
      </div>
      <h1>{e.title}</h1>
      <p className="article-deck">{e.excerpt}</p>
      <div className="article-toolbar">
        <time>{formatDate(e.date)}</time>
        <SaveButton slug={e.slug} />
        <CopyLink />
      </div>
      {e.sample && (
        <p className="sample-notice">
          Sample writing · replace this entry with your own in Studio.
        </p>
      )}
      {e.imageUrl ? (
        <img className="article-cover" src={e.imageUrl} alt={e.title} />
      ) : (
        <Art kind={e.art} />
      )}
      <div className="article-content">
        <Markdown>{e.body}</Markdown>
      </div>
      <div className="pills">
        {e.tags.map((t) => (
          <span key={t}>#{t}</span>
        ))}
      </div>
    </article>
  );
}
