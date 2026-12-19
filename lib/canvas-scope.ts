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
  intent?: 'page' | 'image' | 'video' | 'audio',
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
  const emptyRoot =
    !scope && !doc.querySelector('[data-puck-dropzone="root:default-zone"] .canvas-module');
  const element = id
    ? all.find((el) => el.dataset.canvasComponent === id)
    : scope
      ? all.find((el) => el.dataset.canvasComponent === scope)
      : doc.querySelector<HTMLElement>(emptyRoot ? '.canvas-page' : '.surface-content');
  if (!element) return;
  const r = element.getBoundingClientRect();
  if (x < r.left || x > r.right || y < r.top || y > r.bottom) return;
  // The frame stays selectable as a frame, but a content-specific drop addresses
  // its sole inferred content without requiring an extra scope change.
  if (
    intent &&
    id &&
    element.hasAttribute('data-inferred-frame') &&
    dropPosition(r, x, y, true) === 'inside'
  ) {
    if (intent === 'page' && element.hasAttribute('data-object-linked'))
      return { element, target: { id, position: 'inside', link: true } };
    const children = all.filter((child) => parent(child.dataset.canvasComponent!) === id);
    const child = children.length === 1 ? children[0] : undefined;
    const eligible =
      child &&
      (intent === 'page'
        ? ['block-image', 'block-markdown', 'block-heading', 'block-quote'].some((c) =>
            child.classList.contains(c),
          )
        : child.classList.contains('block-' + intent));
    if (child && eligible) {
      const bounds = child.getBoundingClientRect();
      if (
        x >= bounds.left &&
        x <= bounds.right &&
        y >= bounds.top &&
        y <= bounds.bottom &&
        dropPosition(bounds, x, y, true) === 'inside'
      )
        return {
          element: child,
          target: {
            id: child.dataset.canvasComponent!,
            position: 'inside',
            ...(intent === 'page' ? { link: true } : {}),
          },
        };
    }
  }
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
      wrapPosition: {
        x: Math.max(0, Math.min(100, (((x - r.left) / Math.max(1, r.width) - 0.2) / 0.6) * 100)),
        y: Math.max(0, Math.min(2400, Math.round(y - r.top - 32))),
      },
      position:
        !id || id === scope
          ? 'inside'
          : dropPosition(r, x, y, element.hasAttribute('data-object-receiver')),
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

/** A provisional object accepts content, while its surroundings retain the previous scope. */
export function insertionScopeAt(
  doc: Document,
  x: number,
  y: number,
  selected: string | undefined,
  pending?: { id: string; scope?: string },
) {
  const elementFor = (id: string) =>
    doc.querySelector<HTMLElement>(
      '.canvas-module[data-canvas-component="' + CSS.escape(id) + '"]',
    );
  const containsPoint = (element: HTMLElement) => {
    const r = element.getBoundingClientRect();
    return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
  };
  let scope = selected;
  let escaped = false;
  if (pending) {
    const candidate = elementFor(pending.id),
      r = candidate?.getBoundingClientRect();
    escaped = !candidate || !containsPoint(candidate);
    scope =
      candidate && containsPoint(candidate) && r && dropPosition(r, x, y, true) === 'inside'
        ? pending.id
        : pending.scope;
  }
  // Leaving a selected container is an intentional move outward, not an invalid drop.
  if (scope) {
    let element = elementFor(scope);
    while (element && !containsPoint(element)) {
      escaped = true;
      element = element.parentElement?.closest<HTMLElement>('.canvas-module') || null;
    }
    scope = element?.dataset.canvasComponent;
  }
  if (escaped) {
    const raw = [...doc.querySelectorAll<HTMLElement>('.canvas-module')]
      .filter(containsPoint)
      .sort((a, b) => (a.contains(b) ? 1 : b.contains(a) ? -1 : 0))[0];
    const id =
      raw &&
      childInScope(
        raw.dataset.canvasComponent!,
        scope,
        (key) =>
          elementFor(key)?.parentElement?.closest<HTMLElement>('.canvas-module')?.dataset
            .canvasComponent,
      );
    const container = id && elementFor(id);
    if (
      container &&
      container.hasAttribute('data-object-container') &&
      dropPosition(container.getBoundingClientRect(), x, y, true) === 'inside'
    )
      scope = id;
  }
  return scope;
}

/** Docking is an explicit edge gesture, never an automatic change to an inferred group. */
export function pageEdgeTarget(
  doc: Document,
  x: number,
  y: number,
): { element: HTMLElement; target: InsertTarget } | undefined {
  const page = doc.querySelector<HTMLElement>('.canvas-page');
  if (!page) return;
  const r = page.getBoundingClientRect();
  const left = Math.max(0, r.left),
    right = Math.min(doc.documentElement.clientWidth || r.right, r.right);
  const top = Math.max(0, r.top),
    bottom = Math.min(doc.documentElement.clientHeight || r.bottom, r.bottom);
  if (x < left || x > right || y < top || y > bottom) return;
  const edges = [
    ['left', x - left],
    ['right', right - x],
    ['top', y - top],
    ['bottom', bottom - y],
  ] as const;
  const [dock, distance] = [...edges].sort((a, b) => a[1] - b[1])[0];
  if (distance > Math.min(48, Math.max(24, r.width * 0.04))) return;
  const element = doc.querySelector<HTMLElement>('.frame-drop-' + dock);
  if (element) return { element, target: { position: 'inside' as const, dock } };
}
