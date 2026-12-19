'use client';
import { createContext, useContext, useLayoutEffect, useRef, useState } from 'react';
import { registerOverlayPortal } from '@puckeditor/core';
import {
  objectStyle,
  resizedGroup,
  resizeHandles,
  type ObjectSize,
  type ResizeHandle,
} from '@/lib/object-sizing';
import { useUnsavedChanges } from './workspace-context';
export const CanvasResizeContext = createContext<{
  start: () => boolean;
  select: (id: string) => void;
  move: (id: string, position: { x: number; y: number }) => void;
  selected: string[];
  sizeOf: (id: string) => ObjectSize | undefined;
  commit: (
    id: string,
    size: ObjectSize | undefined,
    related?: Record<string, ObjectSize>,
    wrapPosition?: { x: number; y: number },
  ) => void;
}>({
  start: () => true,
  select: () => {},
  move: () => {},
  selected: [],
  sizeOf: () => undefined,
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
    win.focus();
    e.currentTarget.focus({ preventScroll: true });
    const rect = el.getBoundingClientRect(),
      start = {
        size:
          size?.widthPx !== undefined
            ? {
                ...size,
                width: Math.min(
                  100,
                  (rect.width / Math.max(1, host.parentElement?.clientWidth || rect.width)) * 100,
                ),
              }
            : size,
        width: rect.width,
        height: rect.height,
      };
    const members = [...el.querySelectorAll<HTMLElement>('.canvas-module')]
      .filter((child) => child.parentElement?.closest('.canvas-module') === el)
      .map((child) => ({
        id: child.dataset.canvasComponent!,
        host: child.parentElement!,
        width: child.getBoundingClientRect().width,
        right: child.getBoundingClientRect().right - rect.left,
        bottom: child.getBoundingClientRect().bottom - rect.top,
        height: child.getBoundingClientRect().height,
        style: child.parentElement!.getAttribute('style'),
        size: context.sizeOf(child.dataset.canvasComponent!),
      }));
    let related: Record<string, ObjectSize> = {};
    const flow = host.closest<HTMLElement>('.text-flow-frame'),
      flowContent = flow?.querySelector<HTMLElement>(':scope > .site-composition'),
      flowBounds = flowContent?.getBoundingClientRect();
    let wrapPosition: { x: number; y: number } | undefined;
    const previewPosition = (position?: { x: number; y: number }) => {
      if (flow)
        flow.dispatchEvent(new CustomEvent('flow-position-preview', { detail: { id, position } }));
    };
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
      members.forEach((c) => {
        if (c.style === null) c.host.removeAttribute('style');
        else c.host.setAttribute('style', c.style);
      });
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
      if (commit && result) context.commit(id, result, related, wrapPosition);
      if (!commit) {
        previewPosition();
        requestAnimationFrame(() => context.select(id));
        // Escape may restore a handle away from the pointer. Consume that gesture's release,
        // so the adapter cannot treat it as an unrelated click outside the selection.
        const release = (event: PointerEvent) => {
          if (event.pointerId !== pointer) return;
          event.preventDefault();
          event.stopImmediatePropagation();
          doc.removeEventListener('pointerup', release, true);
          outer.document.removeEventListener('pointerup', release, true);
          clearTimeout(expiry);
          const click = (e: MouseEvent) => {
            e.preventDefault();
            e.stopImmediatePropagation();
            doc.removeEventListener('click', click, true);
            outer.document.removeEventListener('click', click, true);
            requestAnimationFrame(() => context.select(id));
          };
          // Chromium may dispatch the synthetic click in the next task after pointerup.
          // Keep ownership through that click instead of removing the guard at timeout 0.
          doc.addEventListener('click', click, { once: true, capture: true });
          outer.document.addEventListener('click', click, { once: true, capture: true });
          setTimeout(() => {
            doc.removeEventListener('click', click, true);
            outer.document.removeEventListener('click', click, true);
          }, 500);
          requestAnimationFrame(() => context.select(id));
        };
        const expiry = setTimeout(() => {
          doc.removeEventListener('pointerup', release, true);
          outer.document.removeEventListener('pointerup', release, true);
        }, 1500);
        doc.addEventListener('pointerup', release, true);
        outer.document.addEventListener('pointerup', release, true);
      }
    }
    function move(event: PointerEvent) {
      if (event.pointerId !== pointer) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      const resized = resizedGroup(
        start,
        handle,
        event.clientX - x,
        event.clientY - y,
        members,
        context.selected,
        event.shiftKey || (kind === 'image' && handle.length === 2),
      );
      result = resized.size;
      related = resized.related;
      const base = start.width / ((start.size?.width || 100) / 100);
      const width = (result.width / 100) * base;
      if (flowBounds && host!.dataset.flowInset) {
        const left = rect.left - flowBounds.left + (handle.includes('w') ? start.width - width : 0);
        const top =
          rect.top -
          flowBounds.top +
          (handle.includes('n') ? start.height - (result.height || start.height) : 0);
        wrapPosition = {
          x: Math.max(0, Math.min(100, (left / Math.max(1, flowBounds.width - width)) * 100)),
          y: Math.max(0, Math.min(2400, Math.round(top))),
        };
        previewPosition(wrapPosition);
      }

      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        members.forEach((child) => paint(child.host, related[child.id]));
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
            const el = element.current!,
              host = el.parentElement!;
            const members = [...el.querySelectorAll<HTMLElement>('.canvas-module')]
              .filter((child) => child.parentElement?.closest('.canvas-module') === el)
              .map((child) => {
                const bounds = child.getBoundingClientRect();
                return {
                  id: child.dataset.canvasComponent!,
                  width: bounds.width,
                  height: bounds.height,
                  right: bounds.right - r.left,
                  bottom: bounds.bottom - r.top,
                  size: context.sizeOf(child.dataset.canvasComponent!),
                };
              });
            const normalized =
              size?.widthPx === undefined
                ? size
                : {
                    ...size,
                    width: Math.min(
                      100,
                      (r.width / Math.max(1, host.parentElement?.clientWidth || r.width)) * 100,
                    ),
                  };
            const result = resizedGroup(
              { size: normalized, width: r.width, height: r.height },
              handle,
              e.key === 'ArrowLeft' ? -amount : e.key === 'ArrowRight' ? amount : 0,
              e.key === 'ArrowUp' ? -amount : e.key === 'ArrowDown' ? amount : 0,
              members,
              context.selected,
            );
            const flow = host
              .closest<HTMLElement>('.text-flow-frame')
              ?.querySelector<HTMLElement>(':scope > .site-composition')
              ?.getBoundingClientRect();
            const width =
              result.size.widthPx ??
              (result.size.width / 100) * (r.width / ((normalized?.width || 100) / 100));
            const position =
              flow && host.dataset.flowInset
                ? {
                    x: Math.max(
                      0,
                      Math.min(
                        100,
                        ((r.left - flow.left + (handle.includes('w') ? r.width - width : 0)) /
                          Math.max(1, flow.width - width)) *
                          100,
                      ),
                    ),
                    y: Math.max(
                      0,
                      Math.min(
                        2400,
                        r.top -
                          flow.top +
                          (handle.includes('n') ? r.height - (result.size.height || r.height) : 0),
                      ),
                    ),
                  }
                : undefined;
            context.commit(id, result.size, result.related, position);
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
