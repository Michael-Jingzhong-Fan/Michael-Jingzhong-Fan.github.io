'use client';
import { createContext, useContext, useRef, useState } from 'react';
import { MediaFileInput } from './media-file-input';
import type { MediaKind } from '@/lib/media-upload';
import { createPortal } from 'react-dom';
import { useGetPuck } from '@puckeditor/core';
import { hasContentSlot } from '@/lib/content-composition';
import { libraryKind } from '@/lib/page-design';
import { mediaFileKind, uploadMedia } from '@/lib/media-upload';
import {
  canReplaceCanvasMedia,
  placeCanvasMedia,
  type MediaPlacement,
  type UploadedMedia,
} from '@/lib/canvas-media';
import type { CanvasData } from '@/lib/visual-adapter';
import { pendingEditorWork } from '@/lib/embedded-work';
import { useUnsavedChanges } from './workspace-context';

export type MediaCommit = (
  apply: (data: CanvasData) => ReturnType<typeof placeCanvasMedia>,
) => Promise<void>;
export const CanvasMediaContext = createContext({
  over: (_event: DragEvent) => {
    void _event;
  },
  leave: (_event: DragEvent) => {
    void _event;
  },
  drop: (_event: DragEvent) => {
    void _event;
  },
  choose: (_files: File[], _target: MediaPlacement) => {
    void _files;
    void _target;
  },
  busy: false,
});
type Marker = {
  document: Document;
  x: number;
  y: number;
  width: number;
  height: number;
  label: string;
  box: boolean;
};

/** Native file dragging is independent of the editor library's component dragging. */
export function useCanvasMedia(siteId: string, commit: MediaCommit) {
  const get = useGetPuck();
  const locked = useRef(false);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [notice, setNotice] = useState('');
  const [marker, setMarker] = useState<Marker | null>(null);
  useUnsavedChanges(false, busy, true);
  function destination(event: DragEvent, replacing: boolean) {
    const doc = (event.target as Element).ownerDocument;
    const current = get();
    const candidates = Array.from(doc.querySelectorAll<HTMLElement>('.canvas-module'))
      .filter((el) => {
        const r = el.getBoundingClientRect();
        return (
          event.clientX >= r.left &&
          event.clientX <= r.right &&
          event.clientY >= r.top &&
          event.clientY <= r.bottom
        );
      })
      .sort((a, b) => (a.contains(b) ? 1 : b.contains(a) ? -1 : 0));
    const element = candidates.find((el) => {
      const item = current.getItemById(el.dataset.canvasComponent!);
      return item && libraryKind(item.type) !== 'navigation';
    });
    const id = element?.dataset.canvasComponent;
    const item = id && current.getItemById(id);
    const kind = item && libraryKind(item.type);
    const rect = (
      element ||
      doc.querySelector('[data-puck-dropzone="root:default-zone"]') ||
      doc.body
    ).getBoundingClientRect();
    const zone = element?.closest('[data-puck-dropzone]'),
      style = zone && doc.defaultView!.getComputedStyle(zone);
    const horizontal =
      !!style &&
      (style.display.includes('grid')
        ? style.gridTemplateColumns.split(' ').length > 1
        : style.display.includes('flex') && style.flexDirection.startsWith('row'));
    const mime = event.dataTransfer?.items[0]?.type || '';
    const middle =
      event.clientY > rect.top + rect.height * 0.12 &&
      event.clientY < rect.bottom - rect.height * 0.12;
    const mediaKind = mime.startsWith('image/')
      ? 'image'
      : mime.startsWith('video/')
        ? 'video'
        : mime.startsWith('audio/')
          ? 'audio'
          : null;
    const replace = !!(
      replacing &&
      middle &&
      kind &&
      mediaKind &&
      canReplaceCanvasMedia(kind, mediaKind)
    );
    const inside =
      !!kind && hasContentSlot({ kind, settings: item?.props.settings || {} }) && middle;
    const position: MediaPlacement['position'] = replace
      ? 'replace'
      : inside
        ? 'inside'
        : id &&
            (horizontal
              ? event.clientX < rect.left + rect.width / 2
              : event.clientY < rect.top + rect.height / 2)
          ? 'before'
          : 'after';
    const box = position === 'replace' || position === 'inside';
    return {
      target: { id, position },
      marker: {
        document: doc,
        x: !box && horizontal && position === 'after' ? rect.right : rect.left,
        y: box || horizontal ? rect.top : position === 'before' ? rect.top : rect.bottom,
        width: !box && horizontal ? 4 : rect.width,
        height: box || horizontal ? rect.height : 4,
        box,
        label: replace
          ? 'Replace media'
          : inside
            ? 'Add media inside this section'
            : 'Insert media here',
      },
    };
  }
  function fileEvent(event: DragEvent) {
    return Array.from(event.dataTransfer?.types || []).includes('Files');
  }
  const events = {
    over(event: DragEvent) {
      if (!fileEvent(event)) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      if (event.dataTransfer) event.dataTransfer.dropEffect = locked.current ? 'none' : 'copy';
      if (!locked.current)
        setMarker(destination(event, (event.dataTransfer?.items.length || 0) === 1).marker);
    },
    leave(event: DragEvent) {
      if (!event.relatedTarget) setMarker(null);
    },
    drop(event: DragEvent) {
      if (!fileEvent(event)) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      setMarker(null);
      if (locked.current) return;
      const files = Array.from(event.dataTransfer?.files || []);
      const target = destination(event, files.length === 1).target;
      choose(files, target);
    },
    choose,
    busy,
  };
  function choose(files: File[], target: MediaPlacement) {
    if (locked.current) return;
    const pending = pendingEditorWork();
    if (pending.busy || pending.dirty) {
      setError('Finish the open editor or upload before dropping media.');
      return;
    }
    try {
      if (!files.length || files.length > 10)
        throw Error('Drop between one and ten media files at a time.');
      files.forEach(mediaFileKind);
    } catch (e) {
      setError((e as Error).message);
      return;
    }
    locked.current = true;
    setBusy(true);
    setError('');
    setNotice('Uploading media…');
    void (async () => {
      try {
        const uploaded: UploadedMedia[] = [];
        for (const file of files) uploaded.push(await uploadMedia(file, siteId));
        await commit((data) => placeCanvasMedia(data, target, uploaded));
        setNotice(
          target.position === 'replace'
            ? 'Media replaced. Save your draft to keep it.'
            : 'Media added. Save your draft to keep it.',
        );
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Media could not be added.');
        setNotice('');
      } finally {
        locked.current = false;
        setBusy(false);
      }
    })();
  }

  return {
    events,
    busy,
    feedback: (
      <>
        {error && (
          <p role="alert" className="design-error">
            {error} <button onClick={() => setError('')}>Dismiss</button>
          </p>
        )}
        {notice && (
          <p role="status" className="canvas-media-status">
            {notice}
          </p>
        )}
        {marker &&
          createPortal(
            <div
              className={'canvas-file-target' + (marker.box ? ' is-box' : '')}
              style={{ left: marker.x, top: marker.y, width: marker.width, height: marker.height }}
            >
              <span>{marker.label}</span>
            </div>,
            marker.document.body,
          )}
      </>
    ),
  };
}

export function CanvasMediaPicker({ id, kind }: { id: string; kind: MediaKind }) {
  const media = useContext(CanvasMediaContext);
  return (
    <div className="canvas-media-chooser" data-editor-action>
      <MediaFileInput
        kind={kind}
        label={'Upload ' + kind}
        disabled={media.busy}
        onFile={(file) => media.choose([file], { id, position: 'replace' })}
      />
    </div>
  );
}
