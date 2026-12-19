import { CollectionSearchButton } from './shell';
import { textField } from '@/lib/text-object';
import { PageLinkPreview } from './page-link-preview';
import { internalPageTarget } from '@/lib/page-links';
import type { ReactNode } from 'react';
import { PersonalComponent } from './personal-components';
import { personalKinds } from '@/lib/site-compiler';
import { StudioPart } from './studio-elements';
import { TelemetryExplorer } from './telemetry-explorer';
import { MailingList } from './mailing-list';
import { WorkbenchWidget } from './workbench-widgets';
import Link from 'next/link';
import { EditorWorkspace } from './editor-workspace';
import { CodePad } from './code-pad';
import { GamePanel } from './game-panel';
import { WebpageEmbed } from './webpage-embed';
import Markdown from 'react-markdown';
import { Art } from './art';
import { SiteCapability } from './site-capabilities';
import type { SiteBlock, SiteDefinition } from '@/lib/site-builder';
import { siteHref } from '@/lib/site-links';
import { SectionAction } from './section-interactions';
import { SiteNavigation } from './site-navigation';
import { RecordView } from './app-records';
import { ProviderEmbed } from './provider-embed';
export function SitePrimitive({
  block: inputBlock,
  site,
  base = '',
  name = '',
  editing = false,
  navigation = [],
  outline = [],
  pages = [],
  siteId = 'main',
  renderField,
}: {
  block: SiteBlock;
  site?: SiteDefinition;
  renderField?: (field: 'title' | 'text', value: string, display: ReactNode) => ReactNode;
  outline?: { id: string; title: string }[];
  pages?: { id?: string; path: string; title: string }[];
  siteId?: string;
  base?: string;
  name?: string;
  editing?: boolean;
  navigation?: { label: string; path: string }[];
}) {
  const destination =
    (!inputBlock.settings.embedSite || inputBlock.settings.embedSite === siteId) &&
    inputBlock.settings.pageId &&
    pages.find((p) => p.id === inputBlock.settings.pageId);
  const b = destination ? { ...inputBlock, href: destination.path } : inputBlock;
  const title = renderField ? renderField('title', b.title, b.title) : b.title;
  const text = renderField ? renderField('text', b.text, b.text) : b.text;
  const renderedText = (value: string) =>
    b.settings.plainText ? (
      <span className="plain-object-text">{value}</span>
    ) : (
      <Markdown>{value}</Markdown>
    );
  const markdown = renderField
    ? renderField('text', b.text, renderedText(b.text))
    : renderedText(b.text);
  if (
    site &&
    ['links', 'button'].includes(b.kind) &&
    (b.settings.linkPreview || 'auto') === 'auto' &&
    internalPageTarget(site, b)
  )
    return <PageLinkPreview block={b} site={site} base={base} compact />;
  if (personalKinds.includes(b.kind)) return <PersonalComponent block={b} editing={editing} />;
  if (b.kind === 'interface-part') return <StudioPart block={b} editing={editing} />;
  if (b.kind === 'mailing-list')
    return (
      <MailingList
        key={siteId + ':' + b.settings.mailingListId}
        siteId={siteId}
        id={b.settings.mailingListId}
        title={b.title}
        description={b.text}
        editing={editing}
      />
    );
  if (
    ['authoring', 'site-workshop', 'content-search', 'media-library', 'personal-inbox'].includes(
      b.kind,
    )
  )
    return (
      <section className="container panel">
        <h2 aria-label={renderField ? b.title : undefined}>{title}</h2>
        {editing ? (
          <p>
            {b.text ||
              'This functional workspace opens in the saved preview. Account permissions apply.'}
          </p>
        ) : (
          <WorkbenchWidget kind={b.kind} siteId={siteId} />
        )}
      </section>
    );
  if (b.kind === 'text-editor')
    return editing ? (
      <section className="container panel">
        <h2>{b.title || 'Text editor'}</h2>
        <pre className="editor-design-preview">
          {b.settings.editorText ||
            'Type text in Configure; edit interactively in the saved preview.'}
        </pre>
      </section>
    ) : (
      <CodePad
        initial={b.settings.editorText}
        syntax={b.settings.editorSyntax}
        readOnly={b.settings.editorReadOnly}
        wrap={b.settings.editorWrap}
        title={b.title}
      />
    );
  if (b.kind === 'editor-workspace')
    return editing ? (
      <section className="container panel">
        <h2>{b.title || 'Text workspace'}</h2>
        <p>
          Explorer · file tabs · split editors · activity panel. Connect project files in Configure.
        </p>
      </section>
    ) : (
      <EditorWorkspace
        siteId={siteId}
        resourceId={b.settings.resourceId}
        instanceId={b.id}
        title={b.title}
        wrap={b.settings.editorWrap}
      />
    );
  if (b.kind === 'page-embed')
    return site ? (
      <PageLinkPreview block={b} site={site} base={base} />
    ) : (
      <p>Choose a page to show its presentation.</p>
    );
  if (b.kind === 'webpage')
    return (
      <WebpageEmbed
        url={b.href}
        title={b.title}
        editing={editing}
        height={b.settings.frameHeight}
      />
    );
  if (b.kind === 'telemetry')
    return (
      <TelemetryExplorer
        siteId={siteId}
        resourceId={b.settings.resourceId}
        title={b.title}
        view={b.settings.telemetryView}
        layout={b.settings.telemetryLayout}
        demo={b.settings.telemetryDemo !== false}
        editing={editing}
      />
    );
  if (b.kind === 'game')
    return editing ? (
      <section className="container panel">
        <h2>{b.title || 'Game world'}</h2>
        <p>
          {b.settings.gamePart || 'all'} · connect a world in Configure. Play in the saved preview.
        </p>
      </section>
    ) : (
      <>
        {b.imageUrl && (
          <figure className="container builder-image">
            <img src={b.imageUrl} alt={b.title} loading="lazy" />
          </figure>
        )}
        <GamePanel
          key={siteId + ':' + b.settings.resourceId}
          siteId={siteId}
          resourceId={b.settings.resourceId}
          part={b.settings.gamePart}
          title={b.title}
        />
      </>
    );
  if (b.kind === 'embed') return <ProviderEmbed url={b.href} title={b.title} editing={editing} />;
  if (b.kind === 'records')
    return editing ? (
      <section className="container panel">
        <h2>{b.title || 'Live application'}</h2>
        <p>
          {b.settings.recordView || 'cards'} view · connect data in Configure. Runs in the saved
          preview.
        </p>
      </section>
    ) : (
      <RecordView
        key={siteId + ':' + b.settings.resourceId + ':' + (b.settings.recordId || '')}
        design={b.settings.recordDesign}
        layout={b.layout}
        base={base}
        siteId={siteId}
        resourceId={b.settings.resourceId}
        recordId={b.settings.recordId}
        view={b.settings.recordView}
        title={b.title}
      />
    );
  if (b.kind === 'divider') return <hr className="container section-divider" />;
  if (b.settings.textStyle && ['markdown', 'heading', 'quote', 'callout'].includes(b.kind)) {
    const field = textField(b),
      raw = b[field];
    const value = renderField
      ? renderField(field, raw, b.settings.textStyle === 'heading' ? raw : renderedText(raw))
      : b.settings.textStyle === 'heading'
        ? raw
        : renderedText(raw);
    const Heading =
      b.settings.headingLevel === 1 ? 'h1' : b.settings.headingLevel === 3 ? 'h3' : 'h2';
    return (
      <div className={'container text-object text-style-' + b.settings.textStyle}>
        {b.settings.textStyle === 'heading' ? (
          <Heading aria-label={renderField ? raw : undefined}>{value}</Heading>
        ) : b.settings.textStyle === 'quote' ? (
          <blockquote>{value}</blockquote>
        ) : b.settings.textStyle === 'highlight' ? (
          <div className="text-highlight">{value}</div>
        ) : (
          <div>{value}</div>
        )}
      </div>
    );
  }
  if (b.kind === 'heading') {
    const Heading =
      b.settings.headingLevel === 1 ? 'h1' : b.settings.headingLevel === 3 ? 'h3' : 'h2';
    return (
      <header className="container section-heading">
        <Heading aria-label={renderField ? b.title : undefined}>{title}</Heading>
      </header>
    );
  }
  if (b.kind === 'quote')
    return (
      <figure className="container section-quote">
        <blockquote>{markdown}</blockquote>
        {b.title && <figcaption>— {title}</figcaption>}
      </figure>
    );
  if (b.kind === 'callout')
    return (
      <aside className="container section-callout">
        <span aria-hidden="true">✦</span>
        <div>
          {(b.title || renderField) && (
            <h2 aria-label={renderField ? b.title : undefined}>{title}</h2>
          )}
          {markdown}
        </div>
      </aside>
    );
  if (b.kind === 'toc')
    return (
      <nav className="container section-toc" aria-label={b.title || 'On this page'}>
        <h2>{b.title || 'On this page'}</h2>
        <ol>
          {outline.map((h) => (
            <li key={h.id}>
              <a href={'#' + h.id}>{h.title}</a>
            </li>
          ))}
        </ol>
        {!outline.length && <p>Add headings to create a contents list.</p>}
      </nav>
    );
  if (b.kind === 'pages')
    return (
      <nav className="container page-directory" aria-label={b.title || 'Pages'}>
        <h2>{b.title || 'Explore this space'}</h2>
        <ul>
          {pages
            .filter(
              (p) =>
                p.path !== '/' &&
                (!b.settings.parentPath ||
                  b.settings.parentPath === '/' ||
                  p.path.startsWith(b.settings.parentPath + '/')),
            )
            .map((p) => (
              <li key={p.path}>
                <Link href={siteHref(base, p.path)}>
                  {p.title}
                  <small>{p.path}</small>
                </Link>
              </li>
            ))}
        </ul>
      </nav>
    );
  if (b.kind === 'button' && b.settings.action === 'search')
    return editing ? (
      <button type="button" disabled>
        {b.title || 'Search'}
      </button>
    ) : (
      <CollectionSearchButton label={b.title || 'Search'} />
    );
  if (b.kind === 'button')
    return b.settings.action && b.settings.action !== 'navigate' ? (
      <SectionAction block={b} editing={editing} />
    ) : (
      <div className="container section-action">
        <Link className="button gold" href={siteHref(base, b.href || '/')}>
          {b.imageUrl && b.settings.linkPreview !== 'none' && (
            <img className="link-custom-image" src={b.imageUrl} alt="" loading="lazy" />
          )}
          {b.title || 'Continue'} ↗
        </Link>
      </div>
    );
  if (b.kind === 'navigation')
    return <SiteNavigation block={b} base={base} navigation={navigation} editing={editing} />;
  if (['video', 'audio', 'spreadsheet', 'call', 'product'].includes(b.kind))
    return <SiteCapability block={b} editing={editing} />;
  if (b.kind === 'hero')
    return (
      <section className="container builder-hero">
        <div className={b.layout === 'grid' ? 'hero' : 'builder-intro'}>
          <div>
            <div className="eyebrow">{name}</div>
            <h1 aria-label={renderField ? b.title : undefined}>{title}</h1>
            <p>{text}</p>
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
  if (b.kind === 'markdown')
    return (
      <section className="container builder-prose article-content">
        {(b.title || (renderField && !b.text)) && (
          <h2 aria-label={renderField ? b.title : undefined}>{title}</h2>
        )}
        {markdown}
      </section>
    );
  if (b.kind === 'image')
    return (
      <figure className="container builder-image">
        {!b.imageUrl && editing && (
          <div className="canvas-media-placeholder" data-canvas-guidance>
            <strong>Photograph</strong>
            <p>Drop an image here.</p>
          </div>
        )}
        {b.imageUrl && <img src={b.imageUrl} alt={b.title} loading="lazy" />}
        {b.text && <figcaption>{text}</figcaption>}
      </figure>
    );
  return (
    <section className="container panel">
      {b.kind === 'links' && b.imageUrl && b.settings.linkPreview !== 'none' && (
        <img className="link-custom-image" src={b.imageUrl} alt="" loading="lazy" />
      )}
      <h2 aria-label={renderField ? b.title : undefined}>{title}</h2>
      <p>{text}</p>
      {b.href && (
        <Link className="button outline" href={siteHref(base, b.href)}>
          Open ↗
        </Link>
      )}
    </section>
  );
}
