'use client';
import { MusicSourceEditor } from './music-source-editor';
import { CatalogueLookup, lookupKind } from './catalogue-lookup';
import { MediaLibrary } from './media-library';
import { ImageCropper } from './image-cropper';
import { TextEditor } from './text-editor';
import { SectionTabs } from './section-interactions';
import type { CatalogueResult } from '@/lib/catalogue';
import { useId, useState } from 'react';
import { EditorDialog } from './editor-dialog';
import { useUnsavedChanges } from './workspace-context';
import { useEditHistory } from './use-edit-history';
import { KeyboardHelp } from './keyboard-help';
import { EditHistoryControls } from './edit-history-controls';
import { historyKey, modifierKey, nativeUndoTarget, breakTextGroup } from '@/lib/editor-shortcuts';
import { validateRecord, type Resource, type RecordInput } from '@/lib/records';
import { StructuredFieldEditor } from './structured-field-editor';
import { uploadImage, uploadAudio, uploadVideo } from '@/lib/media-upload';
export function RecordForm({
  resource,
  initial,
  onSave,
  onCancel,
  busy,
  error,
  editing = false,
  notice,
}: {
  resource: Resource;
  initial: RecordInput;
  onSave: (v: RecordInput) => void;
  onCancel: () => void;
  busy: boolean;
  error: string;
  editing?: boolean;
  notice?: string;
}) {
  const formId = useId();
  const [draft, setDraft, edits] = useEditHistory(initial);
  const [localError, setLocalError] = useState(''),
    [uploading, setUploading] = useState(false),
    [crop, setCrop] = useState<{
      url: string;
      field: string;
      format: 'poster' | 'square' | 'original';
    } | null>(null);
  useUnsavedChanges(JSON.stringify(draft) !== JSON.stringify(initial), busy || uploading, true);
  function requestClose() {
    if (busy || uploading) return;
    if (
      JSON.stringify(draft) !== JSON.stringify(initial) &&
      !window.confirm('Discard unsaved entry edits?')
    )
      return;
    onCancel();
  }
  function value(id: string, v: RecordInput['values'][string]) {
    setDraft((d) => ({ ...d, values: { ...d.values, [id]: v } }));
  }
  function apply(result: CatalogueResult) {
    setDraft((d) => {
      const values = { ...d.values };
      const set = (id: string, v: RecordInput['values'][string] | undefined) => {
        if (v !== undefined && resource.fields.some((f) => f.id === id)) values[id] = v;
      };
      set('year', result.year);
      set('artist', result.author);
      set('author', result.author);
      set('difficulty', result.catalog.difficulty);
      set('topics', result.catalog.topics?.join(', '));
      if (result.catalog.snippets) {
        if (!values['python-solution'])
          set('python-solution', result.catalog.snippets.python?.slice(0, 5000));
        if (!values['cpp-solution'])
          set('cpp-solution', result.catalog.snippets.cpp?.slice(0, 5000));
      }
      return {
        ...d,
        title: result.title,
        sourceUrl: result.catalog.url,
        catalog: result.catalog,
        values,
      };
    });
  }
  const picture =
      resource.fields.find((f) => f.type === 'image') ||
      resource.fields.find((f) => f.type === 'gallery'),
    format =
      lookupKind(resource) === 'film'
        ? 'poster'
        : lookupKind(resource) === 'music'
          ? 'square'
          : 'original';
  return (
    <EditorDialog label={editing ? 'Edit entry' : 'Add entry'} close={requestClose}>
      <form
        id={formId}
        className="panel form-grid record-editor"
        aria-label="Record editor"
        onKeyDownCapture={(event) => {
          if (event.defaultPrevented || event.nativeEvent.isComposing) return;
          if (
            (event.target as HTMLElement).closest('dialog') !==
            event.currentTarget.closest('dialog')
          )
            return;
          if (modifierKey(event.nativeEvent, 's') || modifierKey(event.nativeEvent, 'Enter')) {
            event.preventDefault();
            event.stopPropagation();
            if (!busy && !uploading && !event.repeat) event.currentTarget.requestSubmit();
            return;
          }
        }}
        onKeyDown={(event) => {
          if (event.defaultPrevented || event.nativeEvent.isComposing) return;
          const direction = historyKey(event.nativeEvent);
          if (!direction) return;
          event.stopPropagation();
          event.nativeEvent.stopImmediatePropagation();
          if (nativeUndoTarget(event.target)) {
            breakTextGroup();
            return;
          }
          event.preventDefault();
          if (!busy && !uploading && !event.repeat) {
            edits.step(direction);
            setLocalError('');
          }
        }}
        onSubmit={(e) => {
          e.preventDefault();
          try {
            setLocalError('');
            onSave(validateRecord(resource, draft));
          } catch (e) {
            setLocalError(e instanceof Error ? e.message : 'Invalid record');
          }
        }}
      >
        <header className="editor-toolbar">
          <div>
            <h3>{editing ? 'Edit entry' : 'Add entry'}</h3>
            <small>{initial.title || resource.name}</small>
          </div>
          <button type="button" disabled={busy || uploading} onClick={requestClose}>
            Close editor
          </button>
        </header>
        <fieldset className="editor-body" disabled={busy || uploading}>
          {notice && <p role="status">{notice}</p>}
          {resource.read === 'public' && (
            <p>
              Save your entry as a private draft. Review it in Drafts & publishing, then publish now
              or choose a publication time. The current published entry is preserved while you
              write.
            </p>
          )}
          {!resource.project && lookupKind(resource) !== 'none' && (
            <CatalogueLookup
              resource={resource}
              onSelect={apply}
              onCrop={(url) => picture && setCrop({ url, field: picture.id, format })}
              onBusy={setUploading}
              onError={setLocalError}
            />
          )}
          {resource.fields.some((f) => f.id === 'lyrics') && (
            <MusicSourceEditor draft={draft} change={setDraft} error={setLocalError} />
          )}
          {picture && (
            <details>
              <summary>Reuse an uploaded image</summary>
              <MediaLibrary
                site={resource.siteId}
                onSelect={(url) => {
                  if (picture.type === 'image') value(picture.id, url);
                  else setCrop({ url, field: picture.id, format });
                }}
              />
            </details>
          )}
          {draft.catalog && (
            <details>
              <summary>Linked source and playback</summary>
              <p>{draft.catalog.credit}</p>
              <a href={draft.catalog.url} target="_blank" rel="noreferrer">
                Open source ↗
              </a>
              <button
                type="button"
                onClick={() =>
                  setDraft((d) => ({
                    ...d,
                    catalog: undefined,
                    sourceUrl: d.sourceUrl === d.catalog?.url ? null : d.sourceUrl,
                  }))
                }
              >
                Unlink source
              </button>
            </details>
          )}
          <label>
            Title
            <input
              value={draft.title}
              maxLength={180}
              required
              onChange={(e) => setDraft((d) => ({ ...d, title: e.target.value }))}
            />
          </label>
          <label>
            Writing
            <textarea
              value={draft.body}
              maxLength={20000}
              rows={4}
              onChange={(e) => setDraft((d) => ({ ...d, body: e.target.value }))}
            />
          </label>
          {resource.fields
            .filter((f) => !f.editor)
            .map((f) => {
              const FieldContainer = ['ingredients', 'steps', 'gallery'].includes(f.type)
                ? 'div'
                : 'label';
              return (
                <FieldContainer key={f.id}>
                  {f.label}
                  {f.required ? ' *' : ''}
                  {['ingredients', 'steps', 'gallery'].includes(f.type) ? (
                    <StructuredFieldEditor
                      field={f}
                      resource={resource}
                      value={draft.values[f.id]}
                      onChange={(v) => value(f.id, v)}
                      onError={setLocalError}
                      onUploading={setUploading}
                    />
                  ) : f.type === 'boolean' ? (
                    <input
                      type="checkbox"
                      checked={draft.values[f.id] === true}
                      onChange={(e) => value(f.id, e.target.checked)}
                    />
                  ) : f.type === 'select' ? (
                    <select
                      value={String(draft.values[f.id] ?? '')}
                      required={f.required}
                      onChange={(e) => value(f.id, e.target.value)}
                    >
                      <option value="">Choose</option>
                      {f.options?.map((v) => (
                        <option key={v}>{v}</option>
                      ))}
                    </select>
                  ) : ['image', 'audio', 'video'].includes(f.type) ? (
                    <>
                      <input
                        type="file"
                        aria-label={f.label}
                        accept={
                          f.type === 'image'
                            ? 'image/jpeg,image/png,image/webp'
                            : f.type === 'video'
                              ? 'video/mp4,video/webm'
                              : 'audio/mpeg,audio/ogg,audio/wav,audio/mp4,.mp3,.ogg,.wav,.m4a'
                        }
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (!file) return;
                          setUploading(true);
                          setLocalError('');
                          void (
                            f.type === 'image'
                              ? uploadImage(file, resource.siteId, resource.id)
                              : f.type === 'video'
                                ? uploadVideo(file, resource.siteId, resource.id)
                                : uploadAudio(file, resource.siteId, resource.id)
                          )
                            .then((url) => value(f.id, url))
                            .catch((e) => setLocalError(e.message))
                            .finally(() => setUploading(false));
                        }}
                      />
                      {draft.values[f.id] && (
                        <>
                          <small>Uploaded asset attached</small>
                          {f.type === 'image' && (
                            <>
                              <img
                                className="upload-preview"
                                src={String(draft.values[f.id])}
                                alt={f.label}
                              />
                              <button
                                type="button"
                                onClick={() =>
                                  setCrop({ url: String(draft.values[f.id]), field: f.id, format })
                                }
                              >
                                Crop {f.label}
                              </button>
                            </>
                          )}
                          <button type="button" onClick={() => value(f.id, '')}>
                            Remove attachment
                          </button>
                        </>
                      )}
                    </>
                  ) : f.type === 'longtext' ? (
                    <textarea
                      maxLength={5000}
                      value={String(draft.values[f.id] ?? '')}
                      required={f.required}
                      onChange={(e) => value(f.id, e.target.value)}
                    />
                  ) : (
                    <input
                      type={f.type === 'number' ? 'number' : f.type === 'date' ? 'date' : 'text'}
                      step={f.type === 'number' ? 'any' : undefined}
                      maxLength={5000}
                      value={String(draft.values[f.id] ?? '')}
                      required={f.required}
                      onChange={(e) =>
                        value(
                          f.id,
                          f.type === 'number' && e.target.value !== ''
                            ? Number(e.target.value)
                            : e.target.value,
                        )
                      }
                    />
                  )}
                </FieldContainer>
              );
            })}
          {resource.fields.some((f) => f.editor) && (
            <details>
              <summary>Solution code</summary>
              <SectionTabs
                title="Solution languages"
                labels={resource.fields.filter((f) => f.editor).map((f) => f.label)}
                keepMounted
              >
                {resource.fields
                  .filter((f) => f.editor)
                  .map((f) => (
                    <TextEditor
                      key={f.id}
                      fileKey={f.id}
                      value={String(draft.values[f.id] || '')}
                      syntax={f.editor}
                      maxLength={5000}
                      label={f.label}
                      onChange={(v) => value(f.id, v)}
                      readOnly={busy}
                    />
                  ))}
              </SectionTabs>
            </details>
          )}
        </fieldset>
        <footer className="editor-footer actions">
          {(localError || error) && <p role="alert">{localError || error}</p>}
          <button className="button gold" type="submit" disabled={busy || uploading}>
            {busy ? 'Saving…' : uploading ? 'Uploading…' : 'Save entry'}
          </button>
          <button type="button" disabled={busy || uploading} onClick={requestClose}>
            Cancel
          </button>
          <EditHistoryControls
            action="form edit"
            {...edits}
            disabled={busy || uploading}
            step={(direction) => {
              edits.step(direction);
              setLocalError('');
            }}
          />
          <KeyboardHelp />
        </footer>
        {crop && (
          <ImageCropper
            url={crop.url}
            format={crop.format}
            onCancel={() => setCrop(null)}
            onApply={async (file) => {
              const url = await uploadImage(file, resource.siteId, resource.id);
              if (resource.fields.find((f) => f.id === crop.field)?.type === 'gallery') {
                const stages = draft.values[crop.field];
                if (Array.isArray(stages) && stages.length >= 50)
                  throw Error(
                    'This gallery already has 50 images. Remove one before adding another.',
                  );
                setDraft((d) => ({
                  ...d,
                  values: {
                    ...d.values,
                    [crop.field]: [
                      ...(Array.isArray(d.values[crop.field])
                        ? (d.values[crop.field] as { imageUrl: string; caption: string }[])
                        : []),
                      {
                        imageUrl: url,
                        caption: [d.catalog?.url, d.catalog?.credit]
                          .filter(Boolean)
                          .join(' · ')
                          .slice(0, 500),
                      },
                    ],
                  },
                }));
              } else value(crop.field, url);
              setCrop(null);
            }}
          />
        )}
      </form>
    </EditorDialog>
  );
}
