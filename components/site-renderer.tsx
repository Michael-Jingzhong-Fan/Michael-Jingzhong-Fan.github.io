import Link from 'next/link';
import { SitePrimitive } from './site-primitives';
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
import { pageRegions, contentsOutline } from '@/lib/page-design';
import { SectionTabs } from './section-interactions';
import { blockClass } from '@/lib/site-presentation';
import { PageSurface } from './page-surface';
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
  composition = 'stack',
  navigation = site.navigation,
  outline = contentsOutline(blocks),
}: {
  site: SiteDefinition;
  blocks: SiteBlock[];
  base: string;
  preview?: boolean;
  composition?: string;
  navigation?: { label: string; path: string }[];
  outline?: { id: string; title: string }[];
}) {
  return (
    <div className={`site-composition composition-${composition}`}>
      {await Promise.all(
        blocks.map(async (b, index) => {
          const content =
            b.kind === 'toggle' ? (
              <details className="container structured-toggle" open={b.settings.initiallyOpen}>
                <summary>{b.title || 'More details'}</summary>
                <Blocks
                  site={site}
                  blocks={b.children}
                  base={base}
                  preview={preview}
                  navigation={navigation}
                  outline={outline}
                />
              </details>
            ) : b.kind === 'tabs' ? (
              <SectionTabs title={b.title} labels={b.children.map((c) => c.title)}>
                {await Promise.all(
                  b.children.map((c) =>
                    Blocks({ site, blocks: [c], base, preview, navigation, outline }),
                  ),
                )}
              </SectionTabs>
            ) : b.kind === 'layout' ? (
              <section
                className={`container module-layout module-columns-${b.settings.columns || 2} gap-${b.settings.gap || 'medium'} ratio-${b.settings.ratio || 'even'} module-width-${b.settings.width || 'wide'}`}
              >
                <Blocks
                  site={site}
                  blocks={b.children}
                  base={base}
                  preview={preview}
                  composition="nested"
                  navigation={navigation}
                  outline={outline}
                />
              </section>
            ) : b.kind === 'feature' ? (
              (() => {
                const Feature = features[b.feature];
                return <Feature />;
              })()
            ) : b.kind !== 'collection' ? (
              <SitePrimitive
                siteId={site.id}
                block={b}
                name={site.name}
                base={base}
                navigation={navigation}
                outline={outline}
                pages={site.pages}
              />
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
            <div
              key={`${index}-${b.id}`}
              id={b.id}
              data-section-id={b.id}
              tabIndex={-1}
              className={blockClass(b)}
            >
              {content}
            </div>
          );
        }),
      )}
    </div>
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
    return (
      <>
        <PageBreadcrumbs site={site} path={path} base={base} />
        <FramedBlocks
          site={site}
          blocks={resolveBlocks(site, page)}
          composition={
            page.frame.composition !== 'inherit'
              ? page.frame.composition
              : site.templates.find((t) => t.id === page.templateId)?.composition
          }
          navigation={
            site.templates.find((t) => t.id === page.templateId)?.navigation.length
              ? site.templates.find((t) => t.id === page.templateId)!.navigation
              : site.navigation
          }
          base={base}
          preview={preview}
        />
      </>
    );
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
  const blocks = site.templates.find((t) => t.id === collection.templateId)?.blocks.length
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
          settings: {},
          children: [],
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
          settings: {},
          children: [],
        },
      ];
  return (
    <>
      <div className="container">
        <Link href={siteHref(base, collection.path)}>← {collection.name}</Link>
        {item.status === 'draft' && <p className="notice">Private draft item</p>}
      </div>
      <FramedBlocks
        site={site}
        blocks={blocks}
        base={base}
        preview={preview}
        composition={site.templates.find((t) => t.id === collection.templateId)?.composition}
        navigation={
          site.templates.find((t) => t.id === collection.templateId)?.navigation.length
            ? site.templates.find((t) => t.id === collection.templateId)!.navigation
            : site.navigation
        }
      />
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
                      {f.type === 'video' ? (
                        <video controls preload="metadata" src={String(value)} playsInline />
                      ) : f.type === 'image' ? (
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
async function FramedBlocks(props: Parameters<typeof Blocks>[0]) {
  const regions = pageRegions(props.blocks);
  const dock = (edge: 'top' | 'left' | 'right' | 'bottom') =>
    regions[edge].length ? (
      <Blocks {...props} blocks={regions[edge]} composition="stack" />
    ) : undefined;
  return (
    <PageSurface
      top={dock('top')}
      left={dock('left')}
      right={dock('right')}
      bottom={dock('bottom')}
    >
      <Blocks {...props} blocks={regions.content} />
    </PageSurface>
  );
}

function PageBreadcrumbs({
  site,
  path,
  base,
}: {
  site: SiteDefinition;
  path: string;
  base: string;
}) {
  if (path === '/' || path.split('/').length < 3) return null;
  const ancestors = site.pages
    .filter((p) => p.path === '/' || path.startsWith(p.path + '/'))
    .sort((a, b) => a.path.length - b.path.length);
  return (
    <nav className="container page-breadcrumbs" aria-label="Breadcrumb">
      <ol>
        {ancestors.map((p) => (
          <li key={p.id}>
            <Link href={siteHref(base, p.path)}>{p.title}</Link>
          </li>
        ))}
        <li aria-current="page">{site.pages.find((p) => p.path === path)?.title}</li>
      </ol>
    </nav>
  );
}
