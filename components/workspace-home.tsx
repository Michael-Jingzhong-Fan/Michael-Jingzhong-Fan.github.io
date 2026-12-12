'use client';
import Link from 'next/link';
import { StudioSurface, StudioBinding, useStudioTitle, useStudioTheme } from './studio-interface';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import {
  Archive,
  Clock,
  FileText,
  House,
  BookOpen,
  Film,
  Music,
  Utensils,
  Folder,
  LayoutGrid,
  List,
  Plus,
  Search,
  Star,
  DoorOpen,
  X,
} from 'lucide-react';
import { z } from 'zod';
import { request, ApiError } from '@/lib/api';
import { siteRecord } from '@/lib/site-builder';
import { accountProfile } from '@/lib/collaboration';
import {
  documentLibrary,
  canEditDocument,
  documentHref,
  documentStatus,
  libraryDocuments,
  type LibraryDocument,
} from '@/lib/document-library';
import { createWorkspaceDocument } from '@/lib/new-document';
import { createExampleDocument } from '@/lib/example-documents';
import { examplePages } from '@/lib/template-examples';
import { blogKits, templateGroup } from '@/lib/blog-kits';
import { DocumentSharing } from './document-sharing';
import { DocumentActions } from './document-actions';
import { EditorDialog } from './editor-dialog';
import { useDismissibleMenus } from './use-dismissible-menus';
import { ActionPopover } from './action-popover';
import { useLibraryNavigation } from './use-library-navigation';
import { clearLibraryReturn } from '@/lib/library-navigation';
import { LibraryPalace } from './library-palace';
type Record = z.infer<typeof siteRecord>;
type FileAction = 'rename' | 'copy' | 'merge';
const date = (value: string) =>
  new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(new Date(value));
const views = [
  ['all', 'All documents', FileText],
  ['recent', 'Recent', Clock],
  ['starred', 'Starred', Star],
  ['archived', 'Archived', Archive],
] as const;
function templateIcon(path: string) {
  const Icon =
    (
      {
        '/personal-home': House,
        '/mixed-journal': BookOpen,
        '/films': Film,
        '/music': Music,
        '/recipes': Utensils,
        '/palace': DoorOpen,
      } as { [key: string]: typeof FileText }
    )[path] || FileText;
  return <Icon size={22} aria-hidden="true" />;
}
export function WorkspaceHome() {
  const documentsTitle = useStudioTitle('documents-header');
  const interfaceTheme = useStudioTheme();
  const router = useRouter(),
    root = useRef<HTMLDivElement>(null),
    search = useRef<HTMLInputElement>(null),
    working = useRef(false);
  const [items, setItems] = useState<LibraryDocument[]>([]),
    [role, setRole] = useState('viewer');
  const [status, setStatus] = useState<'loading' | 'ready' | 'signed-out' | 'error'>('loading');
  const [key, setKey] = useState(''),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false),
    [tick, setTick] = useState(0);
  const {
    state: {
      view,
      folder,
      query,
      sort,
      presentation,
      palaceSite,
      palacePage,
      palaceHall,
      palaceRoom,
    },
    choose,
    setQuery,
    setSort,
    remember,
    setPresentation,
    enterPalace,
    reset: resetNavigation,
  } = useLibraryNavigation(root, status === 'ready', items.length);
  const [preferredDisplay, setPreferredDisplay] = useState<'list' | 'grid' | 'palace'>('list');
  const display = presentation || preferredDisplay;
  function setDisplay(value: 'list' | 'grid' | 'palace') {
    setPreferredDisplay(value);
    setPresentation(value);
    try {
      localStorage.setItem('in-between:library-view', value);
    } catch {}
  }
  const [sharing, setSharing] = useState('');
  const [gallery, setGallery] = useState(false),
    [group, setGroup] = useState('Personal space');
  const [templateQuery, setTemplateQuery] = useState('');
  const [move, setMove] = useState<LibraryDocument | null>(null),
    [destination, setDestination] = useState('');
  const [file, setFile] = useState<{
    operation: FileAction;
    record: Record;
    documents: Record[];
  } | null>(null);
  const [notice, setNotice] = useState<{ text: string; undo?: string } | null>(null);
  useDismissibleMenus(root, '.library-tools-menu', status === 'ready');
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      try {
        const value = localStorage.getItem('in-between:library-view');
        if (value === 'grid' || value === 'palace') setPreferredDisplay(value);
      } catch {}
    });
    return () => cancelAnimationFrame(frame);
  }, []);
  useEffect(() => {
    const focusSearch = (event: KeyboardEvent) => {
      if (
        event.defaultPrevented ||
        event.key !== '/' ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey ||
        (event.target as HTMLElement).closest(
          'input,textarea,[contenteditable=true],dialog,[popover]:popover-open',
        )
      )
        return;
      event.preventDefault();
      search.current?.focus();
    };
    document.addEventListener('keydown', focusSearch);
    return () => document.removeEventListener('keydown', focusSearch);
  }, []);
  useEffect(() => {
    const c = new AbortController();
    void Promise.all([
      request('workspace/library', { signal: c.signal }),
      request('accounts/me', { signal: c.signal }),
    ])
      .then(([library, account]) => {
        if (c.signal.aborted) return;
        setItems(documentLibrary.parse(library).documents);
        setRole(accountProfile.parse(account).role);
        setStatus('ready');
        setError('');
      })
      .catch((e) => {
        if (c.signal.aborted) return;
        setStatus(e instanceof ApiError && e.status === 401 ? 'signed-out' : 'error');
        setError(e instanceof ApiError && e.status === 401 ? '' : e.message);
      });
    return () => c.abort();
  }, [tick]);
  const folders = [...new Set(items.map((d) => d.folder).filter(Boolean))].sort((a, b) =>
    a.localeCompare(b),
  );
  const shown = libraryDocuments(items, {
    view: query.trim() && view !== 'archived' ? 'all' : view,
    folder: query.trim() ? '' : folder,
    query,
    sort,
  });
  const heading = folder || views.find(([id]) => id === view)![1];
  async function perform(fn: () => Promise<void>) {
    if (working.current) return;
    working.current = true;
    setBusy(true);
    setError('');
    try {
      await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The action could not be completed.');
    } finally {
      working.current = false;
      setBusy(false);
    }
  }
  async function preference(
    doc: LibraryDocument,
    patch: { starred?: boolean; folder?: string; archived?: boolean },
  ) {
    await request(`workspace/library/${doc.id}/preferences`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(patch),
    });
    setItems((all) => all.map((d) => (d.id === doc.id ? { ...d, ...patch } : d)));
  }
  async function create(template = '', website = false) {
    const name = template
      ? blogKits.find((k) => k.id === template)!.name.split(' · ')[0]
      : website
        ? 'Untitled website'
        : 'Untitled note';
    const saved = await createWorkspaceDocument({ name, template, website });
    remember(saved.id);
    router.push(
      documentHref({
        id: saved.id,
        resume: { pagePath: '/', mode: template ? 'content' : website ? 'layout' : 'content' },
      }),
    );
  }
  async function createFromExample(path: string) {
    const saved = await createExampleDocument(path);
    remember(saved.id);
    router.push(documentHref({ id: saved.id, resume: { pagePath: '/', mode: 'content' } }));
  }
  async function action(doc: LibraryDocument, operation: FileAction) {
    const record = siteRecord.parse(await request('admin/sites/' + doc.id));
    setFile({ operation, record, documents: [record] });
  }
  const openHref = (doc: LibraryDocument) =>
    canEditDocument(doc) ? documentHref(doc) : `/sites/${doc.id}${doc.resume.pagePath}`;
  function visited(doc: LibraryDocument) {
    remember(doc.id);
    if (!doc.resume.pageId) return;
    void request(`workspace/library/${doc.id}/visit`, {
      method: 'POST',
      keepalive: true,
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ pageId: doc.resume.pageId, mode: doc.resume.mode }),
    }).catch(() => {});
    setItems((all) =>
      all.map((d) => (d.id === doc.id ? { ...d, openedAt: new Date().toISOString() } : d)),
    );
  }
  const libraryHeader = (
    <header className="library-header">
      <Link className="library-brand" href="/studio">
        <span aria-hidden="true">m.</span>
        <strong>{documentsTitle}</strong>
      </Link>
      <label className="library-search">
        <Search size={19} aria-hidden="true" />
        <span className="sr-only">Search documents</span>
        <input
          ref={search}
          type="search"
          maxLength={200}
          placeholder="Search documents"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          disabled={status !== 'ready'}
        />
      </label>
      <details className="library-tools-menu">
        <summary>Workspace tools</summary>
        <nav className="library-popover" aria-label="Workspace tools">
          <Link href="/studio/write">Write entries</Link>
          <Link href="/studio/examples">Template examples</Link>
          <Link href="/studio/account">Account & invitations</Link>
          {role === 'owner' && (
            <>
              <Link href="/studio/mailing">Mailing lists</Link>
              <Link href="/studio/interface">Customize editor</Link>
              <Link href="/studio/legacy">Original content editor</Link>
              {/* Full navigation reaches the separate release gateway. */}
              {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
              <a href="/_releases">Developer releases</a>
            </>
          )}

          {status === 'ready' && (
            <button
              disabled={busy}
              onClick={() =>
                void perform(async () => {
                  await request('accounts/logout', { method: 'POST' });
                  clearLibraryReturn();
                  resetNavigation();
                  setItems([]);
                  setRole('viewer');
                  setStatus('signed-out');
                })
              }
            >
              Sign out
            </button>
          )}
        </nav>
      </details>
    </header>
  );
  return (
    <div
      className="document-library"
      data-view={display}
      style={interfaceTheme}
      aria-busy={busy}
      ref={root}
      onClickCapture={(event) => {
        const anchor = (event.target as Element).closest<HTMLAnchorElement>('a[href]');
        if (anchor && new URL(anchor.href, location.href).pathname !== '/studio')
          remember(
            (event.target as Element).closest<HTMLElement>('[data-document-id]')?.dataset
              .documentId,
          );
      }}
      onClick={(event) => {
        if ((event.target as HTMLElement).closest('.library-popover'))
          root.current?.querySelectorAll<HTMLDetailsElement>('details[open]').forEach((d) => {
            d.open = false;
          });
      }}
    >
      {status === 'ready' ? (
        <StudioSurface surface="documents">
          <StudioBinding name="documents-header"> {libraryHeader}</StudioBinding>
          <StudioBinding name="documents-navigation">
            {' '}
            <aside className="library-sidebar" aria-label="Document navigation">
              {role === 'owner' && (
                <ActionPopover
                  label="New document"
                  className="library-new-menu"
                  triggerClassName="button gold"
                  align="start"
                  triggerContent={
                    <>
                      <Plus size={18} aria-hidden="true" />
                      New
                    </>
                  }
                >
                  <button disabled={busy} onClick={() => void perform(() => create())}>
                    Blank note
                  </button>
                  <button
                    disabled={busy}
                    onClick={() => {
                      setGallery(true);
                      setGroup('Personal space');
                    }}
                  >
                    Website or template…
                  </button>
                </ActionPopover>
              )}
              <nav aria-label="Library views">
                {views.map(([id, label, Icon]) => (
                  <button
                    key={id}
                    aria-label={label}
                    aria-current={view === id && !folder ? 'page' : undefined}
                    onClick={() => choose(id)}
                  >
                    <Icon size={18} aria-hidden="true" />
                    {id === 'all' ? (
                      <span>
                        All<span className="library-full-label"> documents</span>
                      </span>
                    ) : (
                      label
                    )}
                  </button>
                ))}
              </nav>
              <div className="library-folders">
                <h2>Folders</h2>
                {folders.length ? (
                  folders.map((path) => (
                    <button
                      key={path}
                      aria-current={folder === path ? 'page' : undefined}
                      onClick={() => choose('all', path)}
                    >
                      <Folder size={16} aria-hidden="true" />
                      <span>{path}</span>
                    </button>
                  ))
                ) : (
                  <p>Use a document’s menu to move it into a folder.</p>
                )}
              </div>
              <Link className="library-examples" href="/studio/examples">
                Explore template examples ↗
              </Link>
            </aside>
          </StudioBinding>
          <StudioBinding name="documents-browser">
            {' '}
            <section className="library-main" id="library-main" aria-label="Document list">
              <div className="library-toolbar">
                <div>
                  <h1>{query.trim() ? 'Search results' : heading}</h1>
                  <span>
                    {shown.length} {shown.length === 1 ? 'document' : 'documents'}
                    {query.trim() &&
                      (view === 'archived' ? ' · in archive' : ' · across your library')}
                  </span>
                  {busy && <span role="status"> · Working…</span>}
                </div>
                {role === 'owner' && (
                  <Link href="/studio/themes" className="button outline">
                    Themes
                  </Link>
                )}
                <label>
                  <span className="sr-only">Sort documents</span>
                  <select value={sort} onChange={(e) => setSort(e.target.value)}>
                    <option value="modified">Last modified</option>
                    <option value="opened">Last opened</option>
                    <option value="name">Name</option>
                  </select>
                </label>
                <div className="library-view-switch" role="group" aria-label="Document view">
                  <button
                    aria-label="List view"
                    aria-pressed={display === 'list'}
                    onClick={() => {
                      setDisplay('list');
                      try {
                        localStorage.setItem('in-between:library-view', 'list');
                      } catch {}
                    }}
                  >
                    <List size={18} />
                    {display === 'palace' && <span>List</span>}
                  </button>
                  <button
                    aria-label="Grid view"
                    aria-pressed={display === 'grid'}
                    onClick={() => {
                      setDisplay('grid');
                      try {
                        localStorage.setItem('in-between:library-view', 'grid');
                      } catch {}
                    }}
                  >
                    <LayoutGrid size={18} />
                  </button>
                  <button
                    aria-label="Palace view"
                    aria-pressed={display === 'palace'}
                    onClick={() => setDisplay('palace')}
                  >
                    <DoorOpen size={18} />
                    <span>Palace</span>
                  </button>
                </div>
              </div>
              {error && (
                <div className="library-feedback" role="alert">
                  {error}
                  <button onClick={() => setTick((n) => n + 1)}>Refresh documents</button>
                </div>
              )}
              {notice && (
                <div className="library-feedback" role="status">
                  {notice.text}
                  {notice.undo && (
                    <button
                      disabled={busy}
                      onClick={() =>
                        void perform(async () => {
                          const doc = items.find((d) => d.id === notice.undo);
                          if (doc) await preference(doc, { archived: false });
                          setNotice({ text: 'Document restored to your library.' });
                        })
                      }
                    >
                      Undo
                    </button>
                  )}
                  <button aria-label="Dismiss message" onClick={() => setNotice(null)}>
                    <X size={16} />
                  </button>
                </div>
              )}
              <div className="library-content">
                {role === 'owner' &&
                  display !== 'palace' &&
                  view === 'all' &&
                  !folder &&
                  !query && (
                    <section className="library-template-start" aria-label="Start with a template">
                      <header>
                        <h2>Start with a template</h2>
                        <button
                          disabled={busy}
                          onClick={() => {
                            setGroup('Filled templates');
                            setGallery(true);
                          }}
                        >
                          All templates
                        </button>
                        <Link href="/studio/examples">Filled examples ↗</Link>
                      </header>
                      <div>
                        <button disabled={busy} onClick={() => void perform(() => create())}>
                          <Plus size={22} />
                          <strong>Blank note</strong>
                        </button>
                        {[
                          ['/personal-home', 'Personal homepage'],
                          ['/mixed-journal', 'Personal blog'],
                          ['/films', 'Film reviews'],
                          ['/music', 'Music reviews'],
                          ['/recipes', 'Recipe book'],
                          ['/palace', 'Memory palace'],
                        ].map(([path, name]) => (
                          <button
                            key={path}
                            disabled={busy}
                            onClick={() => void perform(() => createFromExample(path))}
                          >
                            {templateIcon(path)}
                            <strong>{name}</strong>
                            <small>Filled template</small>
                          </button>
                        ))}
                      </div>
                    </section>
                  )}
                {display === 'palace' ? (
                  <LibraryPalace
                    documents={shown}
                    siteId={palaceSite}
                    pageId={palacePage}
                    hall={palaceHall}
                    roomId={palaceRoom}
                    onNavigate={enterPalace}
                    onOpen={visited}
                  />
                ) : (
                  <>
                    {view === 'archived' && !query && (
                      <p className="library-explanation">
                        Archived documents are hidden from your main library. Their pages and
                        sharing settings are preserved.
                      </p>
                    )}
                    <ul className={'library-files ' + display + '-view'} aria-label="Documents">
                      {shown.map((doc) => (
                        <li key={doc.id}>
                          <article
                            className="library-file"
                            aria-label={doc.name}
                            data-document-id={doc.id}
                          >
                            <FileText className="library-file-icon" size={27} aria-hidden="true" />
                            <div className="library-file-name">
                              <Link href={openHref(doc)} onClick={() => visited(doc)}>
                                {doc.name}
                              </Link>
                              <small>
                                {doc.pageCount} {doc.pageCount === 1 ? 'page' : 'pages'}
                                {doc.access === 'viewer' && ' · View only'}
                                {doc.access === 'editor' && ' · Editor'}
                                {doc.folder && ' · ' + doc.folder}
                                <span className="library-inline-status">
                                  {' '}
                                  · {documentStatus(doc)}
                                </span>
                              </small>
                            </div>
                            <span
                              className={
                                'library-file-status ' +
                                (doc.visibility === 'public' ? 'is-published' : 'is-private')
                              }
                            >
                              {documentStatus(doc)}
                            </span>
                            <time
                              dateTime={
                                sort === 'opened' ? doc.openedAt || doc.updatedAt : doc.updatedAt
                              }
                              title={'Modified ' + date(doc.updatedAt)}
                            >
                              {date(
                                sort === 'opened' ? doc.openedAt || doc.updatedAt : doc.updatedAt,
                              )}
                            </time>
                            <button
                              className="library-star"
                              aria-label={(doc.starred ? 'Unstar ' : 'Star ') + doc.name}
                              aria-pressed={doc.starred}
                              disabled={busy}
                              onClick={() =>
                                void perform(() => preference(doc, { starred: !doc.starred }))
                              }
                            >
                              <Star size={18} fill={doc.starred ? 'currentColor' : 'none'} />
                            </button>
                            <ActionPopover label={'Actions for ' + doc.name}>
                              <Link href={openHref(doc)} onClick={() => visited(doc)}>
                                Open document
                              </Link>
                              {canEditDocument(doc) && (
                                <Link href={documentHref(doc, 'layout')}>Edit layout</Link>
                              )}
                              <button onClick={() => setSharing(doc.id)}>
                                {doc.access === 'owner' ? 'Share…' : 'Sharing details'}
                              </button>
                              {canEditDocument(doc) && (
                                <Link href={`/sites/${doc.id}${doc.resume.pagePath}`}>
                                  View saved document
                                </Link>
                              )}
                              {canEditDocument(doc) && doc.sourceCount > 0 && (
                                <Link href={'/studio/write?site=' + doc.id}>Edit entries</Link>
                              )}
                              {canEditDocument(doc) && (
                                <button
                                  disabled={busy}
                                  onClick={() => void perform(() => action(doc, 'rename'))}
                                >
                                  Rename…
                                </button>
                              )}
                              {role === 'owner' && (
                                <>
                                  <button
                                    disabled={busy}
                                    onClick={() => void perform(() => action(doc, 'copy'))}
                                  >
                                    Make a copy…
                                  </button>
                                  <button
                                    disabled={busy}
                                    onClick={() => void perform(() => action(doc, 'merge'))}
                                  >
                                    Merge another document…
                                  </button>
                                </>
                              )}
                              <button
                                disabled={busy}
                                onClick={() => {
                                  setMove(doc);
                                  setDestination(doc.folder);
                                }}
                              >
                                Move to folder…
                              </button>
                              <button
                                disabled={busy}
                                onClick={() =>
                                  void perform(async () => {
                                    await preference(doc, { archived: !doc.archived });
                                    setNotice({
                                      text: doc.archived
                                        ? 'Restored ' + doc.name
                                        : 'Archived ' + doc.name + '.',
                                      undo: doc.archived ? undefined : doc.id,
                                    });
                                  })
                                }
                              >
                                {doc.archived ? 'Restore to library' : 'Archive'}
                              </button>
                            </ActionPopover>
                          </article>
                        </li>
                      ))}
                    </ul>
                  </>
                )}
                {!shown.length && display !== 'palace' && (
                  <section className="library-empty">
                    <FileText size={40} aria-hidden="true" />
                    <h2>
                      {query
                        ? 'No matching documents'
                        : view === 'recent'
                          ? 'Your recent work appears here'
                          : view === 'starred'
                            ? 'Keep favourites close'
                            : view === 'archived'
                              ? 'No archived documents'
                              : 'A place for your work'}
                    </h2>
                    <p>
                      {query
                        ? 'Try another name or clear the search.'
                        : view === 'recent'
                          ? 'Open a document to add it to your recent work.'
                          : view === 'starred'
                            ? 'Star a document from its row or menu.'
                            : 'Changes save automatically. Use Share to give others access.'}
                    </p>
                    {query ? (
                      <button onClick={() => setQuery('')}>Clear search</button>
                    ) : (
                      role === 'owner' &&
                      view === 'all' && (
                        <button
                          className="button gold"
                          disabled={busy}
                          onClick={() => void perform(() => create())}
                        >
                          Create a blank note
                        </button>
                      )
                    )}
                  </section>
                )}
              </div>
            </section>
          </StudioBinding>{' '}
        </StudioSurface>
      ) : (
        <>
          {' '}
          {libraryHeader}
          <section className="library-access" aria-label="Document access">
            {status === 'loading' ? (
              <p role="status">Opening your documents…</p>
            ) : status === 'error' ? (
              <>
                <h1>Documents couldn’t be loaded</h1>
                <p role="alert">{error}</p>
                <button
                  onClick={() => {
                    setStatus('loading');
                    setTick((n) => n + 1);
                  }}
                >
                  Try again
                </button>
              </>
            ) : (
              <section className="panel form-grid">
                <h1>Sign in to your documents</h1>
                <p>
                  <Link href="/studio/account">Use your account or invitation ↗</Link>
                </p>
                <form
                  className="form-grid"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void perform(async () => {
                      await request('auth/login', {
                        method: 'POST',
                        headers: { 'content-type': 'application/json' },
                        body: JSON.stringify({ key }),
                      });
                      setKey('');
                      setStatus('loading');
                      setTick((n) => n + 1);
                    });
                  }}
                >
                  <label>
                    Publishing key
                    <input
                      type="password"
                      autoComplete="current-password"
                      required
                      value={key}
                      onChange={(e) => setKey(e.target.value)}
                    />
                  </label>
                  <button className="button gold" disabled={busy}>
                    Sign in
                  </button>
                </form>
                {error && <p role="alert">{error}</p>}
              </section>
            )}
          </section>
        </>
      )}
      {gallery && (
        <EditorDialog
          label="Choose a starting point"
          close={() => {
            if (!busy) setGallery(false);
          }}
        >
          <header className="dialog-toolbar">
            <h2>Start with a note or a website</h2>
            <button disabled={busy} onClick={() => setGallery(false)}>
              Close templates
            </button>
          </header>
          <div className="editor-body">
            {busy && <p role="status">Creating your private document…</p>}
            {error && <p role="alert">{error}</p>}
            <nav className="library-template-groups" aria-label="Template categories">
              {[
                'Filled templates',
                'Personal space',
                'Reviews & interests',
                'Community',
                'Workspaces',
                'Experiments',
              ].map((g) => (
                <button key={g} aria-pressed={group === g} onClick={() => setGroup(g)}>
                  {g}
                </button>
              ))}
            </nav>
            {group === 'Filled templates' && (
              <label>
                Find a filled template
                <input
                  type="search"
                  value={templateQuery}
                  onChange={(e) => setTemplateQuery(e.target.value)}
                  placeholder="Shop, music, spreadsheet…"
                />
              </label>
            )}
            <div className="library-template-grid">
              {group === 'Filled templates' &&
                examplePages
                  .filter((example) =>
                    example.join(' ').toLowerCase().includes(templateQuery.trim().toLowerCase()),
                  )
                  .map(([path, title, description]) => (
                    <button
                      key={path}
                      disabled={busy}
                      onClick={() => void perform(() => createFromExample('/' + path))}
                    >
                      <strong>{title}</strong>
                      <span>{description}</span>
                      <small>Private copy · opens in Content</small>
                    </button>
                  ))}
              {group === 'Personal space' && (
                <>
                  <button disabled={busy} onClick={() => void perform(() => create())}>
                    <FileText size={25} />
                    <strong>Blank note</strong>
                    <span>Start writing immediately.</span>
                  </button>
                  <button disabled={busy} onClick={() => void perform(() => create('', true))}>
                    <LayoutGrid size={25} />
                    <strong>Blank website</strong>
                    <span>Arrange a layout, then add your content.</span>
                  </button>
                </>
              )}
              {blogKits
                .filter((k) => templateGroup(k.id) === group)
                .map((kit) => (
                  <button
                    key={kit.id}
                    disabled={busy}
                    onClick={() => void perform(() => create(kit.id, true))}
                  >
                    <LayoutGrid size={25} />
                    <strong>{kit.name.split(' · ')[0]}</strong>
                    <span>
                      {kit.name.split(' · ')[1] || 'A ready-made starting point you can customise.'}
                    </span>
                  </button>
                ))}
            </div>
          </div>
        </EditorDialog>
      )}
      {move && (
        <EditorDialog
          compact
          label="Move to folder"
          close={() => {
            if (!busy) setMove(null);
          }}
        >
          <header className="dialog-toolbar">
            <h2>Move {move.name}</h2>
            <button disabled={busy} onClick={() => setMove(null)}>
              Close folder dialog
            </button>
          </header>
          <form
            className="editor-body form-grid"
            onSubmit={(e) => {
              e.preventDefault();
              void perform(async () => {
                await preference(move, { folder: destination.trim() });
                setMove(null);
                setNotice({ text: 'Document moved.' });
              });
            }}
          >
            <label>
              Folder
              <input
                autoFocus
                list="library-folders"
                maxLength={100}
                value={destination}
                onChange={(e) => setDestination(e.target.value)}
                placeholder="Choose or name a folder"
              />
            </label>
            <datalist id="library-folders">
              {folders.map((f) => (
                <option key={f} value={f} />
              ))}
            </datalist>
            <small>
              Leave blank to remove it from a folder. Folders are private to your account.
            </small>
            {error && <p role="alert">{error}</p>}
            <button className="button gold" disabled={busy}>
              Move document
            </button>
          </form>
        </EditorDialog>
      )}
      {sharing && (
        <DocumentSharing
          id={sharing}
          onClose={() => setSharing('')}
          onVisibility={(visibility) =>
            setItems((all) => all.map((d) => (d.id === sharing ? { ...d, visibility } : d)))
          }
        />
      )}
      {file && (
        <DocumentActions
          key={file.operation + file.record.id}
          initialOperation={file.operation}
          current={file.record}
          documents={file.documents}
          onDismiss={() => setFile(null)}
          onOpen={(saved, operation) => {
            setFile(null);
            setTick((n) => n + 1);
            if (operation === 'rename')
              setNotice({ text: 'Document renamed. Shared links keep working.' });
            else {
              remember(saved.id);
              router.push(
                documentHref({
                  id: saved.id,
                  resume: { pagePath: '/', mode: operation === 'merge' ? 'pages' : 'content' },
                }),
              );
            }
          }}
        />
      )}
    </div>
  );
}
