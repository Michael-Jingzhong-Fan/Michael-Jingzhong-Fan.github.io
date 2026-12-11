import type { ReactNode } from 'react';
import type { SiteBlock } from '@/lib/site-builder';
/** A fixed-height object scrolls its content while selection handles remain outside the clip. */
export function ObjectBox({
  block,
  children,
}: {
  block: Pick<SiteBlock, 'settings'>;
  children: ReactNode;
}) {
  return (
    <div
      className="object-box-content"
      data-fixed-height={block.settings.sizing?.height !== undefined || undefined}
    >
      {children}
    </div>
  );
}
