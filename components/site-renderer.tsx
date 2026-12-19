import { PageGroupFrame } from './page-group-frame';
import { fittedColumns } from '@/lib/section-layout';
import { ObjectBox } from './object-box';
import { objectStyle } from '@/lib/object-sizing';
import { BlockLink } from './block-link';
import { ComposedSection } from './composed-section';
import { ServerPersonalComponent } from './personal-renderer';
import { personalKinds, personalFeatureBlocks } from '@/lib/site-compiler';
import { StudioFrame } from './studio-elements';
import { SiteFrame } from './site-frame';
import { siteChrome } from '@/lib/site-builder';
import { WebsitePalaceNavigator } from './website-palace-navigator';
import { OwnerPageControls } from './owner-page-controls';
import Link from 'next/link';
import { SplitPane, WindowFrame, DesktopSurface } from './workspace-panels';
import { internalPageTarget } from '@/lib/page-links';
import { pagePreview, namespaceBlocks, type embedModes } from '@/lib/page-presentation';
import { siteBase } from '@/lib/site-links';
import { SitePrimitive } from './site-primitives';
import Markdown from 'react-markdown';
import { notFound } from 'next/navigation';
import { siteDefinition } from '@/lib/server';
import { resolveBlocks, siteHref, type SiteDefinition, type SiteBlock } from '@/lib/site-builder';
import { SiteCollectionBrowser } from './site-collection';
import { pageRegions, contentsOutline } from '@/lib/page-design';
import { SectionTabs } from './section-interactions';
import { blockClass } from '@/lib/site-presentation';
import { PageSurface } from './page-surface';
type EmbedContext = { claim: () => boolean; trail: string[]; depth: number };
function embedContext(trail: string[] = []): EmbedContext {
  let remaining = 24;
  return { claim: () => remaining-- > 0, trail, depth: 0 };
}
export async function Blocks({
  site,
  blocks,
  base,
  preview = false,
  composition = 'stack',
  navigation = site.navigation,
  outline = contentsOutline(blocks),
  embeds = embedContext(),
}: {
  site: SiteDefinition;
  blocks: SiteBlock[];
  base: string;
  preview?: boolean;
  composition?: string;
  navigation?: { label: string; path: string }[];
  outline?: { id: string; title: string }[];
  embeds?: EmbedContext;
}) {
  return (
    <div className={`site-composition composition-${composition}`}>
      {await Promise.all(
        blocks.map(async (b, index) => {
          const content = b.settings.composedContent ? (
            <ComposedSection block={b} name={site.name} base={base}>
              <Blocks
                site={site}
                blocks={b.children}
                base={base}
                preview={preview}
                navigation={navigation}
                outline={outline}
                embeds={embeds}
                composition="nested"
              />
            </ComposedSection>
          ) : personalKinds.includes(b.kind) ? (
            <ServerPersonalComponent block={b} />
          ) : b.kind === 'interface-frame' ? (
            <StudioFrame block={b}>
              <Blocks
                site={site}
                blocks={b.children}
                base={base}
                preview={preview}
                navigation={navigation}
                outline={outline}
                embeds={embeds}
              />
            </StudioFrame>
          ) : ['split-pane', 'window', 'desktop'].includes(b.kind) ? (
            await (async () => {
              const children = await Promise.all(
                b.children.map((c) =>
                  Blocks({ site, blocks: [c], base, preview, navigation, outline, embeds }),
                ),
              );
              return b.kind === 'split-pane' ? (
                <SplitPane
                  title={b.title}
                  initial={b.settings.paneRatio}
                  direction={b.settings.paneDirection}
                >
                  {children}
                </SplitPane>
              ) : b.kind === 'desktop' ? (
                <DesktopSurface title={b.title}>{children}</DesktopSurface>
              ) : (
                <WindowFrame title={b.title}>{children}</WindowFrame>
              );
            })()
          ) : b.kind === 'page-embed' ? (
            <PageEmbed
              site={site}
              path={internalPageTarget(site, b)?.path || b.href || '/'}
              targetSite={b.settings.embedSite}
              mode={b.settings.embedMode}
              title={b.title}
              preview={preview}
              base={base}
              embeds={embeds}
              prefix={b.id}
              linked={b.settings.clickable === undefined}
            />
          ) : b.kind === 'pages' && b.settings.directoryMode === 'previews' ? (
            <section className="container page-directory">
              <h2>{b.title || 'Explore this space'}</h2>
              <div className="page-presentations">
                {site.pages
                  .filter(
                    (p) =>
                      p.path !== '/' &&
                      (!b.settings.parentPath ||
                        b.settings.parentPath === '/' ||
                        p.path.startsWith(b.settings.parentPath + '/')),
                  )
                  .map((p) => (
                    <PageEmbed
                      key={p.path}
                      site={site}
                      path={p.path}
                      mode={b.settings.embedMode || 'summary'}
                      preview={preview}
                      base={base}
                      embeds={embeds}
                      prefix={b.id + '-' + p.id}
                    />
                  ))}
              </div>
            </section>
          ) : b.kind === 'toggle' ? (
            <details className="container structured-toggle" open={b.settings.initiallyOpen}>
              <summary>{b.title || 'More details'}</summary>
              <Blocks
                site={site}
                blocks={b.children}
                base={base}
                preview={preview}
                navigation={navigation}
                outline={outline}
                embeds={embeds}
              />
            </details>
          ) : b.kind === 'tabs' ? (
            <SectionTabs
              title={b.title}
              keepMounted={b.settings.keepMounted}
              labels={b.children.map((c) => c.title)}
            >
              {await Promise.all(
                b.children.map((c) =>
                  Blocks({ site, blocks: [c], base, preview, navigation, outline, embeds }),
                ),
              )}
            </SectionTabs>
          ) : b.kind === 'layout' ? (
            <PageGroupFrame
              block={b}
              className={`container module-layout module-columns-${fittedColumns(b.settings.columns, b.children.length)} gap-${b.settings.gap || 'medium'} ratio-${b.settings.ratio || 'even'} module-width-${b.settings.width || 'wide'}`}
            >
              <Blocks
                site={site}
                blocks={b.children}
                base={base}
                preview={preview}
                composition="nested"
                navigation={navigation}
                outline={outline}
                embeds={embeds}
              />
            </PageGroupFrame>
          ) : b.kind === 'feature' ? (
            <Blocks
              site={site}
              blocks={personalFeatureBlocks(b)}
              base={base}
              preview={preview}
              navigation={navigation}
              outline={outline}
              embeds={embeds}
            />
          ) : b.kind !== 'collection' ? (
            <SitePrimitive
              site={site}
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
          return b.settings.clickable && (b.settings.linkHref || b.settings.linkPageId) ? (
            <BlockLink
              key={`${index}-${b.id}`}
              id={b.id}
              className={blockClass(b)}
              style={objectStyle(b)}
              href={siteHref(
                base,
                b.settings.linkPageId
                  ? site.pages.find((p) => p.id === b.settings.linkPageId)?.path ||
                      b.settings.linkHref ||
                      '/'
                  : b.settings.linkHref || '/',
              )}
              label={
                b.title ||
                (b.text
                  ? undefined
                  : site.pages.find((p) => p.id === b.settings.linkPageId)?.title ||
                    'Open linked page')
              }
            >
              <ObjectBox block={b}>{content}</ObjectBox>
            </BlockLink>
          ) : (
            <div
              key={`${index}-${b.id}`}
              id={b.id}
              data-section-id={b.id}
              tabIndex={-1}
              className={blockClass(b)}
              style={objectStyle(b)}
            >
              <ObjectBox block={b}>{content}</ObjectBox>
            </div>
          );
        }),
      )}
    </div>
  );
}
async function PageEmbed({
  site,
  path,
  targetSite,
  mode = 'auto',
  title,
  base,
  preview,
  embeds,
  prefix,
  linked = true,
}: {
  site: SiteDefinition;
  path: string;
  targetSite?: string;
  mode?: (typeof embedModes)[number];
  title?: string;
  base: string;
  preview: boolean;
  embeds: EmbedContext;
  prefix: string;
  linked?: boolean;
}) {
  const target = targetSite || site.id;
  const local = target === site.id;
  const targetBase = local ? base : siteBase(target);
  const href = siteHref(targetBase, path);
  const fallback = (message: string) => (
    <section className="panel page-embed">
      <h3>{linked ? <Link href={href}>{title || 'Open page'} ↗</Link> : title || 'Page view'}</h3>
      <p>{message}</p>
    </section>
  );
  const key = target + ':' + path;
  if (embeds.depth >= 3 || !embeds.claim() || embeds.trail.includes(key))
    return fallback('Open this page to continue exploring.');
  // Cross-site embeds always use the published document, even inside a private draft preview.
  const document = local ? site : (await siteDefinition(target))?.site;
  if (!document) return fallback('This website has no published page to embed.');
  const page = document.pages.find((p) => p.path === path);
  if (!page) return fallback('This page is unavailable.');
  const blocks = resolveBlocks(document, page);
  const template = document.templates.find((t) => t.id === page.templateId);
  const embeddedNavigation =
    page.frame.navigation ??
    (template?.navigation.length ? template.navigation : document.navigation);
  const { presentation, description, imageUrl } = pagePreview(page, blocks, mode);
  const childContext = {
    claim: embeds.claim,
    trail: [...embeds.trail, key],
    depth: embeds.depth + 1,
  };
  return (
    <section className="panel page-embed" aria-label={title || page.title}>
      <header>
        <h3>{linked ? <Link href={href}>{title || page.title} ↗</Link> : title || page.title}</h3>
        {description && (presentation.mode === 'summary' || !!page.description) && (
          <p>{description}</p>
        )}
      </header>
      {presentation.mode === 'summary' && imageUrl && <img src={imageUrl} alt="" loading="lazy" />}
      {presentation.mode === 'link' && <p>This page is available through its own link.</p>}
      {presentation.mode === 'page' && (
        <nav aria-label={page.title + ' navigation'} className="actions">
          {embeddedNavigation.map((n, i) => (
            <Link key={i} href={siteHref(targetBase, n.path)}>
              {n.label}
            </Link>
          ))}
        </nav>
      )}
      {presentation.mode === 'page' ? (
        <FramedBlocks
          site={document}
          blocks={namespaceBlocks(presentation.blocks, 'embed-' + prefix, true)}
          base={targetBase}
          preview={local && preview}
          embeds={childContext}
          navigation={embeddedNavigation}
          composition={
            page.frame.composition === 'inherit' ? template?.composition : page.frame.composition
          }
        />
      ) : (
        presentation.blocks.length > 0 && (
          <Blocks
            site={document}
            blocks={namespaceBlocks(presentation.blocks, 'embed-' + prefix)}
            base={targetBase}
            preview={local && preview}
            embeds={childContext}
            composition="nested"
          />
        )
      )}
    </section>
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
        <WebsitePalaceNavigator key={page.id} site={site} base={base} initialPageId={page.id} />
        <PageBreadcrumbs site={site} path={path} base={base} />
        <FramedBlocks
          site={site}
          blocks={resolveBlocks(site, page)}
          embeds={embedContext([site.id + ':' + path])}
          composition={
            page.frame.composition !== 'inherit'
              ? page.frame.composition
              : site.templates.find((t) => t.id === page.templateId)?.composition
          }
          navigation={
            page.frame.navigation ??
            (site.templates.find((t) => t.id === page.templateId)?.navigation.length
              ? site.templates.find((t) => t.id === page.templateId)!.navigation
              : site.navigation)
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
  return (
    <>
      {record.site.pages.some((p) => p.path === path) && (
        <OwnerPageControls siteId="main" path={path} />
      )}
      <RenderSite site={record.site} path={path} />
    </>
  );
}
export async function FramedBlocks(props: Parameters<typeof Blocks>[0]) {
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

export async function RenderPagePresentation({
  site,
  path,
  base,
  preview = false,
}: {
  site: SiteDefinition;
  path: string;
  base: string;
  preview?: boolean;
}) {
  return (
    <SiteFrame
      site={{
        ...siteChrome(site),
        rules: [],
        theme: { ...site.theme, navigationStyle: 'none', footerStyle: 'none' },
      }}
      base={base}
    >
      <PageEmbed
        site={site}
        path={path}
        base={base}
        preview={preview}
        embeds={embedContext()}
        prefix="page-presentation"
      />
    </SiteFrame>
  );
}
