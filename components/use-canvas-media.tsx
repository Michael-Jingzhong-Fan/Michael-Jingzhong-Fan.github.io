'use client';
import { createContext, useContext, useRef, useState } from 'react';
import { MediaFileInput } from './media-file-input';
import type { MediaKind } from '@/lib/media-upload';
import { createPortal } from 'react-dom';
import { useGetPuck } from '@puckeditor/core';
import { useCanvasIntent } from './canvas-intent';
import { insertionScopeAt } from '@/lib/canvas-scope';
import { canvasDropTarget } from '@/lib/canvas-scope';
import { dropPosition } from '@/lib/section-layout';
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
  const intent = useCanvasIntent();
  const locked = useRef(false);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [notice, setNotice] = useState('');
  const [marker, setMarker] = useState<Marker | null>(null);
  useUnsavedChanges(false, busy, true);
  function destination(event: DragEvent, replacing: boolean) {
    const doc = (event.target as Element).ownerDocument;
    const current = get();
    const mime = event.dataTransfer?.items[0]?.type || '';
    const mediaKind = mime.startsWith('image/')
      ? 'image'
      : mime.startsWith('video/')
        ? 'video'
        : mime.startsWith('audio/')
          ? 'audio'
          : null;
    const found = canvasDropTarget(
      doc,
      event.clientX,
      event.clientY,
      insertionScopeAt(
        doc,
        event.clientX,
        event.clientY,
        current.selectedItem?.props.id,
        intent.pending.current,
      ),
      (id) => current.getSelectorForId(id)?.zone?.split(':')[0],
      replacing && mediaKind ? mediaKind : undefined,
    );
    if (!found) return;
    const element = found.element,
      id = found.target.id;
    const item = id && current.getItemById(id),
      kind = item && libraryKind(item.type);
    const rect = element.getBoundingClientRect();
    const horizontal = found.target.position === 'left' || found.target.position === 'right';
    const middle = dropPosition(rect, event.clientX, event.clientY, true) === 'inside';
    const replace = !!(
      replacing &&
      middle &&
      kind &&
      mediaKind &&
      canReplaceCanvasMedia(kind, mediaKind)
    );
    const inside = found.target.position === 'inside';
    const position: MediaPlacement['position'] = replace ? 'replace' : found.target.position;
    const box = position === 'replace' || position === 'inside';
    return {
      target: { id, position, wrapPosition: found.target.wrapPosition },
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
        setMarker(
          destination(event, (event.dataTransfer?.items.length || 0) === 1)?.marker || null,
        );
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
      const target = destination(event, files.length === 1)?.target;
      if (target) choose(files, target);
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
            ? 'Media replaced. Changes save automatically.'
            : 'Media added. Changes save automatically.',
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
