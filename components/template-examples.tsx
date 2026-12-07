'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { z } from 'zod';
import { request } from '@/lib/api';
import { createExampleMedia } from '@/lib/example-media';
import { createExampleDocument } from '@/lib/example-documents';
import { documentHref } from '@/lib/document-library';
import { siteRecord, siteBase } from '@/lib/site-builder';
import {
  exampleMarker,
  examplePages,
  exampleGroups,
  buildExampleSite,
} from '@/lib/template-examples';
export function TemplateExamples() {
  const router = useRouter();
  const [site, setSite] = useState(''),
    [paths, setPaths] = useState<string[]>([]),
    [role, setRole] = useState(''),
    [profileKey, setProfileKey] = useState(''),
    [ready, setReady] = useState(false),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState(''),
    [error, setError] = useState('');
  useEffect(() => {
    const c = new AbortController();
    void Promise.all([
      request('accounts/me', { signal: c.signal }),
      request('admin/sites', { signal: c.signal }),
    ])
      .then(([me, list]) => {
        if (c.signal.aborted) return;
        const who = z.object({ id: z.uuid().nullable(), role: z.string() }).parse(me),
          key = 'in-between:examples:' + (who.id || 'legacy-owner');
        setRole(who.role);
        setProfileKey(key);
        const sites = z.object({ sites: z.array(siteRecord) }).parse(list).sites;
        let preferred = '';
        try {
          preferred = localStorage.getItem(key) || '';
        } catch {}
        const existing =
          sites.find((s) => s.id === preferred) ||
          sites.find((s) => s.draft.description === exampleMarker);
        if (existing) {
          setSite(existing.id);
          setPaths(existing.draft.pages.map((p) => p.path));
        }
        setReady(true);
      })
      .catch((e) => {
        if (!c.signal.aborted) {
          setError(e.message);
          setReady(true);
        }
      });
    return () => c.abort();
  }, []);
  async function makeFromTemplate(path?: string) {
    if (busy || role !== 'owner') return;
    setBusy(true);
    setError('');
    try {
      const saved = await createExampleDocument(path, setMessage);
      router.push(documentHref({ id: saved.id, resume: { pagePath: '/', mode: 'content' } }));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The template could not be copied.');
      setBusy(false);
    }
  }
  async function create() {
    setBusy(true);
    setError('');
    try {
      const { images, audio } = await createExampleMedia(setMessage);
      setMessage('Creating the private example website and sample entries…');
      const id = 'examples-' + crypto.randomUUID().slice(0, 8),
        kit = buildExampleSite(id, { images, audio });
      const saved = siteRecord.parse(
        await request('admin/site-kits', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(kit),
        }),
      );
      setSite(saved.id);
      setPaths(saved.draft.pages.map((p) => p.path));
      try {
        localStorage.setItem(profileKey, saved.id);
      } catch {}
      try {
        const music = kit.resources.find(
          (r) => r.definition.name === 'Music review with timeline',
        )!;
        const list = z
          .object({ records: z.array(z.object({ id: z.uuid() })) })
          .parse(await request(`sites/${id}/resources/${music.id}`));
        await request(
          `admin/sites/${id}/resources/${music.id}/records/${list.records[0].id}/comments`,
          {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({
              body: '[Sample] A note attached to the first second of this original test tone.',
              timestampMs: 1000,
              quote: 'Keep a little light for the way back home.',
              parentId: null,
            }),
          },
        );
        setMessage('Filled examples are ready. Your live website is unchanged.');
      } catch {
        setMessage(
          'Examples are ready. The initial music comment could not be added; you can post one through Details & activity.',
        );
      }
    } catch (e) {
      setError((e as Error).message);
      setMessage('');
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="container inner-page template-examples">
      <div className="eyebrow">YOUR PRIVATE PLAYGROUND</div>
      <h1>Try a space before making it yours.</h1>
      <p>
        Choose Use this template to make an independent copy in Documents and start editing
        immediately. Sample writing, artwork and audio are yours to replace. Previewing an example
        is optional.
      </p>
      <div className="actions">
        <Link href="/studio">Documents</Link>
        {ready && role === 'owner' && (
          <button className="button gold" disabled={busy} onClick={() => void makeFromTemplate()}>
            Use complete example website
          </button>
        )}

        {site && (
          <Link className="button gold" href={siteBase(site, true) + '/'}>
            Open complete example website ↗
          </Link>
        )}
      </div>
      {error && (
        <p role="alert">
          {error} {!role && <Link href="/studio">Sign in to Documents</Link>}
        </p>
      )}
      {message && <p role="status">{message}</p>}
      {!ready && <p>Finding your example workspace…</p>}
      {ready && site && role === 'owner' && (
        <details>
          <summary>Make a fresh test copy</summary>
          <button disabled={busy} onClick={() => void create()}>
            Create filled examples
          </button>
        </details>
      )}
      {ready && !site && (
        <button
          className="button gold"
          disabled={busy || role !== 'owner'}
          onClick={() => void create()}
        >
          Create filled examples
        </button>
      )}
      {role && role !== 'owner' && !site && (
        <p>
          An owner can create the example website. It is then available through the private preview.
        </p>
      )}
      {exampleGroups.map((group) => (
        <section key={group.name}>
          <h2>{group.name}</h2>
          <div className="example-catalog">
            {examplePages
              .filter(([path]) => group.paths.includes(path))
              .map(([path, title, description]) => (
                <article className="panel" key={path}>
                  <h2>{title}</h2>
                  <p>{description}</p>
                  {ready && role === 'owner' && (
                    <button
                      className="button gold"
                      disabled={busy}
                      aria-label={'Use template: ' + title}
                      onClick={() => void makeFromTemplate('/' + path)}
                    >
                      Use this template
                    </button>
                  )}
                  {site && paths.includes('/' + path) ? (
                    <Link className="button outline" href={siteBase(site, true) + '/' + path}>
                      Try {title} ↗
                    </Link>
                  ) : (
                    <small>
                      {site
                        ? 'Make a fresh test copy to include this new example.'
                        : 'Included in the filled example website'}
                    </small>
                  )}
                </article>
              ))}
          </div>
        </section>
      ))}
      <p>
        Creation adds one private site. Further visits reopen it and preserve your edits. Nothing is
        published automatically. You can inspect and adapt its pages in the normal builder.
      </p>
    </div>
  );
}
