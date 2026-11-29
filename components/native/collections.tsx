import { memories } from '@/lib/server';
import { CollectionBrowser } from '@/components/content';
export const dynamic = 'force-dynamic';
export const metadata = { title: 'Collections' };
export default async function Page() {
  return (
    <div className="container inner-page">
      <div className="page-heading">
        <div className="eyebrow">THE COLLECTION / 02</div>
        <h1>
          Little things.
          <br />
          <em>Long shadows.</em>
        </h1>
        <p>A cabinet of things worth keeping.</p>
      </div>
      <CollectionBrowser memories={await memories()} />
    </div>
  );
}
