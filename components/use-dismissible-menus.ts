'use client';
import { useEffect, type RefObject } from 'react';

/** Menu disclosures dismiss like desktop menus; persistent settings disclosures stay open. */
export function useDismissibleMenus(
  root: RefObject<HTMLElement | null>,
  selector: string,
  active = true,
) {
  useEffect(() => {
    const element = root.current;
    if (!active || !element) return;
    const documents = new Set<Document>();
    const frames = new Set<HTMLIFrameElement>();
    const outside = (event: Event) => {
      for (const menu of element.querySelectorAll<HTMLDetailsElement>(selector))
        if (menu.open && !menu.contains(event.target as Node)) menu.open = false;
    };
    const escape = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.key !== 'Escape') return;
      const menu = [...element.querySelectorAll<HTMLDetailsElement>(selector)].find((m) => m.open);
      if (!menu) return;
      menu.open = false;
      menu.querySelector<HTMLElement>(':scope > summary')?.focus({ preventScroll: true });
      event.preventDefault();
      event.stopPropagation();
    };
    const register = (document: Document) => {
      if (documents.has(document)) return;
      documents.add(document);
      document.addEventListener('pointerdown', outside, true);
      document.addEventListener('keydown', escape);
    };
    const load = () => {
      for (const frame of frames) {
        try {
          if (frame.contentDocument) register(frame.contentDocument);
        } catch {
          /* External embeds own their menus. */
        }
      }
    };
    const scan = () => {
      for (const frame of element.querySelectorAll('iframe')) {
        if (frames.has(frame)) continue;
        frames.add(frame);
        frame.addEventListener('load', load);
      }
      load();
    };
    register(element.ownerDocument);
    scan();
    const observer = new MutationObserver(scan);
    observer.observe(element, { childList: true, subtree: true });
    return () => {
      observer.disconnect();
      frames.forEach((frame) => frame.removeEventListener('load', load));
      documents.forEach((document) => {
        document.removeEventListener('pointerdown', outside, true);
        document.removeEventListener('keydown', escape);
      });
    };
  }, [root, selector, active]);
}
