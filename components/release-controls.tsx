'use client';
import { useEffect, useState } from 'react';
import { z } from 'zod';
const status = z.object({
  enabled: z.literal(true),
  developer: z.boolean(),
  privateSite: z.boolean().default(true),
  preview: z.string().nullable(),
  previewUnavailable: z.boolean().default(false),
  published: z.string(),
  maintenance: z.boolean(),
});
export function ReleaseControls() {
  const [state, setState] = useState<z.infer<typeof status> | null>(null);
  useEffect(() => {
    // Embedded page content must not expose controls that change the whole browser
    // between deployment databases or sign out its containing workspace.
    if (window.parent !== window) return;
    const abort = new AbortController();
    fetch('/_releases/status', { cache: 'no-store', signal: abort.signal })
      .then(async (r) => {
        if (!r.ok) return;
        const parsed = status.safeParse(await r.json());
        if (parsed.success && !abort.signal.aborted) setState(parsed.data);
      })
      .catch(() => {});
    return () => abort.abort();
  }, []);
  if (!state || (!state.privateSite && !state.developer && !state.previewUnavailable)) return null;
  return (
    <aside className="release-controls" aria-label="Private site controls">
      <span>
        {state.previewUnavailable
          ? 'PREVIEW PAUSED'
          : state.preview
            ? `PREVIEW · ${state.preview.slice(0, 12)}`
            : state.privateSite
              ? 'PRIVATE SITE'
              : 'PUBLISHED SITE'}
      </span>
      {/* The gateway route must use a full document navigation. */}
      {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
      <a href="/_releases">
        {state.developer ? 'Developer releases' : 'Unlock developer previews'}
      </a>
      {(state.preview || state.previewUnavailable) && (
        <form action="/_access/clear-preview" method="post">
          <input type="hidden" name="release" value="published" />
          <button>Return to published</button>
        </form>
      )}
      {(state.privateSite || state.developer) && (
        <form action="/_access/logout" method="post">
          <button>Sign out of site</button>
        </form>
      )}
    </aside>
  );
}
