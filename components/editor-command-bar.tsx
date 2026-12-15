'use client';
import type { ReactNode } from 'react';
/** The same document command geometry is used in every stage. Task controls share its compact command row. */
export function EditorCommandBar({
  identity,
  workflow,
  children,
  commandsClassName = '',
}: {
  identity: ReactNode;
  workflow?: ReactNode;
  children: ReactNode;
  commandsClassName?: string;
}) {
  return (
    <header className="design-toolbar compact-canvas-toolbar editor-command-bar">
      <div className="canvas-document-identity editor-document-identity">
        {workflow}
        {identity}
      </div>
      <div className={'design-toolbar-actions editor-document-commands ' + commandsClassName}>
        {children}
      </div>
    </header>
  );
}
