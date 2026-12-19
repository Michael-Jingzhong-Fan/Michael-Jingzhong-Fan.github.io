'use client';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { editableMarkdown, editableCaret } from '@/lib/editable-text';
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
  const [contentKey, setContentKey] = useState(0);
  const [snapshot, setSnapshot] = useState<ReactNode>(children);
  const caret = useRef(value.length),
    editor = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    if (editing && editor.current) {
      editor.current.ownerDocument.defaultView?.focus();
      editor.current.focus({ preventScroll: true });
      editableCaret(editor.current, caret.current);
    }
  }, [editing]);
  const portal = useRef<HTMLDivElement>(null);
  const restoreFieldFocus = useRef(false);
  useLayoutEffect(() => {
    if (!editing && restoreFieldFocus.current) {
      restoreFieldFocus.current = false;
      portal.current?.querySelector<HTMLElement>('[role=button]')?.focus({ preventScroll: true });
    }
  }, [editing]);
  const plain = field === 'title' || typeof children === 'string';
  const Container = typeof children === 'string' ? 'span' : 'div';
  useEffect(
    // Inline writing owns pointer selection immediately. Puck's default waits
    // 200 ms after focus before suppressing drag, so a quick edit can start a
    // component drag and blur the writing field. The component's grab handle still moves it.
    () =>
      editId && portal.current
        ? registerOverlayPortal(portal.current, { disableDrag: true })
        : undefined,
    [editId],
  );
  function editorCaret(offset: number) {
    caret.current = offset;
  }
  function select(point?: { x: number; y: number }, direct = false, offset?: number) {
    if (!editId) return;
    const element = portal.current;
    if (!point)
      element?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
    let caret = value.length;
    if (point && element) {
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
    // Keep the rendered tree in place; editing must never substitute a differently sized textarea.
    setSnapshot(children);
    editorCaret(caret);
    const api = getPuck(),
      selector = api.getSelectorForId(editId);
    if (selector)
      api.dispatch({ type: 'setUi', ui: { itemSelector: selector }, recordHistory: false });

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
  const blur = useCallback(() => {
    setEditing(false);
    setContentKey((k) => k + 1);
  }, []);
  const finish = useCallback(() => {
    restoreFieldFocus.current = true;
    setEditing(false);
    setContentKey((k) => k + 1);
  }, []);
  if (!target) return <>{children}</>;
  if (!value && !editing)
    return (
      <span className="canvas-empty-text" data-canvas-guidance>
        {field === 'title' ? 'Add a heading' : 'Add writing'}
      </span>
    );
  return (
    <Container
      ref={portal}
      className={'canvas-inline-field' + (editing ? ' is-writing' : '')}
      data-inline-field={field}
    >
      <Container
        key={contentKey}
        ref={(node) => {
          editor.current = node;
        }}
        role={editing ? 'textbox' : 'button'}
        contentEditable={editing}
        data-maxlength={field === 'title' ? 180 : 20000}
        data-plain-editor={plain || undefined}
        suppressContentEditableWarning
        tabIndex={0}
        aria-multiline={editing || undefined}
        aria-label={field === 'title' ? 'Edit heading directly' : 'Edit text directly'}
        onBeforeInput={(e) => {
          if (!editing) return;
          const el = e.currentTarget,
            selection = el.ownerDocument.getSelection();
          const last = el.lastChild;
          if (
            selection?.anchorNode === el &&
            selection.anchorOffset === el.childNodes.length &&
            last?.textContent
          )
            editableCaret(el, Number.MAX_SAFE_INTEGER);
        }}
        onInput={(e) => {
          if (!editing || e.nativeEvent.isComposing) return;
          change(
            editableMarkdown(
              e.currentTarget,
              plain || !!getPuck().getItemById(editId!)?.props.settings?.plainText,
            ).slice(0, field === 'title' ? 180 : 20000),
          );
        }}
        onCompositionEnd={(e) => {
          if (editing)
            change(
              editableMarkdown(
                e.currentTarget,
                plain || !!getPuck().getItemById(editId!)?.props.settings?.plainText,
              ),
            );
        }}
        onBlur={(e) => {
          if (editing && !e.currentTarget.dataset.dictationActive) blur();
        }}
        onClickCapture={(e) => {
          if (editing) return;
          e.preventDefault();
          e.stopPropagation();
          select({ x: e.clientX, y: e.clientY });
        }}
        onDoubleClick={(e) => {
          if (editing) return;
          e.preventDefault();
          e.stopPropagation();
        }}
        onKeyDown={(e) => {
          if (editing) {
            if ((e.ctrlKey || e.metaKey) && ['End', 'Home'].includes(e.key)) {
              e.preventDefault();
              e.stopPropagation();
              e.nativeEvent.stopImmediatePropagation();
              editableCaret(e.currentTarget, e.key === 'End' ? Number.MAX_SAFE_INTEGER : 0);
              return;
            }
            if (e.key === 'Escape' || ((e.ctrlKey || e.metaKey) && e.key === 'Enter')) {
              e.preventDefault();
              e.stopPropagation();
              e.nativeEvent.stopImmediatePropagation();
              finish();
            }
            return;
          }
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            e.stopPropagation();
            select(undefined, true);
          }
        }}
      >
        {editing ? snapshot : children}
      </Container>
    </Container>
  );
}
