'use client';
import './studio-interface.css';
import { createContext, useContext, type HTMLAttributes, type ReactNode, type Ref } from 'react';
import type { SiteBlock } from '@/lib/site-builder';
import kernel from '@/lib/studio-kernel.json';
import type { StudioPartName } from '@/lib/studio-interface';
export const StudioParts = createContext<Partial<Record<StudioPartName, ReactNode>> | null>(null);
export type StudioHost = HTMLAttributes<HTMLDivElement> & { ref?: Ref<HTMLDivElement> };
/** A functional component boundary: behaviour stays in its controller; composition is document data. */
export function StudioPart({ block, editing = false }: { block: SiteBlock; editing?: boolean }) {
  const parts = useContext(StudioParts),
    id = block.settings.interfacePart;
  if (!editing && parts && id) return <>{parts[id] ?? null}</>;
  return (
    <section className="panel interface-part-preview" data-interface-part={id || ''}>
      <strong>{block.title || (id && kernel.parts[id]) || 'Workspace panel'}</strong>
      <p>
        {id
          ? 'A working panel in its workspace; a schematic while editing the interface.'
          : 'Choose the functional panel in Properties.'}
      </p>
    </section>
  );
}
export function StudioFrame({
  block,
  children,
  host,
  editing = false,
}: {
  block: SiteBlock;
  children: ReactNode;
  host?: StudioHost;
  editing?: boolean;
}) {
  return (
    <div
      {...host}
      data-interface-frame={block.settings.interfaceFrame || 'unconfigured'}
      className={
        (host?.className || (editing ? 'interface-frame-preview' : 'interface-frame-standalone')) +
        ' interface-layout-' +
        (block.settings.interfaceLayout || 'standard')
      }
    >
      {children}
    </div>
  );
}
