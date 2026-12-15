'use client';
import { createContext, useContext, useLayoutEffect, useRef, useState } from 'react';
import { registerOverlayPortal } from '@puckeditor/core';
import {
  objectStyle,
  resizedObject,
  resizeHandles,
  type ObjectSize,
  type ResizeHandle,
} from '@/lib/object-sizing';
import { useUnsavedChanges } from './workspace-context';
export const CanvasResizeContext = createContext<{
  start: () => boolean;
  commit: (id: string, size: ObjectSize | undefined) => void;
}>({
  start: () => true,
  commit: (_id: string, _size: ObjectSize | undefined) => {
    void _id;
    void _size;
  },
});
const properties = [
  'width',
  'height',
  'margin-inline-start',
  'margin-block-start',
  'max-width',
  'min-width',
];
function paint(el: HTMLElement, size: ObjectSize | undefined) {
  const styles = objectStyle({ settings: { sizing: size } });
  const values = [
    styles.width,
    styles.height,
    styles.marginInlineStart,
    styles.marginBlockStart,
    styles.maxWidth,
    styles.minWidth,
  ];
  properties.forEach((name, i) =>
    el.style.setProperty(name, values[i] === undefined ? '' : String(values[i])),
  );
}
/** Size the actual grid item, so the editor overlay and visitor rendering have identical bounds. */
export function useCanvasObjectSize(
  root: React.RefObject<HTMLDivElement | null>,
  size: ObjectSize | undefined,
  phase: string,
) {
  useLayoutEffect(() => {
    const el = root.current,
      host = el?.parentElement;
    if (!el || !host) return;
    if (!size) {
      el.style.removeProperty('height');
      el.removeAttribute('data-resize-height');
      return;
    }
    const before = properties.map((p) => host.style.getPropertyValue(p));
    paint(host, size);
    el.style.setProperty('height', size?.height === undefined ? '' : size.height + 'px');
    el.removeAttribute('data-resize-height');
    return () => {
      properties.forEach((p, i) => host.style.setProperty(p, before[i]));
    };
  }, [root, size, phase]);
}
const names = {
  nw: 'top left',
  n: 'top',
  ne: 'top right',
  e: 'right',
  se: 'bottom right',
  s: 'bottom',
  sw: 'bottom left',
  w: 'left',
};
export function CanvasResizeControls({
  id,
  kind,
  size,
  element,
}: {
  id: string;
  kind: string;
  size: ObjectSize | undefined;
  element: React.RefObject<HTMLDivElement | null>;
}) {
  const context = useContext(CanvasResizeContext),
    controls = useRef<HTMLDivElement>(null),
    [active, setActive] = useState(false),
    [label, setLabel] = useState('');
  const gesture = useRef<null | (() => void)>(null);
  useUnsavedChanges(false, active);
  useLayoutEffect(() => {
    const disposals = [...(controls.current?.querySelectorAll('button') || [])].map((b) =>
      registerOverlayPortal(b, { disableDrag: true }),
    );
    return () => {
      gesture.current?.();
      disposals.forEach((d) => d?.());
    };
  }, []);
  function begin(e: React.PointerEvent<HTMLButtonElement>, handle: ResizeHandle) {
    if (e.button !== 0 || !context.start()) return;
    e.preventDefault();
    e.stopPropagation();
    e.nativeEvent.stopImmediatePropagation();
    const el = element.current,
      host = el?.parentElement;
    if (!el || !host) return;
    const doc = el.ownerDocument,
      win = doc.defaultView!,
      outer = win.parent;
    (doc.activeElement as HTMLElement | null)?.blur();
    const rect = el.getBoundingClientRect(),
      start = { size, width: rect.width, height: rect.height };
    const old = properties.map((p) => host.style.getPropertyValue(p)),
      oldHeight = el.style.height;
    const x = e.clientX,
      y = e.clientY,
      pointer = e.pointerId;
    let result: ObjectSize | undefined,
      frame = 0,
      done = false;
    setActive(true);
    const busy = (event: Event) => {
      (event as CustomEvent<{ busy: boolean }>).detail.busy = true;
    };
    const restore = () => {
      properties.forEach((p, i) => host.style.setProperty(p, old[i]));
      el.style.setProperty('height', oldHeight);
      el.removeAttribute('data-resize-height');
    };
    function finish(commit: boolean) {
      if (done) return;
      done = true;
      cancelAnimationFrame(frame);
      doc.removeEventListener('pointermove', move, true);
      doc.removeEventListener('pointerup', up, true);
      doc.removeEventListener('pointercancel', cancel, true);
      win.removeEventListener('keydown', key, true);
      outer.removeEventListener('keydown', key, true);
      outer.removeEventListener('in-between-query-panel-work', busy);
      win.removeEventListener('blur', cancel);
      gesture.current = null;
      setActive(false);
      restore();
      if (commit && result) context.commit(id, result);
    }
    function move(event: PointerEvent) {
      if (event.pointerId !== pointer) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      result = resizedObject(
        start,
        handle,
        event.clientX - x,
        event.clientY - y,
        event.shiftKey || (kind === 'image' && handle.length === 2),
      );
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        paint(host!, result);
        el!.style.setProperty('height', result?.height === undefined ? '' : result.height + 'px');
        if (result?.height !== undefined) el!.setAttribute('data-resize-height', 'true');
        setLabel(
          `${result!.width}% wide · ${result!.height === undefined ? 'automatic height' : result!.height + 'px high'}`,
        );
      });
    }
    function up(event: PointerEvent) {
      if (event.pointerId === pointer) {
        event.preventDefault();
        event.stopImmediatePropagation();
        const consumeClick = (click: MouseEvent) => {
          click.preventDefault();
          click.stopImmediatePropagation();
        };
        doc.addEventListener('click', consumeClick, { capture: true, once: true });
        setTimeout(() => doc.removeEventListener('click', consumeClick, true), 0);
        finish(true);
      }
    }
    function cancel() {
      finish(false);
    }
    function key(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopImmediatePropagation();
        cancel();
      } else if (!['Shift', 'Control', 'Meta', 'Alt'].includes(event.key)) {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
    }
    gesture.current = cancel;
    doc.addEventListener('pointermove', move, true);
    doc.addEventListener('pointerup', up, true);
    doc.addEventListener('pointercancel', cancel, true);
    win.addEventListener('keydown', key, true);
    outer.addEventListener('keydown', key, true);
    win.addEventListener('blur', cancel);
    outer.addEventListener('in-between-query-panel-work', busy);
    e.currentTarget.setPointerCapture(pointer);
  }
  return (
    <div ref={controls} className="object-resize-controls" data-resizing={active || undefined}>
      {resizeHandles.map((handle) => (
        <button
          key={handle}
          data-editor-action
          data-resize-handle={handle}
          aria-label={'Resize ' + names[handle]}
          title={'Drag to resize; arrow keys adjust; Shift keeps proportions; Escape cancels'}
          onPointerDownCapture={(e) => begin(e, handle)}
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
          }}
          onKeyDown={(e) => {
            if (
              !['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key) ||
              !context.start()
            )
              return;
            e.preventDefault();
            e.stopPropagation();
            e.nativeEvent.stopImmediatePropagation();
            const r = element.current?.getBoundingClientRect();
            if (!r) return;
            const amount = e.shiftKey ? 16 : 2;
            context.commit(
              id,
              resizedObject(
                { size, width: r.width, height: r.height },
                handle,
                e.key === 'ArrowLeft' ? -amount : e.key === 'ArrowRight' ? amount : 0,
                e.key === 'ArrowUp' ? -amount : e.key === 'ArrowDown' ? amount : 0,
              ),
            );
          }}
        >
          <span />
        </button>
      ))}
      {active && (
        <output className="object-resize-label" aria-live="polite">
          {label}
        </output>
      )}
    </div>
  );
}
