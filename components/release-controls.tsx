'use client';
import { useEffect, useState } from 'react';
import { z } from 'zod';
const status = z.object({
  enabled: z.literal(true),
  developer: z.boolean(),
  preview: z.string().nullable(),
  published: z.string(),
  maintenance: z.boolean(),
});
export function ReleaseControls() {
  const [state, setState] = useState<z.infer<typeof status> | null>(null);
  useEffect(() => {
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
  if (!state) return null;
  return (
    <aside className="release-controls" aria-label="Private site controls">
      <span>{state.preview ? `PREVIEW · ${state.preview.slice(0, 12)}` : 'PRIVATE SITE'}</span>
      <a href="/_releases">
        {state.developer ? 'Developer releases' : 'Unlock developer previews'}
      </a>
      {state.preview && (
        <form action="/_releases/select" method="post">
          <input type="hidden" name="release" value="published" />
          <button>Return to published</button>
        </form>
      )}
      <form action="/_access/logout" method="post">
        <button>Sign out of site</button>
      </form>
    </aside>
  );
}
