'use client';
import { useMemo, useSyncExternalStore } from 'react';
import { z } from 'zod';
/** Schema-validated browser state. Warnings are part of the subscribed snapshot. */
export function localStore<T>(key: string, schema: z.ZodType<T>, initial: T) {
  const server = JSON.stringify({ value: initial, warning: '' });
  let snapshot = server;
  let cached: string | null | undefined;
  let memory = false;
  const listeners = new Set<() => void>();
  function get() {
    if (!memory)
      try {
        const raw = localStorage.getItem(key);
        if (raw !== cached) {
          cached = raw;
          const value = raw ? schema.parse(JSON.parse(raw)) : initial;
          snapshot = JSON.stringify({ value, warning: '' });
        }
      } catch {
        memory = true;
        const { value } = JSON.parse(snapshot);
        snapshot = JSON.stringify({
          value,
          warning:
            'Browser storage is unavailable or unreadable. Export your work before leaving this tab.',
        });
      }
    return snapshot;
  }
  function subscribe(fn: () => void) {
    listeners.add(fn);
    const sync = (e: StorageEvent) => {
      try {
        if (e.storageArea === localStorage && (e.key === key || e.key === null)) {
          cached = undefined;
          listeners.forEach((f) => f());
        }
      } catch {}
    };
    window.addEventListener('storage', sync);
    return () => {
      listeners.delete(fn);
      window.removeEventListener('storage', sync);
    };
  }
  function update(fn: (value: T) => T) {
    const old = JSON.parse(get()) as { value: T; warning: string };
    const next = fn(old.value);
    if (next === old.value) return;
    const value = schema.parse(next);
    let warning = old.warning;
    const raw = JSON.stringify(value);
    if (!memory)
      try {
        localStorage.setItem(key, raw);
        cached = raw;
      } catch {
        memory = true;
        warning = 'Browser storage is full. Export your workspace before leaving this tab.';
      }
    snapshot = JSON.stringify({ value, warning });
    listeners.forEach((f) => f());
  }
  function useStore() {
    const raw = useSyncExternalStore(subscribe, get, () => server);
    const ready = useSyncExternalStore(
      () => () => {},
      () => true,
      () => false,
    );
    return { ...useMemo(() => JSON.parse(raw) as { value: T; warning: string }, [raw]), ready };
  }
  return { useStore, update };
}
