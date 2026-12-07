'use client';
import { useEffect, useState, useRef } from 'react';
import { usePathname } from 'next/navigation';
import { StudioSurface, StudioBinding, useStudioTitle, useStudioTheme } from './studio-interface';
import { z } from 'zod';
import Link from 'next/link';
import { DocumentsLink } from './documents-link';
import { request } from '@/lib/api';
import { resourceSchema, type Resource, type RecordInput } from '@/lib/records';
import { RecordForm } from './record-form';
import { RecordView } from './app-records';
import { useTaskSurface, revealTaskSurface } from './use-task-surface';
import { EntryDrafts, stageEntry } from './entry-drafts';
import { PersonalInbox } from './personal-inbox';
import { ContentTransfer } from './content-transfer';
import { MediaLibrary } from './media-library';
import { ContentExplorer } from './content-explorer';
import { documentLibrary } from '@/lib/document-library';
import {
  prepareWritingSource,
  writingTasks,
  isWritingResource,
  authoringTools,
  type AuthoringTool,
} from '@/lib/writing-source';
import { useWorkspace } from './workspace-context';
import { workspaceHref } from '@/lib/workspace-navigation';
import { useDismissibleMenus } from './use-dismissible-menus';
const tasks = writingTasks;
export function AuthoringHome({
  initialSiteId = 'main',
  initialSourceId,
  initialTool = 'write',
}: { initialSiteId?: string; initialSourceId?: string; initialTool?: AuthoringTool } = {}) {
  const commands = useRef<HTMLElement>(null);
  const body = useRef<HTMLDivElement>(null);
  useDismissibleMenus(commands, '.authoring-tools-menu');
  const entriesTitle = useStudioTitle('entries-commands');
  const interfaceTheme = useStudioTheme();
  const { setScope } = useWorkspace();
  const standalone = usePathname() === '/studio/write';
  const [loading, setLoading] = useState(true);
  const [sites, setSites] = useState<{ id: string; name: string }[]>([]),
    [site, setSite] = useState(initialSiteId),
    [sources, setSources] = useState<Resource[]>([]),
    [resource, setResource] = useState<Resource | null>(null),
    [form, setForm] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [notice, setNotice] = useState(''),
    [epoch, setEpoch] = useState(0),
    [tab, setTab] = useState<AuthoringTool>(initialTool);
  useTaskSurface([tab, site, resource?.id || ''].join(':'), body);
  useEffect(() => {
    const c = new AbortController();
    void request('workspace/library', { signal: c.signal })
      .then((v) => {
        if (!c.signal.aborted)
          setSites(documentLibrary.parse(v).documents.map((s) => ({ id: s.id, name: s.name })));
      })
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
              : list.find((r) => r.id === initialSourceId && isWritingResource(r)) ||
                (!initialSourceId ? list.find(isWritingResource) : null) ||
                null,
          );
        }
      })
      .catch((e) => {
        if (!c.signal.aborted) setError(e.message);
      })
      .finally(() => {
        if (!c.signal.aborted) setLoading(false);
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
      if (tab === 'write') url.searchParams.delete('view');
      else url.searchParams.set('view', tab);
      window.history.replaceState(window.history.state, '', url);
    }
  }, [site, resource, tab, setScope]);
  async function choose(preset: string) {
    if (form && !window.confirm('Discard unsaved writing?')) return;
    setBusy(true);
    setError('');
    try {
      const prepared = await prepareWritingSource(site, preset, sources);
      setResource(prepared.resource);
      setForm(true);
      setEpoch((v) => v + 1);
      setNotice(
        prepared.pageAdded
          ? 'A page for these entries was added to the website draft. Review it in the editor before publishing.'
          : '',
      );
      if (prepared.pageError)
        setError('The section is ready, but its page needs attention: ' + prepared.pageError);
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
      requestAnimationFrame(() => revealTaskSurface(body.current, false));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Save failed');
    } finally {
      setBusy(false);
    }
  }
  function changeTool(next: AuthoringTool) {
    if (busy || next === tab) return;
    if (form && next !== tab && !window.confirm('Discard unsaved writing?')) return;
    setForm(false);
    setTab(next);
    setNotice('');
    setError('');
    const menu = commands.current?.querySelector<HTMLDetailsElement>('.authoring-tools-menu');
    if (menu) menu.open = false;
  }
  return (
    <div
      style={interfaceTheme}
      className={
        'container inner-page authoring-workspace' +
        (standalone ? ' standalone-entry-workspace' : '')
      }
    >
      <StudioSurface surface="entries">
        <StudioBinding name="entries-commands">
          {' '}
          <header ref={commands} className="authoring-command-bar">
            <div className="authoring-identity">
              <DocumentsLink />
              <h1>{tab === 'write' ? entriesTitle : authoringTools[tab]}</h1>
            </div>
            {tab !== 'inbox' && (
              <label>
                Document
                <select
                  value={site}
                  disabled={busy}
                  onChange={(e) => {
                    if (form && !window.confirm('Discard unsaved writing?')) return;
                    setNotice('');
                    setError('');
                    setSite(e.target.value);
                    setSources([]);
                    setLoading(true);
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
            )}
            <div className="actions">
              {(['write', 'search', 'media'] as const).map((t) => (
                <button
                  type="button"
                  key={t}
                  aria-pressed={tab === t}
                  onClick={() => changeTool(t)}
                >
                  {t === 'write' ? 'Entries' : t === 'search' ? 'Search' : 'Media'}
                </button>
              ))}
              <details className="authoring-tools-menu">
                <summary>More tools</summary>
                <div className="authoring-tools-options">
                  <button
                    type="button"
                    aria-pressed={tab === 'inbox'}
                    onClick={() => changeTool('inbox')}
                  >
                    Reminders & notifications
                  </button>
                  <button
                    type="button"
                    aria-pressed={tab === 'transfer'}
                    onClick={() => changeTool('transfer')}
                  >
                    Move preview content
                  </button>
                  <Link href={workspaceHref('sites', { siteId: site })}>Open editor ↗</Link>
                  {!standalone && (
                    <Link
                      href={workspaceHref('write', { siteId: site, sourceId: resource?.id })}
                      target="_blank"
                      rel="noreferrer"
                    >
                      Open Entries in a new tab ↗
                    </Link>
                  )}
                </div>
              </details>
            </div>
            {tab === 'write' && (
              <section className="authoring-section-bar" aria-label="Website sections">
                <label>
                  Section
                  <select
                    value={resource?.id || ''}
                    disabled={busy || loading}
                    onChange={(e) => {
                      if (form && !window.confirm('Discard unsaved writing?')) return;
                      setNotice('');
                      setError('');
                      setResource(sources.find((s) => s.id === e.target.value) || null);
                      setForm(false);
                    }}
                  >
                    <option value="">{loading ? 'Loading sections…' : 'Choose section'}</option>
                    {sources.filter(isWritingResource).map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </label>
                <button
                  type="button"
                  className="button gold"
                  disabled={!resource || busy || loading}
                  onClick={() => setForm(true)}
                >
                  Add entry here
                </button>
              </section>
            )}
          </header>
        </StudioBinding>
        <StudioBinding name="entries-body">
          {' '}
          <div className="authoring-body" ref={body}>
            {error && <p role="alert">{error}</p>}
            {notice && <p role="status">{notice}</p>}
            {tab === 'write' ? (
              <>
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
                        Section settings ↗
                      </Link>
                      <Link href={`/studio/sites/${site}/preview/`}>Preview this website ↗</Link>
                    </div>
                    {form && (
                      <RecordForm
                        key={'new-entry:' + resource.id}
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
                    <RecordView
                      key={'saved-entries:' + resource.id}
                      siteId={site}
                      resourceId={resource.id}
                      view="table"
                      title="Current entries"
                      management
                      refreshKey={epoch}
                      onReviewDrafts={() => {
                        const drafts =
                          body.current?.querySelector<HTMLDetailsElement>('.entry-drafts');
                        if (!drafts) return;
                        drafts.open = true;
                        drafts.scrollIntoView({ block: 'start', behavior: 'instant' });
                        drafts.querySelector('summary')?.focus({ preventScroll: true });
                      }}
                      base={`/studio/sites/${site}/preview`}
                    />
                  </>
                )}
                <details
                  className="panel authoring-start-format"
                  open={!loading && !sources.some(isWritingResource)}
                >
                  <summary>Start a new kind of entry</summary>
                  <p>
                    Choose a starting format. A matching section will be connected to this document.
                  </p>
                  <div className="actions">
                    {tasks.map(([id, label]) => (
                      <button
                        type="button"
                        disabled={busy || loading}
                        key={id}
                        onClick={() => void choose(id)}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </details>
              </>
            ) : tab === 'search' ? (
              <>
                <h2>Search this document</h2>
                <ContentExplorer key={site} site={site} />
              </>
            ) : tab === 'transfer' ? (
              <ContentTransfer site={site} />
            ) : tab === 'inbox' ? (
              <PersonalInbox />
            ) : (
              <MediaLibrary key={site} site={site} />
            )}
          </div>
        </StudioBinding>
      </StudioSurface>{' '}
    </div>
  );
}
