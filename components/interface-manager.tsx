'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { DocumentsLink } from './documents-link';
import { request } from '@/lib/api';
import { siteRecord } from '@/lib/site-builder';
import { studioInterfaceId } from '@/lib/studio-interface';
import { z } from 'zod';
const stateSchema = z.object({
  record: siteRecord,
  activeRevision: z.number().int(),
  previousRevision: z.number().int().nullable(),
  error: z.string().nullable(),
});
export function InterfaceManager({ recovery = false }: { recovery?: boolean }) {
  const [state, setState] = useState<z.infer<typeof stateSchema> | null>(null),
    [error, setError] = useState(''),
    [notice, setNotice] = useState(''),
    [busy, setBusy] = useState(false),
    [tick, setTick] = useState(0);
  useEffect(() => {
    const c = new AbortController();
    void request('admin/workspace/interface', { signal: c.signal })
      .then((v) => {
        if (!c.signal.aborted) {
          setState(stateSchema.parse(v));
          setError('');
        }
      })
      .catch((e) => {
        if (!c.signal.aborted) setError(e.message);
      });
    return () => c.abort();
  }, [tick]);
  async function change(path: string, data: unknown, message: string) {
    setBusy(true);
    setError('');
    try {
      await request('admin/workspace/interface/' + path, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(data),
      });
      setNotice(message);
      setTick((n) => n + 1);
      window.dispatchEvent(new Event('in-between:interface'));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The interface could not be updated');
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="interface-manager container inner-page">
      <header>
        <DocumentsLink />
        <h1>{recovery ? 'Builder recovery' : 'Builder interface'}</h1>
        <p>
          The library, page organiser, visual editor and entry workspace are pages made from the
          same component format as your websites.
        </p>
      </header>
      {error && (
        <p role="alert">
          {error} <Link href="/studio">Sign in with the owner publishing key</Link>.
        </p>
      )}
      {notice && <p role="status">{notice}</p>}
      {!state ? (
        <button onClick={() => setTick((n) => n + 1)}>Reload interface status</button>
      ) : (
        <>
          <p>
            Active interface: revision {state.activeRevision}. Saved draft: revision{' '}
            {state.record.revision}.
          </p>
          <div className="interface-manager-steps">
            <article className="panel">
              <h2>1. Design</h2>
              <p>
                Edit its four pages, move functional panels, change frame arrangements, add guidance
                or reuse designs. This editor keeps its built-in controls while editing itself.
              </p>
              <Link
                className="button gold"
                href={`/studio/sites?site=${studioInterfaceId}&tool=design&editor=layout`}
              >
                Edit builder interface
              </Link>
            </article>
            <article className="panel">
              <h2>2. Try privately</h2>
              <p>
                A trial opens in a separate tab. It follows you between workspace pages in that tab;
                other browsers keep the active interface.
              </p>
              {state.error ? (
                <p role="alert">Finish the draft before trying it: {state.error}</p>
              ) : (
                <a
                  className="button outline"
                  href={'/studio?interfaceRevision=' + state.record.revision}
                  target="_blank"
                  rel="noreferrer"
                >
                  Try saved interface ↗
                </a>
              )}
            </article>
            <article className="panel">
              <h2>3. Activate</h2>
              <p>
                After checking the trial, make this saved revision the workspace interface. Website
                content and code releases are separate.
              </p>
              <button
                className="button gold"
                disabled={busy || !!state.error || state.record.revision === state.activeRevision}
                onClick={() => {
                  if (
                    confirm(
                      'Activate this saved builder interface for future workspace sessions? Existing website content is unchanged.',
                    )
                  )
                    void change(
                      'activate',
                      { revision: state.record.revision, activeRevision: state.activeRevision },
                      'Interface activated. Reload other workspace tabs to use it.',
                    );
                }}
              >
                Activate saved interface
              </button>
            </article>
          </div>
          <details open={recovery}>
            <summary>Recovery and previous interface</summary>
            <p>
              This route uses the bundled interface, independently of saved customisations.
              Resetting creates a new draft; it does not overwrite history or silently activate it.
            </p>
            <div className="actions">
              <button
                disabled={busy}
                onClick={() => {
                  if (
                    confirm(
                      'Reset only the interface draft to the built-in design? Your websites and the active interface are preserved.',
                    )
                  )
                    void change(
                      'reset',
                      { revision: state.record.revision },
                      'Built-in interface restored as a new private draft. Try and activate it when ready.',
                    );
                }}
              >
                Reset interface draft
              </button>
              <button
                disabled={busy || state.previousRevision === null}
                onClick={() => {
                  if (
                    state.previousRevision !== null &&
                    confirm(
                      'Return to the previous active interface? The current draft is preserved.',
                    )
                  )
                    void change(
                      'activate',
                      { revision: state.previousRevision, activeRevision: state.activeRevision },
                      'Previous interface restored.',
                    );
                }}
              >
                Use previous interface
              </button>
              <Link href="/studio/recovery">Open recovery directly</Link>
            </div>
          </details>
        </>
      )}
    </section>
  );
}
