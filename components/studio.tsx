'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { z } from 'zod';
import Markdown from 'react-markdown';
import Link from 'next/link';
import { ApiError, request, mutate, download } from '@/lib/api';
import {
  entryInput,
  fullEntrySchema,
  memoryInput,
  memorySchema,
  categories,
  memoryCategories,
  artworks,
  mediaUrl,
  type FullEntry,
  type Memory,
} from '@/lib/contracts';
import { AnnouncementComposer, OwnerNotifications } from './notifications';
import { IntegrationInbox } from './integration-inbox';
import { useRevealEditor } from './use-reveal-editor';
type Kind = 'entries' | 'keepsakes';
type Item = FullEntry | Memory;
const identity = (item: Item) => ('slug' in item ? item.slug : item.id);
function blank(kind: Kind): Record<string, unknown> {
  const common = { title: '', art: 'architecture', sample: false, status: 'draft', imageUrl: null };
  return kind === 'entries'
    ? {
        ...common,
        slug: '',
        excerpt: '',
        date: new Date().toISOString().slice(0, 10),
        body: '',
        category: 'Thoughts',
        tags: [],
        featured: false,
      }
    : { ...common, id: '', subtitle: '', note: '', mark: '01', room: 0, category: 'Objects' };
}
export function Studio() {
  const [signed, setSigned] = useState<boolean | null>(null);
  const [key, setKey] = useState('');
  const [kind, setKind] = useState<Kind>('entries');
  const [items, setItems] = useState<Item[]>([]);
  const [editor, setEditor] = useState<Record<string, unknown> | null>(null);
  const editorRef = useRevealEditor(editor ? String(editor.slug || editor.id || 'new') : null);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [preview, setPreview] = useState(false);
  const [filter, setFilter] = useState('');
  const pending = useRef(false);
  const importFile = useRef<HTMLInputElement>(null);
  const load = useCallback(async (selected: Kind, signal?: AbortSignal) => {
    const value = await request(`admin/${selected}`, { signal });
    const list =
      selected === 'entries'
        ? z.object({ entries: z.array(fullEntrySchema) }).parse(value).entries
        : z.object({ keepsakes: z.array(memorySchema) }).parse(value).keepsakes;
    return list;
  }, []);
  useEffect(() => {
    const a = new AbortController();
    request('auth/session', { signal: a.signal })
      .then(() => {
        if (!a.signal.aborted) setSigned(true);
      })
      .catch((e) => {
        if (!a.signal.aborted) {
          setSigned(false);
          if (!(e instanceof ApiError && e.status === 401)) setError(e.message);
        }
      });
    return () => a.abort();
  }, []);
  useEffect(() => {
    if (!signed) return;
    const a = new AbortController();
    void load(kind, a.signal)
      .then((list) => {
        if (!a.signal.aborted) setItems(list);
      })
      .catch((e) => {
        if (!a.signal.aborted) setError(e.message);
      });
    return () => a.abort();
  }, [signed, kind, load]);
  useEffect(() => {
    const before = (e: BeforeUnloadEvent) => {
      if (dirty) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', before);
    return () => window.removeEventListener('beforeunload', before);
  }, [dirty]);
  const field = (name: string, value: unknown) => {
    setEditor((e) => (e ? { ...e, [name]: value } : e));
    setDirty(true);
  };
  async function perform(fn: () => Promise<void>) {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not complete this operation');
      if (e instanceof ApiError && e.status === 401) setSigned(false);
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }
  function discard() {
    return !dirty || window.confirm('Discard your unsaved changes?');
  }
  function choose(item?: Item) {
    if (!discard()) return;
    setEditor(
      item ? { ...(kind === 'entries' ? entryInput : memoryInput).parse(item) } : blank(kind),
    );
    setDirty(false);
    setPreview(false);
    setError('');
    setNotice('');
  }
  if (signed === null)
    return (
      <div className="container inner-page">
        <p>Checking your session…</p>
      </div>
    );
  if (!signed)
    return (
      <div className="container studio-login">
        <div className="eyebrow">THE PRIVATE STUDIO</div>
        <h1>
          Make a little <em>space.</em>
        </h1>
        <p>Your publishing key unlocks the journal, keepsakes, and private inbox.</p>
        <form
          className="form-grid"
          onSubmit={(e) => {
            e.preventDefault();
            void perform(async () => {
              await mutate('auth/login', z.object({ authenticated: z.literal(true) }), { key });
              setSigned(true);
              setKey('');
            });
          }}
        >
          <label>
            Publishing key
            <input
              type="password"
              required
              value={key}
              onChange={(e) => setKey(e.target.value)}
              autoComplete="current-password"
            />
          </label>
          <button className="button gold" disabled={busy}>
            Sign in
          </button>
        </form>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
      </div>
    );
  return (
    <div className="container inner-page">
      <div className="page-heading">
        <div className="eyebrow">YOUR PRIVATE STUDIO</div>
        <h1>
          A place to <em>make things.</em>
        </h1>
        <p>Write, keep, and connect. Published items are public; drafts stay private.</p>
      </div>
      <div className="studio-toolbar">
        <Link className="button gold" href="/studio/write">
          Write, find & publish ↗
        </Link>
        <Link className="button outline" href="/studio/examples">
          Filled template examples ↗
        </Link>
        <Link className="button outline" href="/studio/capabilities">
          Template capabilities ↗
        </Link>
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
        <a className="button outline" href="/studio/sites">
          Website builder ↗
        </a>
        <button
          className="button outline"
          aria-pressed={kind === 'entries'}
          disabled={busy}
          onClick={() => {
            if (!discard()) return;
            setKind('entries');
            setItems([]);
            setEditor(null);
            setDirty(false);
          }}
        >
          Journal entries
        </button>
        <button
          className="button outline"
          aria-pressed={kind === 'keepsakes'}
          disabled={busy}
          onClick={() => {
            if (!discard()) return;
            setKind('keepsakes');
            setItems([]);
            setEditor(null);
            setDirty(false);
          }}
        >
          Memories & palace
        </button>
        <button className="button gold" disabled={busy} onClick={() => choose()}>
          Create new +
        </button>
        <button
          className="text-button"
          disabled={busy}
          onClick={() =>
            void perform(async () =>
              download('in-between-content.json', await request('admin/export')),
            )
          }
        >
          Export content
        </button>
        <button className="text-button" disabled={busy} onClick={() => importFile.current?.click()}>
          Import content
        </button>
        <input
          ref={importFile}
          hidden
          type="file"
          accept="application/json,.json"
          aria-label="Import content JSON"
          onChange={async (e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (!f) return;
            await perform(async () => {
              if (f.size > 900000)
                throw new Error(
                  'Content imports must be smaller than 900 KB. Use database backups for larger collections.',
                );
              const data: unknown = JSON.parse(await f.text());
              if (
                !window.confirm(
                  'Import new content? Duplicate addresses will cancel the entire import.',
                )
              )
                return;
              const result = await mutate(
                'admin/import',
                z.object({ imported: z.number().int().nonnegative() }),
                data,
              );
              setItems(await load(kind));
              setNotice(`Imported ${result.imported} items.`);
            });
          }}
        />
        <button
          className="text-button"
          disabled={busy}
          onClick={() => {
            if (!discard()) return;
            void perform(async () => {
              await mutate('auth/logout', z.null());
              setSigned(false);
              setEditor(null);
              setItems([]);
            });
          }}
        >
          Sign out
        </button>
      </div>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p className="notice" role="status">
          {notice}
        </p>
      )}
      <div className="studio-layout">
        <aside>
          <label>
            Filter Studio items
            <input type="search" value={filter} onChange={(e) => setFilter(e.target.value)} />
          </label>
          <div className="studio-item-list">
            {items
              .filter((i) => i.title.toLowerCase().includes(filter.toLowerCase()))
              .map((i) => (
                <button disabled={busy} key={identity(i)} onClick={() => choose(i)}>
                  {i.title}
                  <small>
                    {i.status.toUpperCase()} · REV {i.revision}
                  </small>
                </button>
              ))}
          </div>
        </aside>
        <section ref={editorRef} className="panel editor">
          {editor && (
            <header className="dialog-toolbar">
              <strong>{editor.revision ? 'Edit saved item' : 'New item'}</strong>
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  if (!dirty || window.confirm('Discard unsaved edits?')) {
                    setEditor(null);
                    setDirty(false);
                  }
                }}
              >
                Close editor
              </button>
            </header>
          )}
          {!editor ? (
            <>
              <h2>The next page is yours.</h2>
              <p>Select an item or create something new.</p>
            </>
          ) : (
            <form
              className="form-grid"
              onSubmit={(e) => {
                e.preventDefault();
                void perform(async () => {
                  const input = (kind === 'entries' ? entryInput : memoryInput).parse(editor);
                  const id = kind === 'entries' ? String(editor.slug) : String(editor.id);
                  const value = await request(`admin/${kind}${editor.revision ? '/' + id : ''}`, {
                    method: editor.revision ? 'PUT' : 'POST',
                    headers: { 'content-type': 'application/json' },
                    body: JSON.stringify(input),
                  });
                  const saved = (kind === 'entries' ? fullEntrySchema : memorySchema).parse(value);
                  setEditor({ ...(kind === 'entries' ? entryInput : memoryInput).parse(saved) });
                  setDirty(false);
                  setItems(await load(kind));
                  setNotice(saved.status === 'published' ? 'Published.' : 'Draft saved.');
                });
              }}
            >
              <fieldset className="form-grid editor-fields" disabled={busy}>
                <div className="two-columns">
                  <label>
                    {kind === 'entries' ? 'Slug' : 'Memory ID'}
                    <input
                      required
                      disabled={!!editor.revision || busy}
                      value={String(editor[kind === 'entries' ? 'slug' : 'id'])}
                      pattern="[a-z0-9]+(-[a-z0-9]+)*"
                      maxLength={100}
                      onChange={(e) => field(kind === 'entries' ? 'slug' : 'id', e.target.value)}
                    />
                  </label>
                  <label>
                    Visibility
                    <select
                      value={String(editor.status)}
                      onChange={(e) => field('status', e.target.value)}
                    >
                      <option value="draft">Private draft</option>
                      <option value="published">Published</option>
                    </select>
                  </label>
                </div>
                <label>
                  Title
                  <input
                    required
                    value={String(editor.title)}
                    maxLength={180}
                    onChange={(e) => field('title', e.target.value)}
                  />
                </label>
                <div className="two-columns">
                  <label>
                    Category
                    <select
                      value={String(editor.category)}
                      onChange={(e) => field('category', e.target.value)}
                    >
                      {(kind === 'entries' ? categories : memoryCategories).map((c) => (
                        <option key={c}>{c}</option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Artwork
                    <select
                      value={String(editor.art)}
                      onChange={(e) => field('art', e.target.value)}
                    >
                      {artworks.map((a) => (
                        <option key={a}>{a}</option>
                      ))}
                    </select>
                  </label>
                </div>
                {kind === 'entries' ? (
                  <>
                    <label>
                      Date
                      <input
                        type="date"
                        required
                        value={String(editor.date)}
                        onChange={(e) => field('date', e.target.value)}
                      />
                    </label>
                    <label>
                      Excerpt
                      <textarea
                        required
                        value={String(editor.excerpt)}
                        maxLength={500}
                        onChange={(e) => field('excerpt', e.target.value)}
                      />
                    </label>
                    <label>
                      Tags (comma separated)
                      <input
                        value={Array.isArray(editor.tags) ? editor.tags.join(', ') : ''}
                        onChange={(e) =>
                          field(
                            'tags',
                            e.target.value
                              .split(',')
                              .map((t) => t.trim())
                              .filter(Boolean),
                          )
                        }
                      />
                    </label>
                    <label>
                      Markdown body
                      <textarea
                        required
                        className="body-editor"
                        value={String(editor.body)}
                        maxLength={100000}
                        onChange={(e) => field('body', e.target.value)}
                      />
                    </label>
                    <label>
                      <span>Featured entry</span>
                      <input
                        type="checkbox"
                        checked={!!editor.featured}
                        onChange={(e) => field('featured', e.target.checked)}
                      />
                    </label>
                    <button
                      type="button"
                      className="text-button"
                      onClick={() => setPreview(!preview)}
                    >
                      {preview ? 'Hide' : 'Show'} Markdown preview
                    </button>
                    {preview && (
                      <div className="article-content">
                        <Markdown>{String(editor.body)}</Markdown>
                      </div>
                    )}
                  </>
                ) : (
                  <>
                    <label>
                      Subtitle
                      <input
                        required
                        maxLength={300}
                        value={String(editor.subtitle)}
                        onChange={(e) => field('subtitle', e.target.value)}
                      />
                    </label>
                    <label>
                      Memory note
                      <textarea
                        required
                        maxLength={20000}
                        value={String(editor.note)}
                        onChange={(e) => field('note', e.target.value)}
                      />
                    </label>
                    <div className="two-columns">
                      <label>
                        Display mark
                        <input
                          required
                          maxLength={12}
                          value={String(editor.mark)}
                          onChange={(e) => field('mark', e.target.value)}
                        />
                      </label>
                      <label>
                        Palace room
                        <select
                          value={String(editor.room)}
                          onChange={(e) => field('room', Number(e.target.value))}
                        >
                          <option value="0">The quiet atrium</option>
                          <option value="1">The memory room</option>
                          <option value="2">The idea garden</option>
                        </select>
                      </label>
                    </div>
                  </>
                )}
                <label>
                  <span>Sample content label</span>
                  <input
                    type="checkbox"
                    checked={!!editor.sample}
                    onChange={(e) => field('sample', e.target.checked)}
                  />
                </label>
                <div className="studio-upload">
                  <label>
                    Upload image (JPEG, PNG or WebP; up to 12 MiB)
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      disabled={busy}
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        e.target.value = '';
                        if (!f) return;
                        void perform(async () => {
                          if (f.size > 12 * 1024 * 1024) throw new Error('Image exceeds 12 MiB');
                          const form = new FormData();
                          form.set('file', f);
                          const result = z
                            .object({ imageUrl: mediaUrl })
                            .parse(await request('admin/media', { method: 'POST', body: form }));
                          field('imageUrl', result.imageUrl);
                          setNotice('Image uploaded. Save the item to attach it.');
                        });
                      }}
                    />
                  </label>
                  {typeof editor.imageUrl === 'string' && (
                    <>
                      <img
                        className="upload-preview"
                        src={editor.imageUrl}
                        alt="Uploaded image preview"
                      />
                      <button
                        className="text-button"
                        type="button"
                        onClick={() => field('imageUrl', null)}
                      >
                        Remove image from item
                      </button>
                    </>
                  )}
                </div>
                <div className="actions">
                  <button className="button gold" disabled={busy}>
                    {editor.status === 'published' ? 'Save & publish' : 'Save draft'}
                  </button>
                  {!!editor.revision && (
                    <button
                      type="button"
                      className="button outline"
                      disabled={busy}
                      onClick={() => {
                        if (!window.confirm('Delete this item? This cannot be undone.')) return;
                        void perform(async () => {
                          const id = String(editor[kind === 'entries' ? 'slug' : 'id']);
                          await mutate(
                            `admin/${kind}/${id}?revision=${editor.revision}`,
                            z.null(),
                            undefined,
                            'DELETE',
                          );
                          setEditor(null);
                          setDirty(false);
                          setItems(await load(kind));
                          setNotice('Deleted.');
                        });
                      }}
                    >
                      Delete item
                    </button>
                  )}
                </div>
                {dirty && (
                  <p className="small">Unsaved changes · navigating away may discard this edit.</p>
                )}
              </fieldset>
            </form>
          )}
        </section>
      </div>
      <IntegrationInbox />
      <OwnerNotifications />
      <AnnouncementComposer />
    </div>
  );
}
