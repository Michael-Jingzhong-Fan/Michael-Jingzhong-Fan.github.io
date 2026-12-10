/** Keep route helpers dependency-free so public navigation does not load the editor schema. */
export function siteBase(id: string, preview = false) {
  return preview ? `/studio/sites/${id}/preview` : id === 'main' ? '' : `/sites/${id}`;
}
export function siteHref(base: string, path: string) {
  if (path.startsWith('/sites/')) return path;
  return path.startsWith('/') ? base + (path === '/' ? '/' : path) : path;
}
