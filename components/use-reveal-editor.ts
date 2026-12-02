'use client';
import { useEffect, useRef } from 'react';
/** Inline inspectors must visibly acknowledge opening, including below a long list. */
export function useRevealEditor(identity: unknown) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!identity) return;
    const node = ref.current;
    if (!node) return;
    node.scrollIntoView({ block: 'start', behavior: 'instant' });
    (
      node.querySelector('input:not([type="hidden"]),textarea,select,button') as HTMLElement | null
    )?.focus({ preventScroll: true });
  }, [identity]);
  return ref;
}
