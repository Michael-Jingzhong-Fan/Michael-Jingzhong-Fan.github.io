import { newBlock, type SiteBlock, type SiteDefinition } from './site-builder';
import { newText } from './section-layout';
import { pageView } from './magic-box';
/** An inferred frame does not introduce a second link around its single linked child. */
function transparentFrame(b: SiteBlock) {
  return (
    b.kind === 'layout' &&
    b.settings.boxContent &&
    b.children.length === 1 &&
    !b.settings.clickable &&
    !b.settings.linkPageId &&
    !b.settings.linkHref &&
    !b.href
  );
}
function entryContent(b: SiteBlock): SiteBlock {
  return transparentFrame(b) ? entryContent(b.children[0]) : b;
}
/** Page references belong to ordinary objects, not to a navigation-only renderer. */
export function linkedPageId(block: SiteBlock, site?: SiteDefinition): string | undefined {
  const linked = block.settings.clickable || ['page-embed', 'links', 'button'].includes(block.kind);
  if (
    block.settings.clickable === false ||
    (site && block.settings.embedSite && block.settings.embedSite !== site.id)
  )
    return;
  if (!linked) return transparentFrame(block) ? linkedPageId(block.children[0], site) : undefined;
  if (block.settings.linkPageId || block.settings.pageId)
    return block.settings.linkPageId || block.settings.pageId;
  const path = block.settings.linkHref || block.href;
  return site
    ? site.pages.find((p) => p.path === path)?.id
    : path.startsWith('/') && !path.startsWith('/api/')
      ? 'path:' + path
      : undefined;
}
export function pageGroupInfo(block: SiteBlock, site?: SiteDefinition) {
  if (block.kind !== 'layout' || block.settings.textFlow) return;
  const explicit = block.settings.directoryMode;
  const targets = block.children.map((child) => linkedPageId(child, site));
  if (!explicit && (targets.some((id) => !id) || new Set(targets).size < 2)) return;
  const tiles = block.children
    .map(entryContent)
    .some(
      (child) =>
        child.kind === 'page-embed' ||
        (child.kind === 'links' && child.settings.linkPreview !== 'none'),
    );
  const mode = explicit || (tiles ? 'previews' : 'links');
  const paths = site
    ? block.children
        .map((c) => site.pages.find((p) => p.id === linkedPageId(c, site))?.path)
        .filter((p): p is string => !!p)
    : [];
  const common = site?.pages
    .filter(
      (p) =>
        p.path !== '/' && paths.length > 0 && paths.every((path) => path.startsWith(p.path + '/')),
    )
    .sort((a, b) => b.path.length - a.path.length)[0]?.path;
  const stored = block.settings.parentPath;
  const current =
    !site ||
    !stored ||
    stored === '/' ||
    site.pages.some((p) => p.path === stored || p.path.startsWith(stored + '/'));
  return {
    mode,
    dockable: true,
    parentPath: (current ? stored : undefined) || common || '/',
  } as const;
}
export function refreshPageGroup(block: SiteBlock, site: SiteDefinition): SiteBlock {
  if (block.settings.siteHeader)
    return {
      ...block,
      children: block.children.map((child) =>
        pageGroupInfo(child, site) ? refreshPageGroup(child, site) : child,
      ),
    };
  const info = pageGroupInfo(block, site);
  if (!info) throw Error('Choose a section whose items link to website pages.');
  const pages = site.pages.filter((p) =>
    info.parentPath === '/'
      ? info.mode === 'links' || p.path !== '/'
      : p.path.startsWith(info.parentPath + '/'),
  );
  const retired = (child: SiteBlock) => {
    const leaf = entryContent(child);
    return (
      leaf.settings.clickable === false &&
      !leaf.settings.linkPageId &&
      !leaf.settings.linkHref &&
      !leaf.href
    );
  };
  const decorations = block.children.filter(
    (child) => !linkedPageId(child, site) && !retired(child),
  );
  if (pages.length + decorations.length > 50)
    throw Error('This section supports 50 items. Choose a subsection in its page source first.');
  const makeEntry = (
    existing: SiteBlock | undefined,
    page: SiteDefinition['pages'][number],
  ): SiteBlock => {
    if (existing && transparentFrame(existing))
      return { ...structuredClone(existing), children: [makeEntry(existing.children[0], page)] };
    const compatible =
      existing &&
      (info.mode === 'previews' ? existing.kind === 'page-embed' : existing.kind !== 'page-embed');
    const item = compatible
      ? structuredClone(existing)
      : info.mode === 'previews'
        ? { ...pageView(page), ...(existing ? { id: existing.id } : {}) }
        : { ...newText(), ...(existing ? { id: existing.id } : {}) };
    if (item.kind === 'markdown' || item.kind === 'heading') {
      if (item.kind === 'heading' || (item.title && !item.text)) item.title = page.title;
      else {
        item.title = '';
        item.text = page.title;
      }
    } else if (['button', 'links', 'image'].includes(item.kind)) item.title = page.title;
    item.href = page.path;
    item.settings = { ...item.settings, clickable: true, linkPageId: page.id, linkHref: page.path };
    if (item.kind === 'page-embed') item.settings.pageId = page.id;
    return item;
  };
  const children = pages.map((page) =>
    makeEntry(
      block.children.find((child) => linkedPageId(child, site) === page.id),
      page,
    ),
  );
  let index = 0;
  const arranged = block.children.flatMap((child) =>
    retired(child)
      ? []
      : !linkedPageId(child, site)
        ? [structuredClone(child)]
        : index < children.length
          ? [children[index++]]
          : [],
  );
  arranged.push(...children.slice(index));
  return {
    ...structuredClone(block),
    settings: { ...block.settings, directoryMode: info.mode, parentPath: info.parentPath },
    children: arranged,
  };
}
/** Legacy menus are lowered once to editable groups while retaining their frame position. */
export function editablePageGroups(
  blocks: SiteBlock[],
  site: SiteDefinition,
  navigation = site.navigation,
): SiteBlock[] {
  return blocks.map((b) => {
    if (b.kind !== 'navigation')
      return { ...b, children: editablePageGroups(b.children, site, navigation) };
    const source = b.settings.navigationLinks?.length ? b.settings.navigationLinks : navigation;
    const group: SiteBlock = {
      ...b,
      kind: 'layout',
      text: '',
      settings: {
        ...b.settings,
        directoryMode: 'links',
        navigationEdge: b.settings.navigationEdge || 'flow',
        columns: 1,
      },
      children: source.map((link) => {
        const page = site.pages.find((p) => p.path === link.path);
        return {
          ...newText(),
          text: link.label,
          settings: {
            clickable: true,
            linkHref: link.path,
            ...(page ? { linkPageId: page.id } : {}),
          },
        };
      }),
    };
    return source.length ? group : refreshPageGroup(group, site);
  });
}
export function pageLinksPreset(site: SiteDefinition): SiteBlock {
  return refreshPageGroup(
    {
      ...newBlock('layout'),
      title: 'Page links',
      settings: { directoryMode: 'links', navigationEdge: 'flow', columns: 1 },
    },
    site,
  );
}
export function isPageDock(block: Pick<SiteBlock, 'kind' | 'settings'>) {
  return (
    ['navigation', 'layout'].includes(block.kind) &&
    !!block.settings.navigationEdge &&
    block.settings.navigationEdge !== 'flow'
  );
}

/** Composed site chrome can dock as a whole even when it also contains search or branding. */
export function canDockGroup(block: SiteBlock, site?: SiteDefinition) {
  return !!block.settings.siteHeader || !!pageGroupInfo(block, site)?.dockable;
}
