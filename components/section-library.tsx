'use client';
import { useRef, useState } from 'react';
import { newBlock, type SiteDefinition, type SnippetVersion } from '@/lib/site-builder';
import {
  captureSnippet,
  nextSnippetVersion,
  walkBlocks,
  instanceUpdates,
  snippetReferences,
  upgradeInstances,
} from '@/lib/site-library';
import {
  exportLibrary,
  installLibrary,
  libraryPackSchema,
  reviewLibrary,
  packBlocks,
  type LibraryPack,
} from '@/lib/library-packs';
import { download } from '@/lib/api';
import { uploadImage, uploadVideo, uploadAudio } from '@/lib/media-upload';
export function SectionLibrary({
  site,
  edit,
  onOpen,
}: {
  site: SiteDefinition;
  edit: (fn: (s: SiteDefinition) => void) => void;
  onOpen: (id: string) => void;
}) {
  const [selected, setSelected] = useState(site.snippets[0]?.id || '');
  const [draftInputs, setDraftInputs] = useState<{ key: string; value: SnippetVersion['inputs'] }>({
    key: '',
    value: [],
  });
  const [pack, setPack] = useState<LibraryPack | null>(null),
    [missingMedia, setMissingMedia] = useState<string[]>([]),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const snippet = site.snippets.find((s) => s.id === selected),
    latest = snippet?.versions.at(-1);
  const inputKey = `${selected}@${latest?.version}`;
  const inputs = draftInputs.key === inputKey ? draftInputs.value : latest?.inputs || [];
  function setInputs(update: (value: SnippetVersion['inputs']) => SnippetVersion['inputs']) {
    setDraftInputs((previous) => ({
      key: inputKey,
      value: update(previous.key === inputKey ? previous.value : latest?.inputs || []),
    }));
  }
  const review = pack ? reviewLibrary(site, pack) : null;
  function changePack(fn: (p: LibraryPack) => void) {
    setPack((current) => {
      if (!current) return null;
      const next = structuredClone(current);
      fn(next);
      return next;
    });
  }
  return (
    <div className="section-library form-grid">
      <h2>Your reusable design library</h2>
      <p>
        Copy a preset for independent changes. Use a linked component to share its design, expose a
        few content fields, and review version updates when you are ready.
      </p>
      <div className="actions">
        <button
          type="button"
          disabled={site.snippets.length >= 30}
          onClick={() => {
            const s = captureSnippet(
              {
                ...newBlock('markdown'),
                title: 'Reusable section',
                text: 'Write once, reuse with your own content.',
              },
              'New component',
            );
            edit((site) => site.snippets.push(s));
            setSelected(s.id);
          }}
        >
          Create reusable component
        </button>
        <button type="button" onClick={() => file.current?.click()}>
          Import component library
        </button>
      </div>
      <input
        ref={file}
        hidden
        type="file"
        accept="application/json,.json"
        aria-label="Import component library file"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (!f) return;
          setBusy(true);
          setError('');
          void (async () => {
            try {
              if (f.size > 900000) throw Error('Library packs must be under 900 KB');
              const parsed = libraryPackSchema.parse(JSON.parse(await f.text()));
              setPack(parsed);
              const media = reviewLibrary(site, parsed).media;
              const checks = await Promise.all(
                media.map(async (url) => {
                  try {
                    return (await fetch(url, { method: 'HEAD', cache: 'no-store' })).ok
                      ? null
                      : url;
                  } catch {
                    return url;
                  }
                }),
              );
              setMissingMedia(checks.filter((v): v is string => v !== null));
            } catch (e) {
              setError(e instanceof Error ? e.message : 'Invalid library');
              setPack(null);
            } finally {
              setBusy(false);
            }
          })();
        }}
      />
      {error && <p role="alert">{error}</p>}
      {pack && review && (
        <section className="panel library-review">
          <h3>Review installation: {pack.name}</h3>
          <p>
            {pack.snippets.length} components {pack.template ? 'and a page template' : ''} will be
            created with fresh library IDs. Existing components will be preserved.
          </p>
          <p>
            Author: {pack.author || 'Not supplied'} · License:{' '}
            {pack.license || 'Not supplied; check permission before sharing'}
          </p>
          <p>
            {review.media.length} uploaded assets referenced · {missingMedia.length} need
            replacement on this server. No records, accounts, or credentials are imported.
          </p>
          {review.recordViews > 0 && (
            <p>
              {review.recordViews} live views will be disconnected from their original data. Choose
              or create a source in Configure after installing.
            </p>
          )}
          {review.missingComponents.map((id) => (
            <p key={id}>Missing component dependency: {id}</p>
          ))}
          {review.missingCollections.map((id) => (
            <label key={id}>
              Connect content section: {id}
              <select
                defaultValue=""
                onChange={(e) => {
                  const value = e.target.value;
                  if (value)
                    changePack((p) => {
                      for (const b of packBlocks(p))
                        if (b.collectionId === id) b.collectionId = value;
                    });
                }}
              >
                <option value="">Choose an existing section</option>
                {site.collections.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
          ))}
          {missingMedia.map((url) => (
            <label key={url}>
              Replace missing{' '}
              {packBlocks(pack).some((b) => b.settings.audioUrl === url)
                ? 'audio'
                : url.startsWith('/api/assets/')
                  ? 'video'
                  : 'image'}
              <small>{url}</small>
              <input
                type="file"
                accept={
                  packBlocks(pack).some((b) => b.settings.audioUrl === url)
                    ? 'audio/mpeg,audio/ogg,audio/wav,audio/mp4'
                    : url.startsWith('/api/assets/')
                      ? 'video/mp4,video/webm'
                      : 'image/jpeg,image/png,image/webp'
                }
                disabled={busy}
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (!f) return;
                  setBusy(true);
                  void (async () => {
                    try {
                      const next = packBlocks(pack).some((b) => b.settings.audioUrl === url)
                        ? await uploadAudio(f, site.id)
                        : url.startsWith('/api/assets/')
                          ? await uploadVideo(f, site.id)
                          : await uploadImage(f, site.id);
                      changePack((p) => {
                        for (const b of packBlocks(p)) {
                          if (b.imageUrl === url) b.imageUrl = next;
                          if (b.settings.videoUrl === url) b.settings.videoUrl = next;
                          if (b.settings.audioUrl === url) b.settings.audioUrl = next;
                        }
                      });
                      setMissingMedia((ms) => ms.filter((m) => m !== url));
                    } catch (e) {
                      setError(e instanceof Error ? e.message : 'Upload failed');
                    } finally {
                      setBusy(false);
                    }
                  })();
                }}
              />
            </label>
          ))}
          <div className="actions">
            <button
              type="button"
              disabled={
                busy ||
                !!missingMedia.length ||
                !!review.missingCollections.length ||
                !!review.missingComponents.length
              }
              onClick={() => {
                try {
                  const next = installLibrary(site, pack);
                  edit((s) => {
                    s.snippets = next.snippets;
                    s.templates = next.templates;
                  });
                  setSelected(next.snippets[site.snippets.length]?.id || selected);
                  setPack(null);
                } catch (e) {
                  setError(e instanceof Error ? e.message : 'Invalid library');
                }
              }}
            >
              Install reviewed library
            </button>
            <button type="button" onClick={() => setPack(null)}>
              Cancel installation
            </button>
          </div>
        </section>
      )}
      <label>
        Component
        <select value={selected} onChange={(e) => setSelected(e.target.value)}>
          <option value="">Choose a component</option>
          {site.snippets.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name} · v{s.versions.at(-1)!.version}
            </option>
          ))}
        </select>
      </label>
      {snippet && latest && (
        <>
          <div className="actions">
            <button
              type="button"
              disabled={!!snippetReferences(site, snippet.id)}
              onClick={() => {
                if (
                  window.confirm(
                    `Delete ${snippet.name} from this draft library? Export it first if you want a reusable copy.`,
                  )
                ) {
                  edit((s) => {
                    s.snippets = s.snippets.filter((c) => c.id !== snippet.id);
                  });
                  setSelected(site.snippets.find((c) => c.id !== snippet.id)?.id || '');
                }
              }}
            >
              Delete unused component
            </button>
            {!!snippetReferences(site, snippet.id) && (
              <small>
                Remove or detach its {snippetReferences(site, snippet.id)} references before
                deleting.
              </small>
            )}
          </div>
          <label>
            Component name
            <input
              value={snippet.name}
              maxLength={100}
              onChange={(e) =>
                edit((s) => {
                  s.snippets.find((c) => c.id === selected)!.name = e.target.value;
                })
              }
            />
          </label>
          <label>
            Description
            <textarea
              value={snippet.description}
              maxLength={500}
              onChange={(e) =>
                edit((s) => {
                  s.snippets.find((c) => c.id === selected)!.description = e.target.value;
                })
              }
            />
          </label>
          <button
            type="button"
            className="button gold"
            disabled={latest.version >= 20}
            onClick={() => onOpen(snippet.id)}
          >
            Edit shared design as next version
          </button>
          <button
            type="button"
            disabled={!instanceUpdates(site, snippet).length}
            onClick={() => {
              const updates = instanceUpdates(site, snippet);
              if (
                window.confirm(
                  `Update ${updates.length} page/template instances to version ${latest.version}? Matching content inputs are preserved. Removed inputs are dropped. Library snapshots stay pinned. Save, preview, then publish these changes.`,
                )
              )
                edit((s) =>
                  upgradeInstances(
                    s,
                    s.snippets.find((c) => c.id === selected)!,
                  ),
                );
            }}
          >
            Review updates for {instanceUpdates(site, snippet).length} instances
          </button>
          <details>
            <summary>Choose editable content fields</summary>
            <p>
              Only checked fields can differ in linked instances. Saving makes a new version;
              existing instances keep their pinned version.
            </p>
            {walkBlocks([latest.root])
              .filter((b) => b.kind !== 'instance')
              .map((b) => (
                <fieldset key={b.id}>
                  <legend>{b.title || b.kind}</legend>
                  {(['title', 'text', 'href'] as const).map((property) => {
                    const id = b.id + '-' + property;
                    return (
                      <label className="inline" key={id}>
                        <input
                          type="checkbox"
                          checked={inputs.some(
                            (i) => i.targetId === b.id && i.property === property,
                          )}
                          onChange={(e) =>
                            setInputs((current) =>
                              e.target.checked
                                ? [
                                    ...current,
                                    {
                                      id:
                                        snippet.versions
                                          .flatMap((v) => v.inputs)
                                          .find(
                                            (i) => i.targetId === b.id && i.property === property,
                                          )?.id || 'input-' + crypto.randomUUID(),
                                      targetId: b.id,
                                      property,
                                      label: (b.title || b.kind) + ' · ' + property,
                                    },
                                  ]
                                : current.filter(
                                    (i) => i.targetId !== b.id || i.property !== property,
                                  ),
                            )
                          }
                        />
                        {property}
                      </label>
                    );
                  })}
                </fieldset>
              ))}
            {inputs.map((input) => (
              <label key={input.id}>
                Field label
                <input
                  value={input.label}
                  maxLength={80}
                  onChange={(e) =>
                    setInputs((current) =>
                      current.map((i) => (i.id === input.id ? { ...i, label: e.target.value } : i)),
                    )
                  }
                />
              </label>
            ))}
            <button
              type="button"
              disabled={latest.version >= 20}
              onClick={() => {
                try {
                  const v = nextSnippetVersion(snippet, structuredClone(latest.root), inputs);
                  edit((s) => s.snippets.find((c) => c.id === selected)!.versions.push(v));
                } catch (e) {
                  setError(e instanceof Error ? e.message : 'Invalid fields');
                }
              }}
            >
              Save editable fields as new version
            </button>
          </details>
          <p>
            {snippet.versions.map((v) => 'v' + v.version).join(' · ')}. Existing instances update
            only when you select a different pinned version.
          </p>
          <button
            type="button"
            onClick={() => download(snippet.id + '-library.json', exportLibrary(site, snippet.id))}
          >
            Export latest version and dependencies
          </button>
        </>
      )}
    </div>
  );
}
