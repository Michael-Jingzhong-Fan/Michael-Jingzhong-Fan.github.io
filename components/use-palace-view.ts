'use client';
import { useCallback, useSyncExternalStore } from 'react';
type View = 'room' | 'map';
const key = 'in-between:palace-view',
  eventName = 'in-between-palace-view';
let memory: View | undefined,
  unsupported = false;
function subscribe(update: () => void) {
  const storage = (event: StorageEvent) => {
    if (event.key === key || event.key === null) {
      memory = undefined;
      update();
    }
  };
  window.addEventListener(eventName, update);
  window.addEventListener('storage', storage);
  return () => {
    window.removeEventListener(eventName, update);
    window.removeEventListener('storage', storage);
  };
}
/** A view choice follows the user between document halls and page rooms, without touching site content. */
export function usePalaceView(defaultView: View) {
  const snapshot = useCallback(() => {
    if (unsupported) return 'map';
    try {
      const stored = localStorage.getItem(key);
      if (stored === 'map' || stored === 'room') return stored;
    } catch {}
    return memory || defaultView;
  }, [defaultView]);
  const view = useSyncExternalStore(subscribe, snapshot, () => defaultView);
  function setView(value: View) {
    unsupported = false;
    memory = value;
    try {
      localStorage.setItem(key, value);
    } catch {}
    window.dispatchEvent(new Event(eventName));
  }
  function reportUnavailable() {
    unsupported = true;
    window.dispatchEvent(new Event(eventName));
  }
  return { view, setView, reportUnavailable };
}
