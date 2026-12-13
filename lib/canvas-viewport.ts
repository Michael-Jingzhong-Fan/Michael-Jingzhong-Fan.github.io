type Bounds = Pick<DOMRect, 'left' | 'top' | 'right' | 'bottom'>;
/** Keep canvas controls in a usable rectangle left uncovered by overlay docks. */
export function uncoveredCanvas(viewport: Bounds, docks: Bounds[]): Bounds {
  // DOMRect coordinates are prototype getters, not enumerable own properties.
  let visible: Bounds = {
    left: viewport.left,
    top: viewport.top,
    right: viewport.right,
    bottom: viewport.bottom,
  };
  const area = (r: Bounds) => Math.max(0, r.right - r.left) * Math.max(0, r.bottom - r.top);
  for (const dock of docks) {
    if (
      dock.left >= visible.right ||
      dock.right <= visible.left ||
      dock.top >= visible.bottom ||
      dock.bottom <= visible.top
    )
      continue;
    visible = [
      { ...visible, right: Math.max(visible.left, dock.left) },
      { ...visible, left: Math.min(visible.right, dock.right) },
      { ...visible, bottom: Math.max(visible.top, dock.top) },
      { ...visible, top: Math.min(visible.bottom, dock.bottom) },
    ].sort((a, b) => area(b) - area(a))[0];
  }
  return visible;
}
