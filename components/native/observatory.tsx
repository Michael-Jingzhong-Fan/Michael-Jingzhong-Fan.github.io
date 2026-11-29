import Link from 'next/link';
import { entries, memories } from '@/lib/server';
import { Workshop } from '@/components/workshop';
import { Dashboard } from '@/components/dashboard';
import { NotificationSettings } from '@/components/notifications';
export const dynamic = 'force-dynamic';
export const metadata = { title: 'The observatory' };
function todayIndex(length: number) {
  return Math.floor(Date.now() / 86400000) % length;
}
export default async function Page() {
  const [e, m] = await Promise.all([entries(), memories()]);
  const rediscovery = m.length ? m[todayIndex(m.length)] : null;
  return (
    <div className="container inner-page">
      <div className="page-heading">
        <div className="eyebrow">THE OBSERVATORY / 03</div>
        <h1>
          A little <em>perspective.</em>
        </h1>
        <p>A bird’s-eye view of this growing world. Find your bearings.</p>
      </div>
      <Workshop />
      <NotificationSettings />
      {rediscovery && (
        <section className="panel">
          <div className="eyebrow">A DAILY REDISCOVERY</div>
          <h2>{rediscovery.title}</h2>
          <p>A different corner of the collection, brought back into the light each day.</p>
          <Link className="text-button" href={`/memories/${rediscovery.id}`}>
            Revisit this memory ↗
          </Link>
        </section>
      )}
      <Dashboard entries={e} memories={m.length} />
    </div>
  );
}
