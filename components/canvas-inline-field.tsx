'use client';
import {
  createContext,
  memo,
  useCallback,
  useContext,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { registerOverlayPortal, useGetPuck } from '@puckeditor/core';
export const InlineEditingContext = createContext<(id: string) => boolean | void>(() => {});
export const CanvasSelectionContext = createContext<
  (
    id: string,
    options?: {
      direct?: boolean;
      promote?: boolean;
      field?: 'title' | 'text';
      caret?: number;
      property?: 'imageUrl';
    },
  ) => boolean
>(() => true);
export const InlineRequestContext = createContext<{
  request: { id: string; field: 'title' | 'text'; caret?: number } | null;
  done: () => void;
}>({ request: null, done: () => {} });
export type CanvasFieldTarget = (
  id: string,
  field: 'title' | 'text',
) => { id: string; input?: string } | null;
export const CanvasFieldTargetContext = createContext<CanvasFieldTarget>((id) => ({ id }));
/** The document owns text; the browser owns caret, selection and native typing history. */
export function CanvasInlineField({
  id,
  field,
  value,
  children,
  selectOnly = false,
}: {
  id: string;
  field: 'title' | 'text';
  value: string;
  children: ReactNode;
  selectOnly?: boolean;
}) {
  const getPuck = useGetPuck();
  const target = useContext(CanvasFieldTargetContext)(id, field);
  const editId = target?.id,
    input = target?.input;
  const editingStarted = useContext(InlineEditingContext);
  const selectComponent = useContext(CanvasSelectionContext);
  const [editing, setEditing] = useState(false);
  const [initial, setInitial] = useState(value);
  const [placement, setPlacement] = useState({ height: 0, caret: value.length });
  const portal = useRef<HTMLDivElement>(null);
  const restoreFieldFocus = useRef(false);
  useLayoutEffect(() => {
    if (!editing && restoreFieldFocus.current) {
      restoreFieldFocus.current = false;
      portal.current?.querySelector<HTMLElement>('[role=button]')?.focus({ preventScroll: true });
    }
  }, [editing]);
  const Container = typeof children === 'string' ? 'span' : 'div';
  useEffect(
    // Inline writing owns pointer selection immediately. Puck's default waits
    // 200 ms after focus before suppressing drag, so a quick edit can start a
    // component drag and blur the textarea. The component's grab handle still moves it.
    () =>
      editId && portal.current
        ? registerOverlayPortal(portal.current, { disableDrag: true })
        : undefined,
    [editId],
  );
  function select(point?: { x: number; y: number }, direct = false, offset?: number) {
    if (!editId) return;
    const element = portal.current;
    if (!point)
      element?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
    let caret = value.length;
    if (point && element && element.textContent === value) {
      const document = element.ownerDocument;
      const position = document.caretPositionFromPoint?.(point.x, point.y);
      const range = document.createRange();
      if (position && element.contains(position.offsetNode)) {
        range.selectNodeContents(element);
        range.setEnd(position.offsetNode, position.offset);
        caret = range.toString().length;
      } else {
        const at = (
          document as Document & { caretRangeFromPoint?: (x: number, y: number) => Range | null }
        ).caretRangeFromPoint?.(point.x, point.y);
        if (at && element.contains(at.startContainer)) {
          range.selectNodeContents(element);
          range.setEnd(at.startContainer, at.startOffset);
          caret = range.toString().length;
        }
      }
    }
    caret = offset ?? caret;
    if (!selectComponent(editId, { direct, field, caret })) return;
    if (selectOnly) return;
    if (editingStarted(editId) === false) return;
    setPlacement({ height: element?.getBoundingClientRect().height || 0, caret });
    const api = getPuck(),
      selector = api.getSelectorForId(editId);
    if (selector)
      api.dispatch({ type: 'setUi', ui: { itemSelector: selector }, recordHistory: false });
    setInitial(value);
    setEditing(true);
  }
  const requested = useContext(InlineRequestContext);
  const startRequested = useEffectEvent(() => {
    select(undefined, true, requested.request?.caret);
    requested.done();
  });
  useEffect(() => {
    if (
      !requested.request ||
      requested.request.id !== editId ||
      requested.request.field !== field ||
      input ||
      selectOnly
    )
      return;
    let active = true;
    queueMicrotask(() => {
      if (active) startRequested();
    });
    return () => {
      active = false;
    };
  }, [requested.request, editId, field, input, selectOnly]);
  const change = useCallback(
    (next: string) => {
      if (!editId) return;
      const api = getPuck(),
        node = api.getItemById(editId),
        selector = api.getSelectorForId(editId);
      if (node && selector)
        api.dispatch({
          type: 'replace',
          destinationZone: selector.zone || 'root:default-zone',
          destinationIndex: selector.index,
          data: {
            ...node,
            props: input
              ? {
                  ...node.props,
                  settings: {
                    ...node.props.settings,
                    overrides: { ...node.props.settings?.overrides, [input]: next },
                  },
                }
              : { ...node.props, [field]: next },
          },
        });
    },
    [getPuck, editId, input, field],
  );
  const blur = useCallback(() => setEditing(false), []);
  const finish = useCallback(() => {
    restoreFieldFocus.current = true;
    setEditing(false);
  }, []);
  if (!target) return <>{children}</>;
  if (!value && !editing)
    return (
      <span className="canvas-empty-text" data-canvas-guidance>
        {field === 'title' ? 'Add a heading in Content' : 'Add writing in Content'}
      </span>
    );
  return (
    <Container
      ref={portal}
      className={'canvas-inline-field' + (editing ? ' is-writing' : '')}
      data-inline-field={field}
    >
      {editing ? (
        <NativeCanvasInput
          initial={initial}
          placement={placement}
          field={field}
          change={change}
          blur={blur}
          finish={finish}
        />
      ) : (
        <span
          role="button"
          aria-disabled={false}
          tabIndex={0}
          aria-label={field === 'title' ? 'Edit heading directly' : 'Edit text directly'}
          onClickCapture={(e) => {
            e.preventDefault();
            e.stopPropagation();
            select({ x: e.clientX, y: e.clientY });
          }}
          onDoubleClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            // Each click has already advanced one level. Keep native/Puck
            // double-click handlers from skipping the entered group.
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              e.stopPropagation();
              select(undefined, true);
            }
          }}
        >
          {children || (
            <span className="canvas-empty-text">
              {field === 'title' ? 'Add a heading…' : 'Add text…'}
            </span>
          )}
        </span>
      )}
    </Container>
  );
}

/** Keep the native input mounted and untouched while the surrounding canvas rerenders. */
const NativeCanvasInput = memo(function NativeCanvasInput({
  initial,
  placement,
  field,
  change,
  blur,
  finish,
}: {
  initial: string;
  placement: { height: number; caret: number };
  field: 'title' | 'text';
  change: (value: string) => void;
  blur: () => void;
  finish: () => void;
}) {
  const input = useRef<HTMLTextAreaElement>(null);
  const size = useCallback(
    (element: HTMLTextAreaElement) => {
      element.style.height = '0px';
      element.style.height = Math.max(placement.height, element.scrollHeight) + 'px';
    },
    [placement.height],
  );
  useLayoutEffect(() => {
    const element = input.current;
    if (!element) return;
    size(element);
    element.focus({ preventScroll: true });
    element.setSelectionRange(placement.caret, placement.caret);
    // These entry props stay fixed while the browser owns subsequent typing and selection.
  }, [placement, size]);
  return (
    <textarea
      ref={input}
      aria-disabled={false}
      aria-label={field === 'title' ? 'Edit heading directly' : 'Edit text directly'}
      defaultValue={initial}
      rows={1}
      maxLength={field === 'title' ? 180 : 20000}
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
      onChange={(e) => {
        size(e.currentTarget);
        change(e.target.value);
      }}
      onBlur={blur}
      onKeyDown={(e) => {
        if (e.key === 'Escape' || ((e.ctrlKey || e.metaKey) && e.key === 'Enter')) {
          e.preventDefault();
          e.stopPropagation();
          finish();
        }
      }}
    />
  );
});
