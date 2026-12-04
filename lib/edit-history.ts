export type Snapshot<T> = { value: T; json: string; bytes: number };
export type EditHistory<T> = {
  present: Snapshot<T>;
  past: Snapshot<T>[];
  future: Snapshot<T>[];
  group?: string;
  at: number;
};
function canonical(value: unknown) {
  return JSON.stringify(value, (_key, item) =>
    item && typeof item === 'object' && !Array.isArray(item)
      ? Object.fromEntries(Object.entries(item).sort(([a], [b]) => a.localeCompare(b)))
      : item,
  );
}
export function sameEditedValue(left: unknown, right: unknown) {
  return canonical(left) === canonical(right);
}
function snapshot<T>(value: T): Snapshot<T> {
  const json = canonical(value);
  if (json === undefined) throw Error('Editable snapshots must contain structured data');
  return { value, json, bytes: json.length * 2 };
}
export function startHistory<T>(value: T): EditHistory<T> {
  return { present: snapshot(value), past: [], future: [], at: 0 };
}
function bound<T>(items: Snapshot<T>[]) {
  let bytes = 0;
  const kept: Snapshot<T>[] = [];
  for (let i = items.length - 1; i >= 0 && kept.length < 40; i--) {
    bytes += items[i].bytes;
    if (bytes > 8 * 1024 * 1024) break;
    kept.unshift(items[i]);
  }
  return kept;
}
export function recordEdit<T>(
  state: EditHistory<T>,
  value: T,
  group?: string,
  at = Date.now(),
): EditHistory<T> {
  const next = snapshot(value);
  if (next.json === state.present.json) return state;
  const merge =
    !!group &&
    !!state.past.length &&
    group === state.group &&
    at - state.at < 800 &&
    !state.future.length;
  const past = merge ? state.past : bound([...state.past, state.present]);
  return {
    present: next,
    past: merge && past.at(-1)?.json === next.json ? past.slice(0, -1) : past,
    future: [],
    group,
    at,
  };
}
export function stepHistory<T>(state: EditHistory<T>, direction: 'undo' | 'redo'): EditHistory<T> {
  const source = direction === 'undo' ? state.past : state.future,
    next = source.at(-1);
  if (!next) return state;
  return direction === 'undo'
    ? {
        present: next,
        past: state.past.slice(0, -1),
        future: bound([...state.future, state.present]),
        at: 0,
      }
    : {
        present: next,
        past: bound([...state.past, state.present]),
        future: state.future.slice(0, -1),
        at: 0,
      };
}
