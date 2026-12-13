import { dropPosition, type InsertTarget } from './section-layout';
/** Only the immediate children of the entered scope are insertion anchors. */
export function childInScope(
  raw: string,
  scope: string | undefined,
  parent: (id: string) => string | undefined,
) {
  let id: string | undefined = raw;
  const seen = new Set<string>();
  while (id && id !== 'root' && !seen.has(id)) {
    if (id === scope) return id;
    seen.add(id);
    const above = parent(id);
    if ((above === 'root' ? undefined : above) === scope) return id;
    id = above;
  }
}
export function canvasDropTarget(
  doc: Document,
  x: number,
  y: number,
  scope: string | undefined,
  parent: (id: string) => string | undefined,
  intent?: 'page',
): { element: HTMLElement; target: InsertTarget } | undefined {
  const all = [...doc.querySelectorAll<HTMLElement>('.canvas-module')];
  const raw = all
    .filter((el) => {
      const r = el.getBoundingClientRect();
      return (
        r.width > 0 && r.height > 0 && x >= r.left && x <= r.right && y >= r.top && y <= r.bottom
      );
    })
    .sort((a, b) => (a.contains(b) ? 1 : b.contains(a) ? -1 : 0))[0];
  const id = raw && childInScope(raw.dataset.canvasComponent!, scope, parent);
  if (raw && !id) return;
  const element = id
    ? all.find((el) => el.dataset.canvasComponent === id)
    : scope
      ? all.find((el) => el.dataset.canvasComponent === scope)
      : doc.querySelector<HTMLElement>('[data-puck-dropzone="root:default-zone"]');
  if (!element) return;
  const r = element.getBoundingClientRect();
  if (x < r.left || x > r.right || y < r.top || y > r.bottom) return;
  if (
    intent === 'page' &&
    id &&
    ['block-image', 'block-markdown', 'block-heading', 'block-quote'].some((c) =>
      element.classList.contains(c),
    ) &&
    dropPosition(r, x, y, true) === 'inside'
  )
    return { element, target: { id, position: 'inside', link: true } };
  return {
    element,
    target: {
      id: id || scope,
      position: !id || id === scope ? 'inside' : dropPosition(r, x, y, false),
    },
  };
}
export function markCanvasDrop(element: HTMLElement, target: InsertTarget) {
  element.dataset.objectDrop = target.position;
  element.dataset.dropLabel = target.link
    ? 'Link ' + (element.dataset.objectName || 'object') + ' to this page'
    : { inside: 'Inside', before: 'Above', after: 'Below', left: 'Left of', right: 'Right of' }[
        target.position
      ] +
      ' ' +
      (element.dataset.objectName || 'page');
}
export function clearCanvasDrop(element?: HTMLElement | null) {
  element?.removeAttribute('data-object-drop');
  element?.removeAttribute('data-drop-label');
}
