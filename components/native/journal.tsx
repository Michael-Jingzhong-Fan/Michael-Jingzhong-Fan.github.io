import { entries } from '@/lib/server';
import { JournalBrowser } from '@/components/content';
export const dynamic = 'force-dynamic';
export const metadata = { title: 'Journal' };
export default async function Page() {
  return (
    <div className="container inner-page">
      <div className="page-heading">
        <div className="eyebrow">THE JOURNAL / 01</div>
        <h1>
          Notes from an
          <br />
          <em>unfinished life.</em>
        </h1>
        <p>A place for the thoughts that follow me home.</p>
      </div>
      <JournalBrowser entries={await entries()} />
    </div>
  );
}
