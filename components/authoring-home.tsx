'use client';
import { useEffect, useState } from 'react';
import { z } from 'zod';
import Link from 'next/link';
import { request } from '@/lib/api';
import { resourcePresets, resourceSchema, type Resource, type RecordInput } from '@/lib/records';
import { RecordForm } from './record-form';
import { EntryDrafts, stageEntry } from './entry-drafts';
import { PersonalInbox } from './personal-inbox';
import { ContentTransfer } from './content-transfer';
import { MediaLibrary } from './media-library';
import { ContentExplorer } from './content-explorer';
import { siteRecord } from '@/lib/site-builder';
import { placeAuthoringSource } from '@/lib/authoring-page';
import { useWorkspace } from './workspace-context';
import { workspaceHref } from '@/lib/workspace-navigation';
const tasks = [
  ['journal-blog', 'Write a thought'],
  ['keepsake-cabinet', 'Save a memory'],
  ['film-ranked', 'Review a film'],
  ['music-review', 'Review music'],
  ['recipe-blog', 'Write a recipe'],
  ['coding-problems', 'Log a coding problem'],
  ['coding-conventions', 'Update coding conventions'],
  ['diary-blog', 'Write in my diary'],
] as const;
export function AuthoringHome({
  initialSiteId = 'main',
  initialSourceId,
}: { initialSiteId?: string; initialSourceId?: string } = {}) {
  const { setScope } = useWorkspace();
  const [sites, setSites] = useState<{ id: string; name: string }[]>([]),
    [site, setSite] = useState(initialSiteId),
    [sources, setSources] = useState<Resource[]>([]),
    [resource, setResource] = useState<Resource | null>(null),
    [form, setForm] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [notice, setNotice] = useState(''),
    [epoch, setEpoch] = useState(0),
    [tab, setTab] = useState('write');
  useEffect(() => {
    const c = new AbortController();
    void request('admin/sites', { signal: c.signal })
      .then((v) =>
        setSites(
          z
            .object({ sites: z.array(siteRecord) })
            .parse(v)
            .sites.map((s) => ({ id: s.id, name: s.draft.name })),
        ),
      )
      .catch((e) => {
        if (!c.signal.aborted) setError(e.message);
      });
    return () => c.abort();
  }, []);
  useEffect(() => {
    const c = new AbortController();
    void request(`admin/sites/${site}/resources`, { signal: c.signal })
      .then((v) => {
        if (!c.signal.aborted) {
          const list = z.object({ resources: z.array(resourceSchema) }).parse(v).resources;
          setSources(list);
          setResource((old) =>
            old && list.some((r) => r.id === old.id)
              ? list.find((r) => r.id === old.id)!
              : list.find(
                  (r) =>
                    r.id === initialSourceId &&
                    !r.project &&
                    !r.game &&
                    !r.people &&
                    !r.conversations,
                ) || null,
          );
        }
      })
      .catch((e) => {
        if (!c.signal.aborted) setError(e.message);
      });
    return () => c.abort();
  }, [site, epoch, initialSourceId]);
  useEffect(() => {
    setScope({ siteId: site, sourceId: resource?.id });
    if (window.location.pathname === '/studio/write') {
      const url = new URL(window.location.href);
      url.searchParams.set('site', site);
      if (resource) url.searchParams.set('source', resource.id);
      else url.searchParams.delete('source');
      window.history.replaceState(window.history.state, '', url);
    }
  }, [site, resource, setScope]);
  async function choose(preset: string) {
    if (form && !window.confirm('Discard unsaved writing?')) return;
    setBusy(true);
    setError('');
    try {
      const p = resourcePresets.find((p) => p.id === preset)!;
      let r = sources.find(
        (r) =>
          r.name === p.definition.name &&
          r.scope === p.definition.scope &&
          p.definition.fields.every((f) =>
            r.fields.some((g) => g.id === f.id && g.type === f.type),
          ),
      );
      if (!r) {
        r = resourceSchema.parse(
          await request(`admin/sites/${site}/resources`, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify(p.definition),
          }),
        );
        setEpoch((v) => v + 1);
      }
      setResource(r);
      setForm(true);
      setNotice('');
      // Page creation is a site draft change, with the same optimistic revision check as the canvas.
      const current = siteRecord.parse(await request(`admin/sites/${site}`));
      const definition = placeAuthoringSource(current.draft, r, p.view);
      if (definition !== current.draft) {
        await request(`admin/sites/${site}`, {
          method: 'PUT',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ revision: current.revision, definition }),
        });
        setNotice(
          'A page for these entries was added to the website draft. Review it in Site workshop before publishing the page.',
        );
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not open writing form');
    } finally {
      setBusy(false);
    }
  }
  async function save(input: RecordInput) {
    if (!resource) return;
    setBusy(true);
    setError('');
    try {
      await stageEntry(resource, input);
      setForm(false);
      setNotice('Private draft saved. Review it below and publish when ready.');
      setEpoch((v) => v + 1);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Save failed');
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="container inner-page authoring-workspace">
      <div className="page-heading">
        <span className="eyebrow">YOUR PERSONAL WORKSPACE</span>
        <h1>What would you like to keep?</h1>
        <p>
          Choose a task and start writing. Layout, data and advanced configuration stay in the
          website builder.
        </p>
      </div>
      <label>
        Website
        <select
          value={site}
          disabled={busy}
          onChange={(e) => {
            if (form && !window.confirm('Discard unsaved writing?')) return;
            setSite(e.target.value);
            setResource(null);
            setForm(false);
          }}
        >
          {sites.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      </label>
      <div className="actions">
        {['write', 'search', 'media', 'inbox', 'transfer'].map((t) => (
          <button
            type="button"
            key={t}
            aria-pressed={tab === t}
            onClick={() => {
              if (form && t !== tab && !window.confirm('Discard unsaved writing?')) return;
              setForm(false);
              setTab(t);
            }}
          >
            {t === 'write'
              ? 'Write & publish'
              : t === 'search'
                ? 'Find connections'
                : t === 'inbox'
                  ? 'Reminders & notifications'
                  : t === 'transfer'
                    ? 'Move preview content'
                    : 'Media library'}
          </button>
        ))}
        <Link href={workspaceHref('sites', { siteId: site })}>Website builder ↗</Link>
      </div>
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      {tab === 'write' ? (
        <>
          <details className="panel" open={!resource}>
            <summary>Start a new kind of entry</summary>
            <p>Choose a starting format, or use one of this website’s existing sections below.</p>
            <div className="actions">
              {tasks.map(([id, label]) => (
                <button type="button" disabled={busy} key={id} onClick={() => void choose(id)}>
                  {label}
                </button>
              ))}
            </div>
          </details>
          <section className="panel" aria-label="Website sections">
            <h2>Write in an existing section</h2>
            <select
              value={resource?.id || ''}
              onChange={(e) => {
                if (form && !window.confirm('Discard unsaved writing?')) return;
                setResource(sources.find((s) => s.id === e.target.value) || null);
                setForm(false);
              }}
            >
              <option value="">Choose section</option>
              {sources
                .filter((s) => !s.project && !s.game && !s.conversations && !s.people)
                .map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
            </select>
            <button type="button" disabled={!resource || busy} onClick={() => setForm(true)}>
              Add entry here
            </button>
          </section>
          {resource && (
            <>
              <h2>{resource.name}</h2>
              <div className="actions">
                <Link
                  href={workspaceHref(
                    'sites',
                    { siteId: site },
                    { tool: 'data', source: resource.id },
                  )}
                >
                  Configure this section in the builder ↗
                </Link>
                <Link href={`/studio/sites/${site}/preview/`}>Preview this website ↗</Link>
              </div>
              {form && (
                <RecordForm
                  key={resource.id}
                  resource={resource}
                  initial={{ title: '', body: '', values: {} }}
                  busy={busy}
                  error={error}
                  onCancel={() => setForm(false)}
                  onSave={(input) => void save(input)}
                />
              )}
              <EntryDrafts
                resource={resource}
                epoch={epoch}
                onPublished={() => setEpoch((v) => v + 1)}
              />
            </>
          )}
        </>
      ) : tab === 'search' ? (
        <ContentExplorer site={site} />
      ) : tab === 'transfer' ? (
        <ContentTransfer site={site} />
      ) : tab === 'inbox' ? (
        <PersonalInbox />
      ) : (
        <MediaLibrary site={site} />
      )}
    </div>
  );
}
