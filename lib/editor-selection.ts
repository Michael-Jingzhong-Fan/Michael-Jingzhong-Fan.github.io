/** Drill into a group one level at a time; selecting a sibling stays inside the entered group. */
export function nextCanvasSelection(
  target: string,
  selected: string | undefined,
  parent: (id: string) => string | undefined,
  background: (id: string) => boolean = () => false,
) {
  function path(id: string | undefined) {
    const result: string[] = [],
      seen = new Set<string>();
    while (id && id !== 'root' && !seen.has(id)) {
      seen.add(id);
      result.unshift(id);
      id = parent(id);
    }
    return result.filter((id) => !background(id));
  }
  const destination = path(target),
    current = path(selected);
  let common = 0;
  while (common < destination.length && current[common] === destination[common]) common++;
  return destination[Math.min(common, destination.length - 1)];
}
