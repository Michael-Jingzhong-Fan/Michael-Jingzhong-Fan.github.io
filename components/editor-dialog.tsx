'use client';
import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { modifierKey } from '@/lib/editor-shortcuts';
/** Native modal focus containment and restoration, shared by entry authoring surfaces. */
export function EditorDialog({
  children,
  label,
  close,
  compact = false,
}: {
  children: ReactNode;
  label: string;
  close: () => void;
  compact?: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog
      ref={dialog}
      className={'editor-dialog' + (compact ? ' compact-editor-dialog' : '')}
      aria-label={label}
      onKeyDown={(event) => {
        // A modal owns its shortcuts; unhandled Save must not reach an underlying editor.
        event.stopPropagation();
        event.nativeEvent.stopImmediatePropagation();
        if (modifierKey(event.nativeEvent, 's')) event.preventDefault();
      }}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
    >
      {children}
    </dialog>
  );
}
