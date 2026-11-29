'use client';
import { useEffect, useState } from 'react';
import { Bookmark, Check } from 'lucide-react';
import { z } from 'zod';
import { localStore } from '@/lib/local-store';
import { address } from '@/lib/contracts';
const schema = z.object({ saved: z.array(address).max(10000), read: z.array(address).max(10000) });
const store = localStore(
  'in-between-reading-v1',
  schema.transform((s) => ({ saved: [...new Set(s.saved)], read: [...new Set(s.read)] })),
  { saved: [], read: [] },
);
export function useReading() {
  const { value, ready, warning } = store.useStore();
  return {
    ...value,
    ready,
    warning,
    toggle: (slug: string) =>
      store.update((s) => ({
        ...s,
        saved: s.saved.includes(slug)
          ? s.saved.filter((v) => v !== slug)
          : [...s.saved, slug].slice(-10000),
      })),
    clear: () => store.update(() => ({ saved: [], read: [] })),
  };
}
export function SaveButton({ slug }: { slug: string }) {
  const { saved, toggle } = useReading();
  const active = saved.includes(slug);
  return (
    <button
      className="icon-button"
      aria-label={active ? 'Remove from reading list' : 'Save to reading list'}
      aria-pressed={active}
      onClick={() => toggle(slug)}
    >
      {active ? <Check size={18} /> : <Bookmark size={18} />}
    </button>
  );
}
export function ReadTracker({ slug }: { slug: string }) {
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const schedule = () => {
      clearTimeout(timer);
      if (document.visibilityState === 'visible')
        timer = setTimeout(
          () =>
            store.update((s) => ({
              ...s,
              read: s.read.includes(slug) ? s.read : [...s.read, slug].slice(-10000),
            })),
          8000,
        );
    };
    schedule();
    document.addEventListener('visibilitychange', schedule);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', schedule);
    };
  }, [slug]);
  return null;
}
export function CopyLink() {
  const [message, setMessage] = useState('Copy link ↗');
  return (
    <button
      className="text-button"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(location.href);
          setMessage('Link copied ✓');
        } catch {
          setMessage('Copy the address from your browser.');
        }
      }}
    >
      {message}
    </button>
  );
}
