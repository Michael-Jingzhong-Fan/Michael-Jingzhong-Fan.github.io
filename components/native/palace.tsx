import Link from 'next/link';
import { memories } from '@/lib/server';
import { Palace } from '@/components/palace';
export const dynamic = 'force-dynamic';
export const metadata = { title: 'The dream palace' };
export default async function Page() {
  const all = await memories();
  return (
    <div className="container inner-page">
      <div className="page-heading">
        <div className="eyebrow">AN EXPERIMENT IN POSSIBILITY / 04</div>
        <h1>
          The dream <em>palace.</em>
        </h1>
        <p>Some ideas need more than a page. This one needed a place.</p>
      </div>
      <Palace memories={all} />
      <div className="scene-items">
        {all.map((m) => (
          <Link className="text-button" key={m.id} href={`/memories/${m.id}`}>
            {m.title} ↗
          </Link>
        ))}
      </div>
    </div>
  );
}
