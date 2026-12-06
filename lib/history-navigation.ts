/** Back/Forward obey the same edit guard as links, without adding dummy history entries. */
export function guardBrowserHistory(canLeave: () => boolean) {
  const h = window.history,
    key = '__inBetweenHistory';
  const nativePush = h.pushState,
    nativeReplace = h.replaceState;
  let current = Number.isSafeInteger(h.state?.[key]) ? (h.state[key] as number) : 0;
  let restoring: number | null = null;
  let lastURL = location.href;
  const stamped = (data: unknown, index: number) =>
    data === null || typeof data === 'object' ? { ...(data as object), [key]: index } : data;
  try {
    nativeReplace.call(h, stamped(h.state, current), '', location.href);
  } catch {
    return () => {};
  }
  const push: History['pushState'] = function (data, title, url) {
    const next = current + 1;
    nativePush.call(h, stamped(data, next), title, url);
    current = next;
    lastURL = location.href;
  };
  const replace: History['replaceState'] = function (data, title, url) {
    nativeReplace.call(h, stamped(data, current), title, url);
    lastURL = location.href;
  };
  h.pushState = push;
  h.replaceState = replace;
  const pop = (event: PopStateEvent) => {
    const next = event.state?.[key];
    if (!Number.isSafeInteger(next)) return;
    if (restoring !== null) {
      event.stopImmediatePropagation();
      if (next === restoring) {
        current = next;
        lastURL = location.href;
        restoring = null;
      }
      return;
    }
    if (next === current) {
      lastURL = location.href;
      return;
    }
    const previous = new URL(lastURL),
      target = new URL(location.href);
    if (
      (previous.pathname === target.pathname && previous.search === target.search) ||
      canLeave()
    ) {
      current = next;
      lastURL = location.href;
      return;
    }
    event.stopImmediatePropagation();
    restoring = current;
    h.go(current - next);
  };
  // Native anchor clicks add entries without calling pushState. Count them too so a
  // cancelled multi-entry Back returns to the exact editor location.
  const hash = () => {
    if (restoring !== null || location.href === lastURL) return;
    current++;
    nativeReplace.call(h, stamped(h.state, current), '', location.href);
    lastURL = location.href;
  };
  window.addEventListener('popstate', pop, true);
  window.addEventListener('hashchange', hash);
  return () => {
    window.removeEventListener('popstate', pop, true);
    window.removeEventListener('hashchange', hash);
    if (h.pushState === push) h.pushState = nativePush;
    if (h.replaceState === replace) h.replaceState = nativeReplace;
  };
}
