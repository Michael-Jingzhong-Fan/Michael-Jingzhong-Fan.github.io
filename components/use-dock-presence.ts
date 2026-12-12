'use client';
import { useEffect, useState } from 'react';
/** Keep the departing dock alive for its short transform/opacity transition. */
export function useDockPresence(open: boolean) {
  const [present, setPresent] = useState(open);
  useEffect(() => {
    let active = true;
    const timer = setTimeout(
      () => {
        if (active) setPresent(open);
      },
      open ? 0 : 200,
    );
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [open]);
  return { mounted: open || present, closing: !open };
}
