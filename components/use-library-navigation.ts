'use client';
import { useEffect, useRef, useState, type RefObject } from 'react';
import { useSearchParams } from 'next/navigation';
import {
  emptyLibraryLocation,
  parseLibraryLocation,
  libraryLocationHref,
  parseLibraryReturn,
  readLibraryReturn,
  rememberLibraryReturn,
  type LibraryLocation,
  type LibraryReturn,
  type LibraryView,
} from '@/lib/library-navigation';
function currentLibraryPath() {
  return location.pathname === '/' ? '/' : '/studio';
}
export function useLibraryNavigation(
  root: RefObject<HTMLElement | null>,
  ready: boolean,
  count: number,
) {
  const params = useSearchParams();
  const [state, setState] = useState<LibraryLocation>(() =>
    parseLibraryLocation(params?.toString() || ''),
  );
  const pending = useRef<LibraryReturn | null>(null);
  useEffect(() => {
    const saved = readLibraryReturn();
    pending.current = saved?.href === location.pathname + location.search ? saved : null;
    const pop = () => {
      const saved = parseLibraryReturn(history.state?.libraryReturn);
      pending.current = saved || { href: location.pathname + location.search, scroll: 0 };
      setState(parseLibraryLocation(location.search));
    };
    window.addEventListener('popstate', pop);
    return () => window.removeEventListener('popstate', pop);
  }, []);
  useEffect(() => {
    if (!ready) return;
    const href = libraryLocationHref(state, location.search, currentLibraryPath());
    if (href !== location.pathname + location.search) history.replaceState(history.state, '', href);
    if (!pending.current) return;
    const frame = requestAnimationFrame(() => {
      const saved = pending.current;
      const scroll = root.current?.querySelector('.library-content');
      if (!saved || !scroll) return;
      scroll.scrollTop = saved.scroll;
      if (saved.documentId) {
        const target = root.current?.querySelector<HTMLElement>(
          `[data-document-id="${saved.documentId}"] .library-file-name > a`,
        );
        target?.focus({ preventScroll: true });
        const row = target?.closest('.library-file')?.getBoundingClientRect(),
          bounds = scroll.getBoundingClientRect();
        if (row && row.top < bounds.top) scroll.scrollTop -= bounds.top - row.top;
        else if (row && row.bottom > bounds.bottom) scroll.scrollTop += row.bottom - bounds.bottom;
      }
      pending.current = null;
    });
    return () => cancelAnimationFrame(frame);
  }, [state, ready, count, root]);
  function remember(documentId?: string) {
    const saved = {
      href: libraryLocationHref(state, location.search, currentLibraryPath()),
      scroll: root.current?.querySelector('.library-content')?.scrollTop || 0,
      documentId,
    };
    rememberLibraryReturn(saved);
    history.replaceState({ ...history.state, libraryReturn: saved }, '', saved.href);
  }
  function choose(view: LibraryView, folder = '') {
    const next = {
      view,
      folder,
      query: '',
      sort: view === 'recent' ? ('opened' as const) : ('modified' as const),
      ...(state.presentation ? { presentation: state.presentation } : {}),
    };
    navigate(next);
  }
  function navigate(next: LibraryLocation) {
    remember();
    const href = libraryLocationHref(next, location.search, currentLibraryPath());
    pending.current = { href, scroll: 0 };
    history.pushState({ ...history.state, libraryReturn: { href, scroll: 0 } }, '', href);
    setState(next);
  }
  return {
    state,
    choose,
    setPresentation: (presentation: NonNullable<LibraryLocation['presentation']>) =>
      navigate({
        ...state,
        presentation,
        palaceSite: undefined,
        palacePage: undefined,
        palaceHall: undefined,
        palaceRoom: undefined,
      }),
    enterPalace: (
      palaceSite?: string,
      palacePage?: string,
      palaceHall?: number,
      palaceRoom?: string,
    ) =>
      navigate({
        ...state,
        presentation: 'palace',
        palaceSite,
        palacePage,
        palaceHall,
        palaceRoom,
      }),
    remember,
    setQuery: (query: string) =>
      setState((s) => ({
        ...s,
        query,
        palaceSite: undefined,
        palacePage: undefined,
        palaceHall: undefined,
        palaceRoom: undefined,
      })),
    setSort: (sort: string) => setState((s) => ({ ...s, sort: sort as LibraryLocation['sort'] })),
    reset: () => {
      pending.current = null;
      setState(emptyLibraryLocation);
      history.replaceState(history.state, '', currentLibraryPath());
    },
  };
}
