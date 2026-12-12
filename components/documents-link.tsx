'use client';
import Link from 'next/link';
import { useEffect, useRef, useSyncExternalStore, type ComponentProps } from 'react';
import { readLibraryReturn, libraryReturnChanged } from '@/lib/library-navigation';
const subscribe = (update: () => void) => {
  window.addEventListener(libraryReturnChanged, update);
  return () => window.removeEventListener(libraryReturnChanged, update);
};
const snapshot = () => readLibraryReturn()?.href || '/studio';
/** Returning to files preserves the view that launched the editor, like document applications. */
export function DocumentsLink({
  children = '← Documents',
  saveBeforeReturn,
  ...props
}: Omit<ComponentProps<typeof Link>, 'href'> & {
  saveBeforeReturn?: { pending: boolean; failed: boolean; flush: () => void };
}) {
  const href = useSyncExternalStore(subscribe, snapshot, () => '/studio');
  const link = useRef<HTMLAnchorElement>(null);
  const returning = useRef(false);
  const pending = saveBeforeReturn?.pending;
  const failed = saveBeforeReturn?.failed;
  useEffect(() => {
    if (!returning.current) return;
    if (failed || !saveBeforeReturn) {
      returning.current = false;
      return;
    }
    if (pending) return;
    // Allow all unsaved-work registrations to observe the acknowledgement.
    // Retrying the real link rechecks any independent forms and embedded editors.
    const frame = requestAnimationFrame(() => {
      if (!returning.current) return;
      returning.current = false;
      link.current?.click();
    });
    return () => cancelAnimationFrame(frame);
  }, [pending, failed, saveBeforeReturn]);
  useEffect(() => {
    const cancel = () => {
      returning.current = false;
    };
    window.addEventListener('pointerdown', cancel, true);
    window.addEventListener('keydown', cancel, true);
    return () => {
      window.removeEventListener('pointerdown', cancel, true);
      window.removeEventListener('keydown', cancel, true);
    };
  }, []);
  const flush = pending && !failed ? saveBeforeReturn?.flush : undefined;
  return (
    <Link
      {...props}
      href={href}
      ref={link}
      data-save-before-return={flush ? 'true' : undefined}
      onClick={(event) => {
        props.onClick?.(event);
        if (
          !flush ||
          event.defaultPrevented ||
          event.ctrlKey ||
          event.metaKey ||
          event.shiftKey ||
          event.altKey ||
          event.button !== 0
        )
          return;
        event.preventDefault();
        returning.current = true;
        flush();
      }}
    >
      {children}
    </Link>
  );
}
