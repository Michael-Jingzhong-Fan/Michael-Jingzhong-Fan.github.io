import Link from 'next/link';
import Markdown from 'react-markdown';
import { Art } from './art';
import { SiteCapability } from './site-capabilities';
import type { SiteBlock } from '@/lib/site-builder';
import { siteHref } from '@/lib/site-links';
import { SiteNavigation } from './site-navigation';
export function SitePrimitive({
  block: b,
  base = '',
  name = '',
  editing = false,
  navigation = [],
}: {
  block: SiteBlock;
  base?: string;
  name?: string;
  editing?: boolean;
  navigation?: { label: string; path: string }[];
}) {
  if (b.kind === 'navigation')
    return <SiteNavigation block={b} base={base} navigation={navigation} editing={editing} />;
  if (['video', 'spreadsheet', 'call', 'product'].includes(b.kind))
    return <SiteCapability block={b} editing={editing} />;
  if (b.kind === 'hero')
    return (
      <section className="container builder-hero">
        <div className={b.layout === 'grid' ? 'hero' : 'builder-intro'}>
          <div>
            <div className="eyebrow">{name}</div>
            <h1>{b.title}</h1>
            <p>{b.text}</p>
            {b.href && (
              <Link className="button gold" href={siteHref(base, b.href)}>
                Explore ↗
              </Link>
            )}
          </div>
          {b.layout === 'grid' && (
            <div className="hero-art">
              {b.imageUrl ? <img src={b.imageUrl} alt="" /> : <Art kind="architecture" />}
            </div>
          )}
        </div>
      </section>
    );
  if (b.kind === 'markdown')
    return (
      <section className="container builder-prose article-content">
        {b.title && <h2>{b.title}</h2>}
        <Markdown>{b.text}</Markdown>
      </section>
    );
  if (b.kind === 'image')
    return (
      <figure className="container builder-image">
        {!b.imageUrl && editing && (
          <div className="canvas-media-placeholder">
            <strong>Photograph</strong>
            <p>Right-click → Configure to upload an image and caption.</p>
          </div>
        )}
        {b.imageUrl && <img src={b.imageUrl} alt={b.title} loading="lazy" />}
        {b.text && <figcaption>{b.text}</figcaption>}
      </figure>
    );
  return (
    <section className="container panel">
      <h2>{b.title}</h2>
      <p>{b.text}</p>
      {b.href && (
        <Link className="button outline" href={siteHref(base, b.href)}>
          Open ↗
        </Link>
      )}
    </section>
  );
}
