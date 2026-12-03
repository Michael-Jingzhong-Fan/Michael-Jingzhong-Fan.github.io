'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { DocumentActions } from './document-actions';
import { useEffect, useState } from 'react';
import { z } from 'zod';
import { request, ApiError } from '@/lib/api';
import { siteRecord } from '@/lib/site-builder';
import { accountProfile } from '@/lib/collaboration';
import { workspaceHref } from '@/lib/workspace-navigation';
export function WorkspaceHome() {
  const router = useRouter();
  const [sites, setSites] = useState<z.infer<typeof siteRecord>[]>([]),
    [role, setRole] = useState('viewer'),
    [signed, setSigned] = useState<boolean | null>(null),
    [error, setError] = useState(''),
    [key, setKey] = useState(''),
    [busy, setBusy] = useState(false),
    [tick, setTick] = useState(0);
  useEffect(() => {
    const c = new AbortController();
    void Promise.all([
      request('admin/sites', { signal: c.signal }),
      request('accounts/me', { signal: c.signal }),
    ])
      .then(([v, account]) => {
        if (!c.signal.aborted) {
          setSites(z.object({ sites: z.array(siteRecord) }).parse(v).sites);
          setRole(accountProfile.parse(account).role);
          setSigned(true);
          setError('');
        }
      })
      .catch((e) => {
        if (!c.signal.aborted) {
          if (e instanceof ApiError && e.status === 401) setSigned(false);
          setError(e instanceof ApiError && e.status === 401 ? '' : e.message);
        }
      });
    return () => c.abort();
  }, [tick]);
  return (
    <div className="container inner-page workspace-home">
      <div className="page-heading">
        <span className="eyebrow">YOUR WORKSPACE</span>
        <h1>What would you like to make?</h1>
        <p>Write inside a website. Design its pages. Reuse a layout when it helps.</p>
      </div>
      {error && (
        <div>
          <p role="alert">{error}</p>
          <button type="button" onClick={() => setTick((t) => t + 1)}>
            Retry workspace
          </button>
        </div>
      )}
      {signed === null ? (
        <p role="status">Opening your workspace…</p>
      ) : !signed ? (
        <section className="panel form-grid">
          <h2>Sign in to your workspace</h2>
          <p>
            <Link href="/studio/account">Use your personal account or invitation ↗</Link>
          </p>
          <form
            className="form-grid"
            onSubmit={(e) => {
              e.preventDefault();
              setBusy(true);
              setError('');
              void request('auth/login', {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify({ key }),
              })
                .then(() => {
                  setKey('');
                  setTick((t) => t + 1);
                })
                .catch((e) => setError(e.message))
                .finally(() => setBusy(false));
            }}
          >
            <label>
              Publishing key
              <input
                type="password"
                value={key}
                required
                autoComplete="current-password"
                onChange={(e) => setKey(e.target.value)}
              />
            </label>
            <button className="button gold" disabled={busy}>
              Sign in
            </button>
          </form>
        </section>
      ) : (
        <>
          <section aria-label="Start a task" className="workspace-task-grid">
            <article className="panel">
              <h2>Write & publish</h2>
              {role === 'owner' && (
                <DocumentActions
                  quickNew
                  documents={sites}
                  onOpen={(saved) =>
                    router.push('/studio/sites?site=' + saved.id + '&tool=content&editor=content')
                  }
                />
              )}

              <p>
                Add a thought, review, recipe or memory to an existing section. Review drafts before
                publishing.
              </p>
              <Link className="button gold" href="/studio/write">
                Start writing ↗
              </Link>
            </article>
            <article className="panel">
              <h2>Design a website</h2>
              <p>Choose the website, then arrange its pages, navigation and reusable components.</p>
              <Link className="button outline" href="/studio/sites">
                Open website builder ↗
              </Link>
            </article>
            <article className="panel">
              <h2>Organise existing work</h2>
              <p>
                Find a website below, organise its pages, or use File to copy and merge saved work.
              </p>
              <a className="button outline" href="#your-websites">
                Choose existing work ↓
              </a>
              <Link className="button outline" href="/studio/examples">
                Filled template examples ↗
              </Link>
            </article>
          </section>
          <section aria-label="Your websites">
            <h2 id="your-websites" tabIndex={-1}>
              Your websites
            </h2>
            <p>
              Design and content have separate drafts. A preview shows this website’s saved design.
            </p>
            <div className="workspace-task-grid">
              {sites.map((s) => (
                <article className="panel" key={s.id}>
                  <h3>{s.draft.name}</h3>
                  <small>
                    {s.publishedRevision === null
                      ? 'Private draft'
                      : `Published layout ${s.publishedRevision} · Draft ${s.revision}`}
                  </small>
                  <p>{s.draft.pages.length} pages</p>
                  <div className="actions">
                    <Link href={workspaceHref('write', { siteId: s.id })}>Write here</Link>
                    <Link href={workspaceHref('sites', { siteId: s.id })}>Design pages</Link>
                    <Link href={`/studio/sites/${s.id}/preview/`}>Preview</Link>
                  </div>
                </article>
              ))}
            </div>
            {!sites.length && <p>Create your first website in the website builder.</p>}
          </section>
          <details className="panel">
            <summary>Workspace tools</summary>
            <div className="actions">
              <Link href="/studio/account">Accounts & invitations</Link>
              <Link href="/studio/capabilities">Supported features</Link>
              {role === 'owner' && <Link href="/studio/mailing">Mailing lists</Link>}
              {role === 'owner' && (
                <Link href="/studio/legacy">Original journal & keepsake editor</Link>
              )}
              {/* Full navigation is required for the separate release gateway. */}
              {role === 'owner' && (
                // eslint-disable-next-line @next/next/no-html-link-for-pages
                <a href="/_releases">Developer releases</a>
              )}
              <button
                disabled={busy}
                onClick={() => {
                  setBusy(true);
                  void request('accounts/logout', { method: 'POST' })
                    .then(() => setTick((t) => t + 1))
                    .catch((e) => setError(e.message))
                    .finally(() => setBusy(false));
                }}
              >
                Sign out
              </button>
            </div>
          </details>
        </>
      )}
    </div>
  );
}
