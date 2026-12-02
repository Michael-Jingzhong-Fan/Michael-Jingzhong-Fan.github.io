import { newBlock, resolveBlocks, type SiteDefinition } from './site-builder';
import type { Resource, recordViews } from './records';
/** Task-based authoring uses the same source and page contracts as the visual canvas. */
export function placeAuthoringSource(
  site: SiteDefinition,
  resource: Resource,
  view: (typeof recordViews)[number],
): SiteDefinition {
  const hasSource = (blocks: SiteDefinition['pages'][number]['blocks']): boolean =>
    blocks.some((b) => b.settings.resourceId === resource.id || hasSource(b.children));
  if (site.pages.some((p) => hasSource(resolveBlocks(site, p)))) return site;
  if (site.pages.length >= 50)
    throw Error(
      'This website has 50 pages. Place this source on an existing page in Site workshop.',
    );
  const id = 'entries-' + resource.id,
    path = '/entries-' + resource.id.slice(0, 8);
  return {
    ...site,
    pages: [
      ...site.pages,
      {
        frame: { ...site.pages[0].frame },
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
