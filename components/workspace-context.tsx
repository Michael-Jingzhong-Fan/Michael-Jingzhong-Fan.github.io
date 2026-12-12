'use client';
import { embeddedWork } from '@/lib/embedded-work';
import { clearBuilderClipboard } from '@/lib/builder-clipboard';
import { clearLibraryReturn } from '@/lib/library-navigation';
import { guardBrowserHistory } from '@/lib/history-navigation';
import { modifierKey, textTarget, selectedText } from '@/lib/editor-shortcuts';
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import type { WorkspaceScope } from '@/lib/workspace-navigation';
const Scope = createContext<{ scope: WorkspaceScope; setScope: (scope: WorkspaceScope) => void }>({
  scope: { siteId: 'main' },
  setScope: () => {},
});
const Edits = createContext<Map<symbol, { dirty: boolean; busy: boolean }> | null>(null);
export function WorkspaceContext({ children }: { children: ReactNode }) {
  useEffect(() => {
    window.addEventListener('in-between:session', clearLibraryReturn);
    return () => window.removeEventListener('in-between:session', clearLibraryReturn);
  }, []);
  const [scope, setScope] = useState<WorkspaceScope>({ siteId: 'main' });
  const [notice, setNotice] = useState('');
  const [edits] = useState(() => new Map<symbol, { dirty: boolean; busy: boolean }>());
  useEffect(() => {
    let approved = false;
    let reset: ReturnType<typeof setTimeout> | undefined;
    const textCopy = (event: KeyboardEvent) => {
      if (
        (textTarget(event.target) || selectedText(event.target)) &&
        (modifierKey(event, 'c') || modifierKey(event, 'x'))
      )
        clearBuilderClipboard();
    };
    const nativeCopy = (event: ClipboardEvent) => {
      if (textTarget(event.target) || selectedText(event.target)) clearBuilderClipboard();
    };
    const query = (event: Event) => {
      const state = (event as CustomEvent<{ dirty: boolean; busy: boolean; approve?: boolean }>)
        .detail;
      if (!state || typeof state !== 'object') return;
      const nested = embeddedWork(document, !!state.approve);
      state.dirty ||= nested.dirty || [...edits.values()].some((s) => s.dirty);
      state.busy ||= nested.busy || [...edits.values()].some((s) => s.busy);
      if (state.approve) {
        approved = true;
        clearTimeout(reset);
        reset = setTimeout(() => {
          approved = false;
        }, 1000);
      }
    };
    const leave = (e: BeforeUnloadEvent) => {
      const nested = embeddedWork();
      if (
        !approved &&
        (nested.dirty || nested.busy || [...edits.values()].some((s) => s.dirty || s.busy))
      ) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    const canLeave = () => {
      const state = [...edits.values(), embeddedWork()];
      if (state.some((s) => s.busy)) {
        setNotice('Please wait for the current save or upload to finish.');
        return false;
      }
      if (state.some((s) => s.dirty)) {
        if (!window.confirm('Leave this page and discard unsaved changes?')) return false;
        approved = true;
        embeddedWork(document, true);
        clearTimeout(reset);
        reset = setTimeout(() => {
          approved = false;
        }, 1000);
      }
      return true;
    };
    const restoreHistory = guardBrowserHistory(canLeave);
    const navigate = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey)
        return;
      const a = (e.target as Element).closest<HTMLAnchorElement>('a[href]');
      if (!a || a.target === '_blank' || a.hasAttribute('download')) return;
      const next = new URL(a.href, location.href),
        here = new URL(location.href);
      if (
        !['http:', 'https:'].includes(next.protocol) ||
        (next.origin === here.origin &&
          next.pathname === here.pathname &&
          next.search === here.search)
      )
        return;
      // The editor intercepts this first click, flushes, then retries the normal link.
      if (a.dataset.saveBeforeReturn === 'true') return;
      if (!canLeave()) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    document.addEventListener('click', navigate, true);
    document.addEventListener('keydown', textCopy, true);
    document.addEventListener('copy', nativeCopy, true);
    document.addEventListener('cut', nativeCopy, true);
    window.addEventListener('beforeunload', leave);
    window.addEventListener('in-between-query-work', query);
    return () => {
      clearTimeout(reset);
      restoreHistory();
      document.removeEventListener('click', navigate, true);
      document.removeEventListener('keydown', textCopy, true);
      document.removeEventListener('copy', nativeCopy, true);
      document.removeEventListener('cut', nativeCopy, true);
      window.removeEventListener('beforeunload', leave);
      window.removeEventListener('in-between-query-work', query);
    };
  }, [edits]);
  return (
    <Scope.Provider value={{ scope, setScope }}>
      <Edits.Provider value={edits}>
        {children}
        {notice && (
          <div className="navigation-notice" role="status">
            <span>{notice}</span>
            <button type="button" onClick={() => setNotice('')}>
              Dismiss
            </button>
          </div>
        )}
      </Edits.Provider>
    </Scope.Provider>
  );
}
export const useWorkspace = () => useContext(Scope);
export function useUnsavedChanges(dirty: boolean, busy = false, protectPanelSwitch = false) {
  const edits = useContext(Edits),
    token = useRef(Symbol());
  useEffect(() => {
    const id = token.current;
    edits?.set(id, { dirty, busy });
    const panel = (event: Event) => {
      const state = (event as CustomEvent<{ dirty: boolean; busy: boolean }>).detail;
      if (state) {
        state.dirty ||= dirty;
        state.busy ||= busy;
      }
    };
    if (protectPanelSwitch) window.addEventListener('in-between-query-panel-work', panel);
    // Standalone embeds without the workspace provider still protect full-page navigation.
    const leave = (e: BeforeUnloadEvent) => {
      if (dirty || busy) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    if (!edits) window.addEventListener('beforeunload', leave);
    return () => {
      edits?.delete(id);
      window.removeEventListener('beforeunload', leave);
      window.removeEventListener('in-between-query-panel-work', panel);
    };
  }, [edits, dirty, busy, protectPanelSwitch]);
}
