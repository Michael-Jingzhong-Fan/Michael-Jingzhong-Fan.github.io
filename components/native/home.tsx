import Link from 'next/link';
import { entries } from '@/lib/server';
import { EntryCard } from '@/components/content';
export const dynamic = 'force-dynamic';
export default async function Home() {
  const all = await entries();
  const fresh = [...all].sort((a, b) => Number(b.featured) - Number(a.featured));
  return (
    <>
      <div className="container">
        <div className="section-heading">
          <div className="eyebrow">01 / THE JOURNAL</div>
          <h2>
            Fresh from <em>the margins.</em>
          </h2>
          <Link href="/journal">All entries ↗</Link>
        </div>
        <div className="entries-grid">
          {fresh.slice(0, 3).map((e) => (
            <EntryCard entry={e} key={e.slug} />
          ))}
        </div>
        {!all.length && <p>The first page is still being written.</p>}
        <section className="doors">
          <div className="section-heading">
            <div className="eyebrow">DIFFERENT WAYS IN</div>
            <h2>
              Follow your <em>curiosity.</em>
            </h2>
          </div>
          <div className="doors-grid">
            {[
              ['The keepsake cabinet', 'Little objects, places, and words.', '/collections'],
              [
                'The observatory',
                'A place to find your bearings, and make a little progress.',
                '/observatory',
              ],
              ['The dream palace', 'A navigable little world, built from memories.', '/palace'],
            ].map(([title, body, url]) => (
              <Link href={url} key={url}>
                <h3>{title}</h3>
                <p>{body}</p>
                <span>Step inside ↗</span>
              </Link>
            ))}
          </div>
        </section>
        <section className="about-note">
          <span className="eyebrow">A NOTE ON THIS SPACE</span>
          <h2>
            Not a highlight reel. Not a finished story.
            <br />
            Just a place to <em>pay a little more attention.</em>
          </h2>
          <Link href="/about">Meet the person behind the pages ↗</Link>
        </section>
      </div>
    </>
  );
}
