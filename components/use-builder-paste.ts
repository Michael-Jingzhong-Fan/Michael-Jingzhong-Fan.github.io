'use client';
import { useEffect, useRef } from 'react';
import { readBuilderClipboard, type BuilderPacket } from '@/lib/builder-clipboard';
/** Native paste wins. Firefox's non-text-selection fallback runs only if no paste event arrives. */
export function useBuilderPaste(paste: (packet: BuilderPacket) => void, scope: string) {
  const pending = useRef<{ timer: ReturnType<typeof setTimeout>; packet: BuilderPacket } | null>(
    null,
  );
  const emit = useRef(paste);
  useEffect(() => {
    emit.current = paste;
  }, [paste]);
  function cancel() {
    if (pending.current) clearTimeout(pending.current.timer);
    pending.current = null;
  }
  function flush() {
    const packet = pending.current?.packet;
    cancel();
    if (packet) emit.current(packet);
  }
  function schedule() {
    cancel();
    const packet = readBuilderClipboard();
    if (packet) pending.current = { packet, timer: setTimeout(flush, 60) };
  }
  useEffect(() => cancel, [scope]);
  return { schedule, cancel, flush };
}
