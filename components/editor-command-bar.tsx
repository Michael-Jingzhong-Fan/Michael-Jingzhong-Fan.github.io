'use client';
import type { ReactNode } from 'react';
/** The same document command geometry is used in every stage. Task controls live below it. */
export function EditorCommandBar({
  identity,
  children,
  commandsClassName = '',
}: {
  identity: ReactNode;
  children: ReactNode;
  commandsClassName?: string;
}) {
  return (
    <header className="design-toolbar compact-canvas-toolbar editor-command-bar">
      <div className="canvas-document-identity editor-document-identity">{identity}</div>
      <div className={'design-toolbar-actions editor-document-commands ' + commandsClassName}>
        {children}
      </div>
    </header>
  );
}
