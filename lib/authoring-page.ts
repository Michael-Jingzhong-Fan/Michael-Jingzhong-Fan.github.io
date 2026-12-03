import { newBlock, resolveBlocks, reservedPath, type SiteDefinition } from './site-builder';
import type { Resource, recordViews } from './records';
import limits from './builder-limits.json';
/** Task-based authoring uses the same source and page contracts as the visual canvas. */
export function placeAuthoringSource(
  site: SiteDefinition,
  resource: Resource,
  view: (typeof recordViews)[number],
): SiteDefinition {
  const hasSource = (blocks: SiteDefinition['pages'][number]['blocks']): boolean =>
    blocks.some((b) => b.settings.resourceId === resource.id || hasSource(b.children));
  if (site.pages.some((p) => hasSource(resolveBlocks(site, p)))) return site;
  if (site.pages.length >= limits.pages)
    throw Error(
      `This website has ${limits.pages} pages. Place this section on an existing page in the website builder.`,
    );
  const id = 'entries-' + resource.id;
  const slug =
    resource.name
      .toLowerCase()
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .slice(0, 60)
      .replace(/^-|-$/g, '') || 'entries';
  let path = '/' + slug,
    suffix = 2;
  const occupied = [...site.pages, ...site.collections].map((p) => p.path);
  while (
    reservedPath(path) ||
    occupied.some((p) => p === path || path.startsWith(p + '/') || p.startsWith(path + '/'))
  )
    path = '/' + slug + '-' + suffix++;
  return {
    ...site,
    pages: [
      ...site.pages,
      {
        frame: { navigationStyle: 'inherit', composition: 'inherit' },
        id,
        path,
        title: resource.name,
        description: resource.description,
        templateId: '',
        blocks: [
          { ...newBlock('hero'), title: resource.name, text: resource.description, layout: 'list' },
          {
            ...newBlock('records'),
            title: resource.name,
            settings: { resourceId: resource.id, recordView: view },
          },
        ],
      },
    ],
    navigation:
      site.navigation.length < 16
        ? [...site.navigation, { label: Array.from(resource.name).slice(0, 80).join(''), path }]
        : site.navigation,
  };
}
