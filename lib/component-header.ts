import { newBlock, type SiteBlock, type SiteDefinition, type PageFrame } from './site-builder';
import { newText } from './section-layout';
import { pageLinksPreset } from './page-groups';
/** Lower legacy chrome once into the ordinary page graph, with no opaque header editor. */
export function componentHeader(
  blocks: SiteBlock[],
  site: SiteDefinition,
  frame: PageFrame,
  templateId = '',
  editingTemplate = false,
  pageId = 'home',
) {
  const template = site.templates.find((t) => t.id === templateId);
  const style =
    frame.navigationStyle === 'inherit'
      ? template?.navigationStyle && template.navigationStyle !== 'inherit'
        ? template.navigationStyle
        : site.theme.navigationStyle
      : frame.navigationStyle;
  if (editingTemplate || style === 'none' || blocks.some((b) => b.settings.siteHeader))
    return { blocks, frame };
  const home = site.pages.find((p) => p.path === '/')!;
  const brand: SiteBlock = {
    ...newText(),
    text: site.name,
    settings: {
      textStyle: 'heading',
      headingLevel: 2,
      clickable: true,
      linkPageId: home.id,
      linkHref: '/',
    },
  };
  const links = pageLinksPreset(site);
  links.title = 'Website pages';
  links.settings.navigationMode = 'responsive';
  const configured =
    frame.navigation ?? (template?.navigation.length ? template.navigation : site.navigation);
  for (const child of links.children) {
    const page = site.pages.find((p) => p.id === child.settings.linkPageId);
    const label = configured.find((n) => n.path === page?.path)?.label;
    if (label) child.text = label;
  }
  for (const link of configured.filter((n) => !site.pages.some((p) => p.path === n.path)))
    if (/^(https?:|mailto:)/.test(link.path))
      links.children.push({
        ...newText(),
        text: link.label,
        href: link.path,
        settings: { clickable: true, linkHref: link.path },
      });
  const logo: SiteBlock | undefined = site.logoUrl
    ? {
        ...newBlock('image'),
        imageUrl: site.logoUrl,
        title: site.name,
        settings: {
          clickable: true,
          linkPageId: home.id,
          linkHref: '/',
          sizing: { width: 100, widthPx: 48, height: 48 },
        },
      }
    : undefined;
  const search: SiteBlock = {
    ...newBlock('button'),
    title: 'Search',
    settings: { action: 'search' as SiteBlock['settings']['action'] },
  };
  const header: SiteBlock = {
    ...newBlock('layout'),
    title: 'Website header',
    settings: {
      siteHeader: true,
      navigationEdge:
        style === 'sidebar'
          ? 'left'
          : style === 'sidebar-right'
            ? 'right'
            : style === 'bottom'
              ? 'bottom'
              : 'top',
      columns: 1,
      gap: 'small',
    },
    children: [...(logo ? [logo] : []), brand, links, search],
  };
  // Legacy rendering and first editor entry must lower to identical, stable object identities.
  function identify(block: SiteBlock, path: string): SiteBlock {
    let hash = 14695981039346656037n;
    for (const c of site.id + '|' + pageId + '|' + path)
      hash = BigInt.asUintN(64, (hash ^ BigInt(c.codePointAt(0)!)) * 1099511628211n);
    return {
      ...block,
      id: 'header-' + hash.toString(16),
      children: block.children.map((child, index) =>
        identify(child, path + '/' + (child.settings.linkPageId || String(index))),
      ),
    };
  }
  const stable = identify(header, 'root');
  return { blocks: [stable, ...blocks], frame: { ...frame, navigationStyle: 'none' as const } };
}

/** Rendering also lowers old records, so viewing an unedited document uses the same components. */
export function componentizeSiteHeaders(input: SiteDefinition): SiteDefinition {
  const site = structuredClone(input);
  site.pages = site.pages.map((page) => {
    const next = componentHeader(page.blocks, site, page.frame, page.templateId, false, page.id);
    return { ...page, blocks: next.blocks, frame: next.frame };
  });
  return site;
}
