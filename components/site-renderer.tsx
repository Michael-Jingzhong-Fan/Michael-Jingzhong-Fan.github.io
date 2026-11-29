import Link from 'next/link';
import { Art } from './art';
import Markdown from 'react-markdown';
import { notFound } from 'next/navigation';
import { siteDefinition } from '@/lib/server';
import { resolveBlocks, siteHref, type SiteDefinition, type SiteBlock } from '@/lib/site-builder';
import Home from './native/home';
import Journal from './native/journal';
import Collections from './native/collections';
import Observatory from './native/observatory';
import Palace from './native/palace';
import About from './native/about';
import { SiteCollectionBrowser } from './site-collection';
const features = {
  home: Home,
  journal: Journal,
  collections: Collections,
  observatory: Observatory,
  palace: Palace,
  about: About,
};
export async function Blocks({
  site,
  blocks,
  base,
  preview = false,
}: {
  site: SiteDefinition;
  blocks: SiteBlock[];
  base: string;
  preview?: boolean;
}) {
  return (
    <>
      {blocks.map((b, index) => {
        const content =
          b.kind === 'feature' ? (
            (() => {
              const Feature = features[b.feature];
              return <Feature />;
            })()
          ) : b.kind === 'hero' ? (
            <section className="container builder-hero">
              <div className={b.layout === 'grid' ? 'hero' : 'builder-intro'}>
                <div>
                  <div className="eyebrow">{site.name}</div>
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
          ) : b.kind === 'markdown' ? (
            <section className="container builder-prose article-content">
              {b.title && <h2>{b.title}</h2>}
              <Markdown>{b.text}</Markdown>
            </section>
          ) : b.kind === 'image' ? (
            <figure className="container builder-image">
              {b.imageUrl && <img src={b.imageUrl} alt={b.title} loading="lazy" />}
              {b.text && <figcaption>{b.text}</figcaption>}
            </figure>
          ) : b.kind === 'links' ? (
            <section className="container panel">
              <h2>{b.title}</h2>
              <p>{b.text}</p>
              {b.href && (
                <Link className="button outline" href={siteHref(base, b.href)}>
                  Open ↗
                </Link>
              )}
            </section>
          ) : (
            <section className="container inner-page">
              {b.title && <h2>{b.title}</h2>}
              {site.collections
                .filter((c) => c.id === b.collectionId)
                .map((c) => (
                  <SiteCollectionBrowser
                    key={c.id}
                    collection={c}
                    base={base}
                    preview={preview}
                    layout={b.layout}
                  />
                ))}
            </section>
          );
        return (
          <div key={`${index}-${b.id}`} className="site-block">
            {content}
          </div>
        );
      })}
    </>
  );
}
export async function RenderSite({
  site,
  path,
  base = '',
  preview = false,
}: {
  site: SiteDefinition;
  path: string;
  base?: string;
  preview?: boolean;
}) {
  const page = site.pages.find((p) => p.path === path);
  if (page)
    return <Blocks site={site} blocks={resolveBlocks(site, page)} base={base} preview={preview} />;
  const collection = site.collections.find((c) => path === c.path || path.startsWith(c.path + '/'));
  if (!collection) notFound();
  if (path === collection.path)
    return (
      <div className="container inner-page">
        <div className="page-heading">
          <div className="eyebrow">{site.name}</div>
          <h1>{collection.name}</h1>
          <p>{collection.description}</p>
        </div>
        <SiteCollectionBrowser collection={collection} base={base} preview={preview} />
      </div>
    );
  const item = collection.items.find(
    (i) => path === collection.path + '/' + i.id && (preview || i.status === 'published'),
  );
  if (!item) notFound();
  const blocks = collection.templateId
    ? resolveBlocks(
        site,
        { templateId: collection.templateId },
        { ...item.values, id: item.id, title: item.title, summary: item.summary, body: item.body },
      )
    : [
        {
          id: 'item-title',
          kind: 'hero' as const,
          title: item.title,
          text: item.summary,
          href: '',
          imageUrl: null,
          collectionId: '',
          feature: 'journal' as const,
          layout: 'grid' as const,
        },
        {
          id: 'item-body',
          kind: 'markdown' as const,
          title: '',
          text: item.body,
          href: '',
          imageUrl: null,
          collectionId: '',
          feature: 'journal' as const,
          layout: 'grid' as const,
        },
      ];
  return (
    <>
      <div className="container">
        <Link href={siteHref(base, collection.path)}>← {collection.name}</Link>
        {item.status === 'draft' && <p className="notice">Private draft item</p>}
      </div>
      <Blocks site={site} blocks={blocks} base={base} preview={preview} />
      {collection.fields.length > 0 && (
        <section className="container builder-prose">
          <h2>Details</h2>
          <dl>
            {collection.fields
              .filter((f) => item.values[f.id] !== undefined && item.values[f.id] !== '')
              .map((f) => {
                const value = item.values[f.id];
                return (
                  <div key={f.id}>
                    <dt>{f.label}</dt>
                    <dd>
                      {f.type === 'image' ? (
                        <img className="upload-preview" src={String(value)} alt={f.label} />
                      ) : f.type === 'url' ? (
                        <Link href={siteHref(base, String(value))}>{String(value)}</Link>
                      ) : f.type === 'markdown' ? (
                        <Markdown>{String(value)}</Markdown>
                      ) : f.type === 'boolean' ? (
                        value ? (
                          'Yes'
                        ) : (
                          'No'
                        )
                      ) : (
                        String(value)
                      )}
                    </dd>
                  </div>
                );
              })}
          </dl>
        </section>
      )}
    </>
  );
}
export async function MainPage({ path }: { path: string }) {
  const record = await siteDefinition();
  if (!record) notFound();
  return <RenderSite site={record.site} path={path} />;
}
