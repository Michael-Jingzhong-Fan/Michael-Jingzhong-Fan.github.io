'use client';
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import Link from 'next/link';
import { useUnsavedChanges } from './workspace-context';
import { EditorDialog } from './editor-dialog';
import { ActionPopover } from './action-popover';
import { useRevealEditor } from './use-reveal-editor';
import Markdown from 'react-markdown';
import { z } from 'zod';
import { request, download } from '@/lib/api';
import { appRecord, resourceSchema, type AppRecord, type Resource } from '@/lib/records';
import { saveRecord, deleteRecord } from '@/lib/record-client';
import {
  editorSyntaxes,
  fileInput,
  fileTree,
  moveFileTab,
  projectSession,
  starterFiles,
  afterFileSaved,
  type ProjectDraft,
  type FileNode,
} from '@/lib/project-files';
import { TextEditor } from './text-editor';
type EditorSyntax = (typeof editorSyntaxes)[number];
import { SplitPane, WindowFrame } from './workspace-panels';
const pageSchema = z.object({
  resource: resourceSchema,
  records: z.array(appRecord),
  total: z.number(),
  canCreate: z.boolean(),
});
const profile = z.object({ id: z.uuid().nullable(), role: z.string() });
type Drafts = Record<string, ProjectDraft>;
function fromFile(f: AppRecord): ProjectDraft {
  return {
    id: f.id,
    baseRevision: f.revision,
    path: String(f.values.path),
    body: f.body,
    syntax: f.values.syntax as EditorSyntax,
  };
}
function changed(file: AppRecord, draft: ProjectDraft | undefined) {
  return (
    !!draft &&
    (draft.path !== file.values.path ||
      draft.body !== file.body ||
      draft.syntax !== file.values.syntax)
  );
}
function downloadFile(path: string, body: string) {
  const url = URL.createObjectURL(new Blob([body], { type: 'text/plain;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = path.split('/').at(-1) || 'file.txt';
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function FileTree({
  nodes,
  active,
  open,
}: {
  nodes: FileNode[];
  active: string | null;
  open: (id: string) => void;
}) {
  return (
    <ul className="project-tree">
      {nodes.map((n) => (
        <li key={n.path}>
          {n.file ? (
            <button
              type="button"
              aria-current={active === n.file.id ? 'page' : undefined}
              onClick={() => open(n.file!.id)}
            >
              {n.name}
            </button>
          ) : (
            <details open>
              <summary>{n.name}</summary>
              <FileTree nodes={n.children} active={active} open={open} />
            </details>
          )}
        </li>
      ))}
    </ul>
  );
}
function QuickOpen({
  files,
  onOpen,
  onClose,
}: {
  files: AppRecord[];
  onOpen: (id: string) => void;
  onClose: () => void;
}) {
  const [query, setQuery] = useState('');
  const matches = files.filter((f) =>
    String(f.values.path).toLowerCase().includes(query.toLowerCase()),
  );
  const results = useRef<HTMLUListElement>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  function choose(id: string) {
    onOpen(id);
    onClose();
  }
  return (
    <EditorDialog compact label="Quick open file" close={onClose}>
      <div className="editor-dialog-form">
        <header className="editor-toolbar">
          <h3>Find a file</h3>
          <button type="button" onClick={onClose}>
            Close quick open
          </button>
        </header>
        <div className="editor-body">
          <label>
            Find a file
            <input
              ref={searchInput}
              autoFocus
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  if (matches[0]) choose(matches[0].id);
                }
                if (e.key === 'ArrowDown') {
                  e.preventDefault();
                  results.current?.querySelector('button')?.focus();
                }
              }}
            />
          </label>
          <ul
            ref={results}
            onKeyDown={(event) => {
              if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
              event.preventDefault();
              event.stopPropagation();
              const buttons = Array.from(event.currentTarget.querySelectorAll('button'));
              const at = buttons.indexOf(
                event.currentTarget.ownerDocument.activeElement as HTMLButtonElement,
              );
              const next =
                event.key === 'Home'
                  ? 0
                  : event.key === 'End'
                    ? buttons.length - 1
                    : event.key === 'ArrowDown'
                      ? Math.min(buttons.length - 1, at + 1)
                      : at - 1;
              if (next < 0) searchInput.current?.focus();
              else buttons[next]?.focus();
            }}
          >
            {matches.map((f) => (
              <li key={f.id}>
                <button type="button" onClick={() => choose(f.id)}>
                  {String(f.values.path)}
                </button>
              </li>
            ))}
          </ul>
          {!matches.length && <p>No files match this search.</p>}
        </div>
      </div>
    </EditorDialog>
  );
}

export function EditorWorkspace(props: {
  siteId: string;
  resourceId?: string;
  instanceId: string;
  title?: string;
  wrap?: boolean;
}) {
  return (
    <ProjectWorkspace
      key={props.siteId + ':' + props.resourceId + ':' + props.instanceId}
      {...props}
    />
  );
}
function ProjectWorkspace({
  siteId,
  resourceId,
  instanceId,
  title = 'Text workspace',
  wrap: initialWrap = true,
}: {
  siteId: string;
  resourceId?: string;
  instanceId: string;
  title?: string;
  wrap?: boolean;
}) {
  const api = `admin/sites/${siteId}/resources/${resourceId}`,
    read = `sites/${siteId}/resources/${resourceId}`;
  const [files, setFiles] = useState<AppRecord[]>([]),
    [resource, setResource] = useState<Resource | null>(null),
    [canCreate, setCanCreate] = useState(false),
    [storageKey, setStorageKey] = useState(''),
    [ready, setReady] = useState(false),
    [recoveryBlocked, setRecoveryBlocked] = useState(false),
    [drafts, setDrafts] = useState<Drafts>({}),
    [groups, setGroups] = useState<string[][]>([[]]),
    [active, setActive] = useState<(string | null)[]>([null]),
    [focused, setFocused] = useState(0),
    [error, setError] = useState(''),
    [storageError, setStorageError] = useState(''),
    [notice, setNotice] = useState(''),
    [busy, setBusy] = useState(false),
    [query, setQuery] = useState(''),
    [quick, setQuick] = useState(false),
    [explorer, setExplorer] = useState(true),
    [output, setOutput] = useState(false),
    [wrap, setWrap] = useState(initialWrap),
    [direction, setDirection] = useState<'horizontal' | 'vertical'>('horizontal'),
    [form, setForm] = useState<null | { path: string; rename: string | null }>(null),
    [preview, setPreview] = useState(false),
    [menu, setMenu] = useState<{ id: string; group: number; x: number; y: number } | null>(null),
    [events, setEvents] = useState<string[]>([]);
  const dirty = files.filter((f) => changed(f, drafts[f.id])),
    orphans = Object.values(drafts).filter((d) => !files.some((f) => f.id === d.id));
  const fileImport = useRef<HTMLInputElement>(null);
  const formRef = useRevealEditor<HTMLFormElement>(form ? form.rename || 'new' : '');
  const errorRef = useRevealEditor<HTMLParagraphElement>(error, false);
  const id = useId();
  const load = useCallback(
    async (signal?: AbortSignal) => {
      const first = pageSchema.parse(await request(read + '/files', { signal }));
      if (!first.resource.project) throw Error('Connect a project-file source in Configure.');
      const loaded = first.records;
      if (!signal?.aborted) {
        setResource(first.resource);
        setFiles(loaded);
        setCanCreate(first.canCreate);
        return loaded;
      }
      return [];
    },
    [read],
  );
  useEffect(() => {
    if (!resourceId) return;
    const c = new AbortController();
    void (async () => {
      try {
        const who = profile.parse(await request('accounts/me', { signal: c.signal })),
          loaded = await load(c.signal);
        if (c.signal.aborted) return;
        const key = `in-between:project:${siteId}:${resourceId}:${instanceId}:${who.id || 'legacy-owner'}`;
        setStorageKey(key);
        try {
          const raw = localStorage.getItem(key);
          if (raw) {
            const data = projectSession.parse(JSON.parse(raw));
            setDrafts(Object.fromEntries(data.drafts.map((d) => [d.id, d])));
            setGroups(data.groups.map((g) => g.filter((f) => loaded.some((v) => v.id === f))));
            setActive(
              data.active.map((f, i) =>
                f && data.groups[i]?.includes(f) && loaded.some((v) => v.id === f) ? f : null,
              ),
            );
          } else if (loaded[0]) {
            setGroups([[loaded[0].id]]);
            setActive([loaded[0].id]);
          }
        } catch {
          setRecoveryBlocked(true);
          setStorageError(
            'Browser recovery is unavailable or invalid. Export your files before leaving.',
          );
        }
        setReady(true);
      } catch (e) {
        if (!c.signal.aborted) setError((e as Error).message);
      }
    })();
    return () => c.abort();
  }, [resourceId, siteId, instanceId, load]);
  useEffect(() => {
    if (!ready || !storageKey || recoveryBlocked) return;
    const timer = setTimeout(() => {
      try {
        const data = projectSession.parse({ drafts: Object.values(drafts), groups, active });
        localStorage.setItem(storageKey, JSON.stringify(data));
      } catch {
        setStorageError(
          'Browser recovery could not be saved. Keep this page open and download unsaved files.',
        );
      }
    }, 400);
    return () => clearTimeout(timer);
  }, [drafts, groups, active, ready, storageKey, recoveryBlocked]);
  useUnsavedChanges(!!dirty.length || !!orphans.length, busy);
  useEffect(() => {
    if (!menu) return;
    const close = () => setMenu(null);
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };
    window.addEventListener('click', close);
    window.addEventListener('keydown', key);
    return () => {
      window.removeEventListener('click', close);
      window.removeEventListener('keydown', key);
    };
  }, [menu]);
  function report(text: string) {
    setNotice(text);
    setEvents((v) => [text, ...v].slice(0, 30));
  }
  function open(file: string, group = focused) {
    setGroups((g) => g.map((v, i) => (i === group && !v.includes(file) ? [...v, file] : v)));
    setActive((v) => v.map((f, i) => (i === group ? file : f)));
    setFocused(group);
  }
  function edit(file: AppRecord, patch: Partial<ProjectDraft>) {
    setDrafts((old) => ({ ...old, [file.id]: { ...(old[file.id] || fromFile(file)), ...patch } }));
  }
  function close(file: string, group: number) {
    setGroups((g) => g.map((v, i) => (i === group ? v.filter((f) => f !== file) : v)));
    setActive((a) =>
      a.map((f, i) =>
        i === group && f === file ? groups[group].find((x) => x !== file) || null : f,
      ),
    );
  }
  function move(file: string, group: number, before?: string) {
    setGroups((g) => moveFileTab(g, file, group, before));
    setActive((a) =>
      a.map((v, i) =>
        i === group ? file : v === file ? groups[i].find((f) => f !== file) || null : v,
      ),
    );
    setFocused(group);
  }
  async function perform(fn: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await fn();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  function applySaved(fileId: string, saved: AppRecord, sent: ProjectDraft, renameFrom?: string) {
    setFiles((old) => old.map((f) => (f.id === fileId ? saved : f)));
    setDrafts((old) => {
      const next = { ...old };
      const latest = afterFileSaved(old[fileId], sent, saved.revision, renameFrom);
      if (latest) next[fileId] = latest;
      else delete next[fileId];
      return next;
    });
  }
  async function save(file: AppRecord) {
    const draft = drafts[file.id];
    if (!draft || !changed(file, draft)) return;
    const saved = appRecord.parse(
      await saveRecord(api, fileInput(draft.path, draft.body, draft.syntax), {
        ...file,
        revision: draft.baseRevision,
      }),
    );
    applySaved(file.id, saved, draft);
    report('Saved ' + String(saved.values.path));
  }
  const selected = files.find((f) => f.id === active[focused]);
  const editable = !!selected?.canEdit;
  async function reloadSelected() {
    if (!selected) return;
    if (
      changed(selected, drafts[selected.id]) &&
      !window.confirm('Discard this file’s local changes and reload its saved version?')
    )
      return;
    const snapshot = drafts[selected.id];
    await load();
    setDrafts((old) => {
      const next = { ...old };
      if (JSON.stringify(old[selected.id]) === JSON.stringify(snapshot)) delete next[selected.id];
      return next;
    });
    report('Reloaded saved file');
  }
  function menuActions(file: AppRecord, group: number) {
    return (
      <>
        <button role="menuitem" type="button" onClick={() => close(file.id, group)}>
          Close tab
        </button>
        <button
          role="menuitem"
          type="button"
          disabled={groups.length < 2}
          onClick={() => move(file.id, group === 0 ? 1 : 0)}
        >
          Move to other editor
        </button>
        <button
          role="menuitem"
          type="button"
          disabled={!file.canEdit}
          onClick={() =>
            setForm({ path: drafts[file.id]?.path || String(file.values.path), rename: file.id })
          }
        >
          Rename file
        </button>
        <button
          role="menuitem"
          type="button"
          onClick={() =>
            downloadFile(
              drafts[file.id]?.path || String(file.values.path),
              drafts[file.id]?.body ?? file.body,
            )
          }
        >
          Download file
        </button>
      </>
    );
  }
  const explorerNode = (
    <WindowFrame title="Explorer">
      <label>
        Search files and content
        <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} />
      </label>
      <FileTree
        nodes={fileTree(
          files.filter((f) =>
            [String(f.values.path), drafts[f.id]?.body ?? f.body]
              .join('\n')
              .toLowerCase()
              .includes(query.toLowerCase()),
          ),
        )}
        active={active[focused]}
        open={open}
      />
    </WindowFrame>
  );
  const editorGroup = (group: number) => (
    <div
      className="editor-group"
      onFocusCapture={() => setFocused(group)}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('application/x-in-between-file')) e.preventDefault();
      }}
      onDrop={(e) => {
        const file = e.dataTransfer.getData('application/x-in-between-file');
        if (files.some((f) => f.id === file)) {
          e.preventDefault();
          move(file, group);
        }
      }}
    >
      <div
        className="file-tabs"
        role="tablist"
        aria-label={`Editor ${group + 1} files`}
        onKeyDown={(e) => {
          if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key) || !groups[group].length)
            return;
          e.preventDefault();
          const at = groups[group].indexOf(active[group] || ''),
            next =
              e.key === 'Home'
                ? 0
                : e.key === 'End'
                  ? groups[group].length - 1
                  : (at + (e.key === 'ArrowRight' ? 1 : -1) + groups[group].length) %
                    groups[group].length;
          open(groups[group][next], group);
          document.getElementById(`${id}-${group}-${groups[group][next]}`)?.focus();
        }}
      >
        {groups[group].map((file) => {
          const f = files.find((f) => f.id === file);
          if (!f) return null;
          return (
            <div
              key={file}
              className="file-tab"
              draggable
              onDragStart={(e) => e.dataTransfer.setData('application/x-in-between-file', file)}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                e.stopPropagation();
                const moved = e.dataTransfer.getData('application/x-in-between-file');
                if (files.some((f) => f.id === moved)) move(moved, group, file);
              }}
              onContextMenu={(e) => {
                e.preventDefault();
                setMenu({
                  id: file,
                  group,
                  x: Math.min(e.clientX, innerWidth - 230),
                  y: Math.min(e.clientY, innerHeight - 240),
                });
              }}
            >
              <button
                type="button"
                role="tab"
                id={`${id}-${group}-${file}`}
                aria-selected={active[group] === file}
                aria-controls={`${id}-pane-${group}`}
                tabIndex={active[group] === file ? 0 : -1}
                onClick={() => open(file, group)}
              >
                {drafts[file]?.path.split('/').at(-1) || f.title}
                {changed(f, drafts[file]) ? ' ●' : ''}
              </button>
              <button
                type="button"
                aria-label={'Close tab ' + f.title}
                onClick={() => close(file, group)}
              >
                ×
              </button>
            </div>
          );
        })}
      </div>
      <div role="tabpanel" id={`${id}-pane-${group}`} aria-label={`Editor ${group + 1}`}>
        {(() => {
          const file = files.find((f) => f.id === active[group]);
          if (!file) return <p className="empty-editor">Open a file, or drop a tab here.</p>;
          const draft = drafts[file.id] || fromFile(file);
          return (
            <>
              <div className="file-path">{draft.path}</div>
              <label>
                Syntax
                <select
                  value={draft.syntax}
                  disabled={!file.canEdit}
                  onChange={(e) => edit(file, { syntax: e.target.value as EditorSyntax })}
                >
                  {editorSyntaxes.map((s) => (
                    <option key={s}>{s}</option>
                  ))}
                </select>
              </label>
              <div hidden={preview && draft.syntax === 'markdown'}>
                <TextEditor
                  fileKey={file.id}
                  value={draft.body}
                  onChange={(body) => edit(file, { body })}
                  onSave={() => void perform(() => save(file))}
                  syntax={draft.syntax}
                  readOnly={!file.canEdit}
                  wrap={wrap}
                  label={`Edit ${draft.path} in editor ${group + 1}`}
                />
              </div>
              {preview && draft.syntax === 'markdown' && (
                <article className="article-content writing-preview">
                  <Markdown components={{ img: ({ alt }) => <span>{alt || 'Image'}</span> }}>
                    {draft.body}
                  </Markdown>
                </article>
              )}
            </>
          );
        })()}
      </div>
    </div>
  );
  if (!resourceId)
    return (
      <section className="container panel">
        <h2>{title}</h2>
        <p>Connect a project-file source in Configure.</p>
      </section>
    );
  return (
    <section
      className="container ide-workspace panel"
      aria-label={title || 'Text workspace'}
      aria-busy={busy}
      onKeyDown={(e) => {
        if (
          e.defaultPrevented ||
          e.altKey ||
          e.nativeEvent.isComposing ||
          (e.target as HTMLElement).closest('dialog')
        )
          return;
        if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'p') {
          e.preventDefault();
          e.stopPropagation();
          if (!e.repeat) setQuick(true);
        }
        if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 's') {
          e.preventDefault();
          e.stopPropagation();
          if (e.repeat || busy) return;
          void perform(async () => {
            for (const f of dirty) await save(f);
          });
        }
      }}
    >
      <header>
        <div className="eyebrow">Editing workspace</div>
        <h2>{title || resource?.name}</h2>
        <p>
          Files are private to this workspace’s invited accounts. Saving updates live project data;
          text is never executed.
        </p>
      </header>
      {error && (
        <p role="alert" ref={errorRef}>
          {error} {!ready && <Link href="/studio/account">Sign in</Link>}
        </p>
      )}
      {storageError && (
        <p role="alert">
          {storageError}
          {recoveryBlocked && (
            <>
              <button
                type="button"
                onClick={() => {
                  try {
                    downloadFile('browser-recovery.txt', localStorage.getItem(storageKey) || '');
                  } catch {
                    setStorageError(
                      'This browser does not allow recovery storage access. Download individual unsaved files.',
                    );
                  }
                }}
              >
                Download browser recovery
              </button>
              <button
                type="button"
                onClick={() => {
                  if (
                    window.confirm(
                      'Remove the invalid browser recovery copy? Download it first if you need to keep it. Your saved project files are unchanged.',
                    )
                  ) {
                    try {
                      localStorage.removeItem(storageKey);
                      setRecoveryBlocked(false);
                      setStorageError('');
                    } catch {
                      setStorageError('Browser storage is unavailable.');
                    }
                  }
                }}
              >
                Reset browser recovery
              </button>
            </>
          )}
        </p>
      )}
      {notice && (
        <p role="status" aria-label="File operation">
          {notice}
        </p>
      )}
      {ready && (
        <>
          <div className="workspace-toolbar">
            <button
              type="button"
              disabled={busy || !canCreate}
              onClick={() => setForm({ path: '', rename: null })}
            >
              New file
            </button>
            <input
              hidden
              ref={fileImport}
              aria-label="Import text files"
              type="file"
              multiple
              disabled={busy || !canCreate}
              accept=".txt,.md,.json,.ts,.tsx,.js,.jsx,.css,.html,.py,.rs,.sh,.yml,.toml"
              onChange={(e) => {
                const selected = Array.from(e.target.files || []);
                e.target.value = '';
                if (!selected.length) return;
                void perform(async () => {
                  if (selected.length > 10 || selected.some((f) => f.size > 80000))
                    throw Error(
                      'Import up to 10 text files, each at most 80 KB and 20,000 characters.',
                    );
                  const records = await Promise.all(
                    selected.map(async (f) =>
                      fileInput(f.webkitRelativePath || f.name, await f.text()),
                    ),
                  );
                  await request(api + '/import', {
                    method: 'POST',
                    headers: { 'content-type': 'application/json' },
                    body: JSON.stringify({ records }),
                  });
                  await load();
                  report('Imported ' + records.length + ' files. Existing files were preserved.');
                });
              }}
            />

            <button type="button" onClick={() => setQuick(true)}>
              Quick open
            </button>
            <button
              type="button"
              disabled={busy || !editable || !selected || !changed(selected, drafts[selected.id])}
              onClick={() => void perform(() => save(selected!))}
            >
              Save file
            </button>
            <button
              type="button"
              disabled={busy || !dirty.some((f) => f.canEdit)}
              onClick={() =>
                void perform(async () => {
                  for (const f of dirty.filter((f) => f.canEdit)) await save(f);
                })
              }
            >
              Save all
            </button>
            <ActionPopover
              label="File actions"
              triggerContent="File actions"
              className="project-file-actions"
            >
              <button
                type="button"
                disabled={busy || !canCreate}
                onClick={() => fileImport.current?.click()}
              >
                Import text files…
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  void perform(async () => {
                    await load();
                    report('Saved files refreshed; local drafts retained.');
                  })
                }
              >
                Refresh files
              </button>
              <button
                type="button"
                disabled={!selected || busy}
                onClick={() => void perform(reloadSelected)}
              >
                Reload saved file
              </button>
              <button
                type="button"
                disabled={!editable || busy}
                onClick={() =>
                  selected &&
                  setForm({
                    path: drafts[selected.id]?.path || String(selected.values.path),
                    rename: selected.id,
                  })
                }
              >
                Rename file
              </button>
              <button
                type="button"
                disabled={!selected}
                onClick={() =>
                  selected &&
                  downloadFile(
                    drafts[selected.id]?.path || String(selected.values.path),
                    drafts[selected.id]?.body ?? selected.body,
                  )
                }
              >
                Download file
              </button>
              <button
                type="button"
                onClick={() =>
                  download((resource?.name || 'project') + '.json', {
                    format: 'in-between-files',
                    version: 1,
                    files: files.map((f) =>
                      fileInput(
                        drafts[f.id]?.path || String(f.values.path),
                        drafts[f.id]?.body ?? f.body,
                        drafts[f.id]?.syntax || String(f.values.syntax),
                      ),
                    ),
                  })
                }
              >
                Export files
              </button>
            </ActionPopover>
          </div>
          <details className="workspace-layout-controls">
            <summary>Arrange workspace</summary>
            <div className="actions">
              <button type="button" aria-pressed={explorer} onClick={() => setExplorer((v) => !v)}>
                Explorer
              </button>
              <button type="button" aria-pressed={output} onClick={() => setOutput((v) => !v)}>
                Activity panel
              </button>
              <button
                type="button"
                disabled={groups.length === 2}
                onClick={() => {
                  setGroups((g) => [g[0], active[0] ? [active[0]] : []]);
                  setActive((a) => [a[0], a[0]]);
                }}
              >
                Split editor
              </button>
              <button
                type="button"
                disabled={groups.length === 1}
                onClick={() => {
                  setGroups((g) => [[...new Set(g.flat())]]);
                  setActive((a) => [a[0] || a[1]]);
                  setFocused(0);
                }}
              >
                Close split
              </button>
              <label>
                Editor arrangement
                <select
                  value={direction}
                  onChange={(e) => setDirection(e.target.value as 'horizontal' | 'vertical')}
                >
                  <option value="horizontal">Side by side</option>
                  <option value="vertical">Stacked</option>
                </select>
              </label>
              <label>
                <input type="checkbox" checked={wrap} onChange={(e) => setWrap(e.target.checked)} />
                Wrap long lines
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={preview}
                  onChange={(e) => setPreview(e.target.checked)}
                />
                Preview Markdown
              </label>
              {selected && groups.length === 2 && (
                <button type="button" onClick={() => move(selected.id, focused === 0 ? 1 : 0)}>
                  Move tab to other editor
                </button>
              )}
              {selected && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      const g = [...groups[focused]],
                        at = g.indexOf(selected.id);
                      if (at > 0) {
                        [g[at - 1], g[at]] = [g[at], g[at - 1]];
                        setGroups((old) => old.map((v, i) => (i === focused ? g : v)));
                      }
                    }}
                  >
                    Move tab left
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const g = [...groups[focused]],
                        at = g.indexOf(selected.id);
                      if (at >= 0 && at < g.length - 1) {
                        [g[at + 1], g[at]] = [g[at], g[at + 1]];
                        setGroups((old) => old.map((v, i) => (i === focused ? g : v)));
                      }
                    }}
                  >
                    Move tab right
                  </button>
                </>
              )}
            </div>
          </details>
          {form && (
            <form
              ref={formRef}
              className="file-create-form"
              onSubmit={(e) => {
                e.preventDefault();
                void perform(async () => {
                  const old = files.find((f) => f.id === form.rename),
                    draft = old ? drafts[old.id] || fromFile(old) : null;
                  const input = fileInput(form.path, draft?.body || '', draft?.syntax);
                  const saved = appRecord.parse(
                    await saveRecord(api, input, old && { ...old, revision: draft!.baseRevision }),
                  );
                  if (old) applySaved(old.id, saved, { ...draft!, path: form.path }, draft!.path);
                  else setFiles((prev) => [...prev, saved]);
                  open(saved.id);
                  setForm(null);
                  report((old ? 'Renamed ' : 'Created ') + String(saved.values.path));
                });
              }}
            >
              <label>
                File path
                <input
                  autoFocus
                  required
                  maxLength={200}
                  value={form.path}
                  placeholder="src/new-file.ts"
                  onChange={(e) => setForm({ ...form, path: e.target.value })}
                />
              </label>
              <button type="submit" disabled={busy}>
                {form.rename ? 'Save filename' : 'Create file'}
              </button>
              <button type="button" onClick={() => setForm(null)}>
                Cancel file action
              </button>
            </form>
          )}
          {!files.length && (
            <p>
              No files yet.{' '}
              <button
                type="button"
                disabled={busy || !canCreate}
                onClick={() =>
                  void perform(async () => {
                    await request(api + '/import', {
                      method: 'POST',
                      headers: { 'content-type': 'application/json' },
                      body: JSON.stringify({ records: starterFiles }),
                    });
                    const loaded = await load();
                    if (loaded[0]) open(loaded[0].id);
                    report('Starter files added.');
                  })
                }
              >
                Add starter files
              </button>
            </p>
          )}
          {explorer ? (
            <SplitPane initial={23}>
              {[
                explorerNode,
                groups.length === 2 ? (
                  <SplitPane direction={direction}>{[editorGroup(0), editorGroup(1)]}</SplitPane>
                ) : (
                  editorGroup(0)
                ),
              ]}
            </SplitPane>
          ) : groups.length === 2 ? (
            <SplitPane direction={direction}>{[editorGroup(0), editorGroup(1)]}</SplitPane>
          ) : (
            editorGroup(0)
          )}
          {output && (
            <WindowFrame title="Activity">
              <ol>
                {events.map((e, i) => (
                  <li key={i}>{e}</li>
                ))}
              </ol>
              <p>This panel reports file operations. It is not a terminal.</p>
            </WindowFrame>
          )}
          <footer className="workspace-status">
            {files.length} files · {dirty.length} unsaved · {groups.length} editor{' '}
            {groups.length === 1 ? 'group' : 'groups'}
            {selected && (
              <button
                type="button"
                disabled={busy || !editable}
                onClick={() => {
                  if (window.confirm('Delete the saved file and discard its local draft?'))
                    void perform(async () => {
                      await deleteRecord(api, selected);
                      setFiles((f) => f.filter((v) => v.id !== selected.id));
                      setDrafts((old) => {
                        const next = { ...old };
                        if (
                          JSON.stringify(old[selected.id]) === JSON.stringify(drafts[selected.id])
                        )
                          delete next[selected.id];
                        return next;
                      });
                      setGroups((g) => g.map((v) => v.filter((f) => f !== selected.id)));
                      setActive((a) => a.map((v) => (v === selected.id ? null : v)));
                      report('File deleted.');
                    });
                }}
              >
                Delete file
              </button>
            )}
          </footer>
          {orphans.length > 0 && (
            <details>
              <summary>Recovered drafts for missing files</summary>
              {orphans.map((d) => (
                <div key={d.id}>
                  {d.path}
                  <button type="button" onClick={() => downloadFile(d.path, d.body)}>
                    Download recovered draft
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (window.confirm('Discard this recovered draft?'))
                        setDrafts((old) => {
                          const next = { ...old };
                          delete next[d.id];
                          return next;
                        });
                    }}
                  >
                    Discard recovered draft
                  </button>
                </div>
              ))}
            </details>
          )}
          {quick && <QuickOpen files={files} onOpen={open} onClose={() => setQuick(false)} />}
          {menu && files.some((f) => f.id === menu.id) && (
            <div
              className="project-context-menu panel"
              role="menu"
              aria-label="File tab actions"
              style={{
                position: 'fixed',
                left: Math.max(0, menu.x),
                top: Math.max(0, menu.y),
                zIndex: 100,
              }}
            >
              {menuActions(
                files.find((f) => f.id === menu.id)!,
                menu.group,
              )}
            </div>
          )}
        </>
      )}
    </section>
  );
}
