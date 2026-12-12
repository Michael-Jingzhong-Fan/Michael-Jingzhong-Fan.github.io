/** Library navigation is a view of documents, separate from their publication and page routes. */
export type LibraryView = 'all' | 'recent' | 'starred' | 'archived';
export type LibraryLocation = {
  view: LibraryView;
  folder: string;
  query: string;
  sort: 'modified' | 'opened' | 'name';
  presentation?: 'list' | 'grid' | 'palace';
  palaceSite?: string;
  palacePage?: string;
  palaceHall?: number;
  palaceRoom?: string;
};
export const emptyLibraryLocation: LibraryLocation = {
  view: 'all',
  folder: '',
  query: '',
  sort: 'modified',
};
export function parseLibraryLocation(search: string): LibraryLocation {
  const p = new URLSearchParams(search);
  const view = ['all', 'recent', 'starred', 'archived'].includes(p.get('view') || '')
    ? (p.get('view') as LibraryView)
    : 'all';
  const folder = (p.get('folder') || '').slice(0, 100);
  return {
    view: folder ? 'all' : view,
    folder,
    query: (p.get('q') || '').slice(0, 200),
    ...(['list', 'grid', 'palace'].includes(p.get('display') || '')
      ? { presentation: p.get('display') as LibraryLocation['presentation'] }
      : {}),
    ...(/^[a-z0-9-]{1,100}$/.test(p.get('palaceSite') || '')
      ? { palaceSite: p.get('palaceSite')! }
      : {}),
    ...(/^[a-z0-9-]{1,100}$/.test(p.get('palacePage') || '')
      ? { palacePage: p.get('palacePage')! }
      : {}),
    ...(/^\d{1,16}$/.test(p.get('palaceHall') || '') &&
    Number.isSafeInteger(Number(p.get('palaceHall')))
      ? { palaceHall: Number(p.get('palaceHall')) }
      : {}),
    ...(/^[a-z0-9-]{1,100}$/.test(p.get('palaceRoom') || '')
      ? { palaceRoom: p.get('palaceRoom')! }
      : {}),
    sort: ['modified', 'opened', 'name'].includes(p.get('sort') || '')
      ? (p.get('sort') as LibraryLocation['sort'])
      : view === 'recent'
        ? 'opened'
        : 'modified',
  };
}
export function libraryLocationHref(
  state: LibraryLocation,
  search = '',
  base: '/' | '/studio' = '/studio',
) {
  const p = new URLSearchParams(search);
  for (const key of [
    'view',
    'folder',
    'q',
    'sort',
    'display',
    'palaceSite',
    'palacePage',
    'palaceHall',
    'palaceRoom',
  ])
    p.delete(key);
  if (state.view !== 'all') p.set('view', state.view);
  if (state.folder) p.set('folder', state.folder);
  if (state.query) p.set('q', state.query);
  if (state.sort !== (state.view === 'recent' ? 'opened' : 'modified')) p.set('sort', state.sort);
  if (state.presentation) p.set('display', state.presentation);
  if (state.presentation === 'palace') {
    if (state.palaceSite) p.set('palaceSite', state.palaceSite);
    if (state.palacePage && state.palaceSite) p.set('palacePage', state.palacePage);
    if (state.palaceHall) p.set('palaceHall', String(state.palaceHall));
    if (state.palaceRoom) p.set('palaceRoom', state.palaceRoom);
  }
  return base + (p.size ? '?' + p : '');
}
export type LibraryReturn = { href: string; scroll: number; documentId?: string };
const key = 'in-between:library-return';
let memory: LibraryReturn | null = null;
let initialized = false;
export const libraryReturnChanged = 'in-between:library-return';
export function parseLibraryReturn(input: unknown): LibraryReturn | null {
  const v = input as LibraryReturn | null;
  if (
    !v ||
    typeof v.href !== 'string' ||
    v.href.length > 4000 ||
    !/^\/(?:studio)?(?:\?|$)/.test(v.href) ||
    typeof v.scroll !== 'number' ||
    !Number.isFinite(v.scroll) ||
    v.scroll < 0
  )
    return null;
  return {
    href: v.href,
    scroll: Math.min(v.scroll, 1000000),
    ...(typeof v.documentId === 'string' && /^[a-z0-9-]{1,100}$/.test(v.documentId)
      ? { documentId: v.documentId }
      : {}),
  };
}
export function readLibraryReturn(): LibraryReturn | null {
  if (initialized) return memory;
  initialized = true;
  try {
    memory = parseLibraryReturn(JSON.parse(sessionStorage.getItem(key) || 'null'));
  } catch {}
  return memory;
}
export function rememberLibraryReturn(value: LibraryReturn) {
  memory = value;
  initialized = true;
  try {
    sessionStorage.setItem(key, JSON.stringify(value));
  } catch {}
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(libraryReturnChanged));
}
export function clearLibraryReturn() {
  memory = null;
  initialized = true;
  try {
    sessionStorage.removeItem(key);
  } catch {}
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(libraryReturnChanged));
}
