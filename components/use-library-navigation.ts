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
    const href = libraryLocationHref(state, location.search);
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
      href: libraryLocationHref(state, location.search),
      scroll: root.current?.querySelector('.library-content')?.scrollTop || 0,
      documentId,
    };
    rememberLibraryReturn(saved);
    history.replaceState({ ...history.state, libraryReturn: saved }, '', saved.href);
  }
  function choose(view: LibraryView, folder = '') {
    remember();
    const next = {
      view,
      folder,
      query: '',
      sort: view === 'recent' ? ('opened' as const) : ('modified' as const),
    };
    const href = libraryLocationHref(next, location.search);
    pending.current = { href, scroll: 0 };
    history.pushState({ ...history.state, libraryReturn: { href, scroll: 0 } }, '', href);
    setState(next);
  }
  return {
    state,
    choose,
    remember,
    setQuery: (query: string) => setState((s) => ({ ...s, query })),
    setSort: (sort: string) => setState((s) => ({ ...s, sort: sort as LibraryLocation['sort'] })),
    reset: () => {
      pending.current = null;
      setState(emptyLibraryLocation);
      history.replaceState(history.state, '', '/studio');
    },
  };
}
