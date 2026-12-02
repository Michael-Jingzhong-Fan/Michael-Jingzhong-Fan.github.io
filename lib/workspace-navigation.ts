/** Navigation is a view onto existing sites, pages and sources, not another stored hierarchy. */
export type WorkspaceScope = { siteId: string; pagePath?: string; sourceId?: string };
export function workspaceHref(
  tool: 'sites' | 'write',
  scope: WorkspaceScope,
  options: { source?: string; tool?: string } = {},
) {
  const q = new URLSearchParams({ site: scope.siteId });
  if (tool === 'sites' && scope.pagePath) q.set('page', scope.pagePath);
  const source = options.source || (tool === 'write' ? scope.sourceId : undefined);
  if (source) q.set('source', source);
  if (options.tool) q.set('tool', options.tool);
  return '/studio/' + tool + '?' + q;
}
export function pageOutline<T extends { path: string }>(
  pages: T[],
): { page: T; index: number; depth: number }[] {
  const nodes = pages.map((page, index) => ({ page, index }));
  const parent = (path: string) =>
    nodes
      .filter(
        (n) => n.page.path !== path && (n.page.path === '/' || path.startsWith(n.page.path + '/')),
      )
      .sort((a, b) => b.page.path.length - a.page.path.length)[0];
  function visit(p: (typeof nodes)[number], depth: number): ReturnType<typeof pageOutline<T>> {
    return [
      { ...p, depth },
      ...nodes
        .filter((n) => parent(n.page.path)?.index === p.index)
        .flatMap((n) => visit(n, depth + 1)),
    ];
  }
  return nodes.filter((n) => !parent(n.page.path)).flatMap((n) => visit(n, 0));
}
