'use client';
import {
  createContext,
  memo,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { registerOverlayPortal, useGetPuck } from '@puckeditor/core';
export const InlineEditingContext = createContext<(id: string) => boolean | void>(() => {});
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
}: {
  id: string;
  field: 'title' | 'text';
  value: string;
  children: ReactNode;
}) {
  const getPuck = useGetPuck();
  const target = useContext(CanvasFieldTargetContext)(id, field);
  const editId = target?.id,
    input = target?.input;
  const editingStarted = useContext(InlineEditingContext);
  const [editing, setEditing] = useState(false);
  const [initial, setInitial] = useState(value);
  const portal = useRef<HTMLDivElement>(null);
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
  function select() {
    if (!editId) return;
    if (editingStarted(editId) === false) return;
    const api = getPuck(),
      selector = api.getSelectorForId(editId);
    if (selector)
      api.dispatch({ type: 'setUi', ui: { itemSelector: selector }, recordHistory: false });
    setInitial(value);
    setEditing(true);
  }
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
    setEditing(false);
    requestAnimationFrame(() =>
      portal.current?.querySelector<HTMLElement>('[role=button]')?.focus({ preventScroll: true }),
    );
  }, []);
  if (!target) return <>{children}</>;
  return (
    <Container
      ref={portal}
      className={'canvas-inline-field' + (editing ? ' is-writing' : '')}
      data-inline-field={field}
    >
      {editing ? (
        <NativeCanvasInput
          initial={initial}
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
            select();
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              e.stopPropagation();
              select();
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
  field,
  change,
  blur,
  finish,
}: {
  initial: string;
  field: 'title' | 'text';
  change: (value: string) => void;
  blur: () => void;
  finish: () => void;
}) {
  return (
    <textarea
      autoFocus
      aria-disabled={false}
      aria-label={field === 'title' ? 'Edit heading directly' : 'Edit text directly'}
      defaultValue={initial}
      rows={field === 'title' ? 2 : Math.min(12, Math.max(3, initial.split('\n').length))}
      maxLength={field === 'title' ? 180 : 20000}
      onClick={(e) => e.stopPropagation()}
      onChange={(e) => change(e.target.value)}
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
