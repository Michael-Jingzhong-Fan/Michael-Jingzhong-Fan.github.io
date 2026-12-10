import type { SiteBlock, SiteDefinition } from './site-builder';
import { sitePath } from './site-paths';

/** Resolve only builder pages on this domain. External sites never trigger preview fetching. */
export function internalPageTarget(
  site: SiteDefinition,
  block: SiteBlock,
  origin = process.env.NEXT_PUBLIC_SITE_ORIGIN || 'https://michaelfan.dev',
) {
  if (block.kind === 'button' && block.settings.action && block.settings.action !== 'navigate')
    return null;
  let siteId = block.settings.embedSite || site.id;
  let path = block.href;
  if (/^https?:\/\//.test(path)) {
    try {
      const url = new URL(path);
      if (url.origin !== new URL(origin).origin || url.search || url.hash) return null;
      path = url.pathname;
    } catch {
      return null;
    }
  }
  const cross = /^\/sites\/([a-z0-9-]+)(\/.*)?$/.exec(path);
  if (cross) {
    siteId = cross[1];
    path = cross[2] || '/';
  }
  if (!sitePath.safeParse(path).success) return null;
  const page =
    siteId === site.id &&
    (block.settings.pageId
      ? site.pages.find((p) => p.id === block.settings.pageId)
      : site.pages.find((p) => p.path === path));
  if (siteId === site.id && !page) return null;
  return { siteId, path: page ? page.path : path, page: page || undefined };
}
