import Link from 'next/link';
import { entries } from '@/lib/server';
import { Art } from '@/components/art';
import { EntryCard } from '@/components/content';
export const dynamic = 'force-dynamic';
export default async function Home() {
  const all = await entries();
  const fresh = [...all].sort((a, b) => Number(b.featured) - Number(a.featured));
  return (
    <>
      <div className="container">
        <div className="topline">
          <span>A SMALL CORNER OF THE INTERNET</span>
          <span>THOUGHTS, THINGS & THE SPACES BETWEEN.</span>
        </div>
        <section className="hero">
          <div>
            <div className="eyebrow">— THE DIGITAL GARDEN OF MICHAEL FAN</div>
            <h1>
              A place for
              <br />
              everything
              <br />
              <em>in between.</em>
            </h1>
            <p>
              Thoughts that wander. Things worth keeping.
              <br />A little collection of what it means to be here.
            </p>
            <div className="actions">
              <Link className="button gold" href="/journal">
                Wander through ↗
              </Link>
              <Link href="/about">A little about me →</Link>
            </div>
            <p className="eyebrow hero-note">
              ✦ PART NOTEBOOK. PART KEEPSAKE BOX.
              <br />
              ALWAYS A WORK IN PROGRESS.
            </p>
          </div>
          <Link href="/palace" className="hero-art">
            <Art kind="architecture" />
            <div>
              <span>001 / THE DREAM PALACE</span>
              <span>A space to get a little lost. ↗</span>
            </div>
          </Link>
        </section>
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
