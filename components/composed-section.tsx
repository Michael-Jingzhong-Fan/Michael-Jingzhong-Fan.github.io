import type { ReactNode } from 'react';
import Link from 'next/link';
import type { SiteBlock } from '@/lib/site-builder';
import { siteHref } from '@/lib/site-links';
import { Art } from './art';
/** The same section shell wraps movable children in the editor and published pages. */
export function ComposedSection({
  block: b,
  children,
  name = '',
  base = '',
}: {
  block: SiteBlock;
  children: ReactNode;
  name?: string;
  base?: string;
}) {
  if (b.kind === 'hero')
    return (
      <section className="container builder-hero composed-hero">
        <div className={b.layout === 'grid' ? 'hero' : 'builder-intro'}>
          <div>
            <div className="eyebrow">{name}</div>
            {children}
            {b.href && (
              <Link className="button gold" href={siteHref(base, b.href)}>
                Explore ↗
              </Link>
            )}
          </div>
          {(b.layout === 'grid' || !!b.imageUrl) && (
            <div className="hero-art">
              {b.imageUrl ? <img src={b.imageUrl} alt="" /> : <Art kind="architecture" />}
            </div>
          )}
        </div>
      </section>
    );
  if (b.kind === 'quote')
    return (
      <figure className="container section-quote">
        <blockquote>{children}</blockquote>
      </figure>
    );
  if (b.kind === 'callout')
    return (
      <aside className="container section-callout">
        <span aria-hidden="true">✦</span>
        <div>{children}</div>
      </aside>
    );
  return (
    <section className="container builder-prose article-content composed-prose">{children}</section>
  );
}
