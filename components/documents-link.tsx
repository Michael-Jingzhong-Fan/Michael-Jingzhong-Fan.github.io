'use client';
import Link from 'next/link';
import { useSyncExternalStore, type ComponentProps } from 'react';
import { readLibraryReturn, libraryReturnChanged } from '@/lib/library-navigation';
const subscribe = (update: () => void) => {
  window.addEventListener(libraryReturnChanged, update);
  return () => window.removeEventListener(libraryReturnChanged, update);
};
const snapshot = () => readLibraryReturn()?.href || '/studio';
/** Returning to files preserves the view that launched the editor, like document applications. */
export function DocumentsLink({
  children = '← Documents',
  ...props
}: Omit<ComponentProps<typeof Link>, 'href'>) {
  const href = useSyncExternalStore(subscribe, snapshot, () => '/studio');
  return (
    <Link {...props} href={href}>
      {children}
    </Link>
  );
}
