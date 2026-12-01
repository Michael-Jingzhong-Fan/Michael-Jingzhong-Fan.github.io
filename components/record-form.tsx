'use client';
import { useState } from 'react';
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
}: {
  resource: Resource;
  initial: RecordInput;
  onSave: (v: RecordInput) => void;
  onCancel: () => void;
  busy: boolean;
  error: string;
  editing?: boolean;
}) {
  const [draft, setDraft] = useState(initial),
    [localError, setLocalError] = useState(''),
    [uploading, setUploading] = useState(false);
  function value(id: string, v: RecordInput['values'][string]) {
    setDraft((d) => ({ ...d, values: { ...d.values, [id]: v } }));
  }
  return (
    <form
      className="panel form-grid record-editor"
      aria-label="Record editor"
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
      <h3>{editing ? 'Edit entry' : 'Add entry'}</h3>
      <fieldset disabled={busy || uploading}>
        {resource.read === 'public' && (
          <p>
            When this source is used on a published page, saved entries and edits are visible
            immediately. Use a private source or development preview for drafts.
          </p>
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
        {resource.fields.map((f) => {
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
        <div className="actions">
          <button className="button gold" type="submit">
            {busy ? 'Saving…' : 'Save entry'}
          </button>
          <button type="button" onClick={onCancel}>
            Cancel
          </button>
        </div>
      </fieldset>
      {(error || localError) && <p role="alert">{error || localError}</p>}
    </form>
  );
}
