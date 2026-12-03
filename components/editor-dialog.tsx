'use client';
import { useEffect, useRef, type ReactNode } from 'react';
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
  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog
      ref={dialog}
      className={'editor-dialog' + (compact ? ' compact-editor-dialog' : '')}
      aria-label={label}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
    >
      {children}
    </dialog>
  );
}
