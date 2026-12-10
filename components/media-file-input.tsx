'use client';
import { useState } from 'react';
import { mediaAccept, mediaFileKind, type MediaKind } from '@/lib/media-upload';

/** Same accessible chooser and native drop behaviour in image, audio and video properties. */
export function MediaFileInput({
  kind,
  label,
  disabled,
  onFile,
}: {
  kind: MediaKind;
  label: string;
  disabled?: boolean;
  onFile: (file: File) => void;
}) {
  const [over, setOver] = useState(false),
    [error, setError] = useState('');
  function choose(files: FileList | null) {
    if (disabled || !files?.length) return;
    try {
      if (files.length !== 1 || mediaFileKind(files[0]) !== kind)
        throw Error(`Choose one ${kind} file.`);
      setError('');
      onFile(files[0]);
    } catch (e) {
      setError((e as Error).message);
    }
  }
  return (
    <div
      className={'media-file-input' + (over ? ' is-over' : '')}
      onDragOver={(event) => {
        if (!event.dataTransfer.types.includes('Files')) return;
        event.preventDefault();
        event.stopPropagation();
        setOver(!disabled);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(event) => {
        event.preventDefault();
        event.stopPropagation();
        setOver(false);
        choose(event.dataTransfer.files);
      }}
    >
      <label>
        {label}
        <input
          type="file"
          accept={mediaAccept[kind]}
          disabled={disabled}
          onChange={(event) => {
            choose(event.target.files);
            event.target.value = '';
          }}
        />
      </label>
      <small>
        Drop {kind === 'image' ? 'an image' : kind === 'audio' ? 'an audio file' : 'a video'} here,
        or choose a file.
      </small>
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
