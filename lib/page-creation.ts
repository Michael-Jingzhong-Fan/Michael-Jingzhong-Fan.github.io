import { newBlock, reservedPath, sitePath, type SiteDefinition } from './site-builder';
import { duplicatePage } from './page-formats';
import limits from './builder-limits.json';
/** Some application routes own all descendants and cannot contain ordinary child pages. */
export function canNestDocumentPage(site: SiteDefinition, path: string) {
  const folder = path === '/' ? '' : path;
  return (
    !reservedPath(folder + '/page') &&
    !site.collections.some((c) => folder === c.path || folder.startsWith(c.path + '/'))
  );
}
/** Page identity, readable addresses, linked copies and navigation share one creation operation. */
export function addDocumentPage(
  site: SiteDefinition,
  {
    name,
    parentId = '',
    copyId = '',
    inMenu = false,
  }: { name: string; parentId?: string; copyId?: string; inMenu?: boolean },
) {
  const title = name.trim();
  if (!title || Array.from(title).length > 180)
    throw Error('Give the page a name of 1–180 characters.');
  if (site.pages.length >= limits.pages) throw Error('This document has reached its page limit.');
  const parent = site.pages.find((p) => p.id === parentId),
    original = site.pages.find((p) => p.id === copyId);
  if (parentId && !parent) throw Error('Choose a page that still exists as the parent.');
  if (parent && !canNestDocumentPage(site, parent.path))
    throw Error('This section owns its child addresses. Choose a different parent or top level.');
  if (copyId && !original)
    throw Error('The starting page no longer exists. Choose another starting point.');
  if (inMenu && site.navigation.length >= 16)
    throw Error('The main menu is full. Add a link from a contents page instead.');
  const folder = parent?.path === '/' ? '' : parent?.path || '';
  const stem =
    title
      .normalize('NFKD')
      .toLowerCase()
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .slice(0, 60)
      .replace(/^-|-$/g, '') || 'page';
  let path = folder + '/' + stem,
    suffix = 2;
  while (
    reservedPath(path) ||
    site.pages.some((p) => p.path === path || p.path.startsWith(path + '/')) ||
    site.collections.some(
      (c) => c.path === path || c.path.startsWith(path + '/') || path.startsWith(c.path + '/'),
    )
  )
    path = folder + '/' + stem + '-' + suffix++;
  if (!sitePath.safeParse(path).success)
    throw Error('This page address would be too long. Choose a higher-level parent.');
  const page = original
    ? duplicatePage(site, original)
    : {
        id: 'page-' + crypto.randomUUID(),
        title,
        path,
        description: '',
        templateId: '',
        frame: { navigationStyle: 'inherit' as const, composition: 'inherit' as const },
        blocks: [
          { ...newBlock('hero'), title },
          { ...newBlock('markdown'), title: '', text: '' },
        ],
      };
  page.title = title;
  page.path = path;
  return {
    page,
    site: {
      ...site,
      pages: [...site.pages, page],
      navigation: inMenu
        ? [...site.navigation, { label: Array.from(title).slice(0, 80).join(''), path }]
        : site.navigation,
    },
  };
}
