import { NavigationDisclosure } from './navigation-disclosure';
import { TextFlowFrame } from './text-flow-frame';
import type { ReactNode } from 'react';
import type { SiteBlock } from '@/lib/site-builder';
/** Position is a group capability; its children remain ordinary editable objects. */
export function PageGroupFrame({
  block,
  children,
  className = '',
  editing = false,
}: {
  block: SiteBlock;
  children: ReactNode;
  className?: string;
  editing?: boolean;
}) {
  if (block.settings.textFlow)
    return (
      <TextFlowFrame block={block} className={className}>
        {children}
      </TextFlowFrame>
    );
  const edge = block.settings.navigationEdge;
  const styled = edge !== undefined && block.settings.directoryMode !== 'previews';
  const vertical =
    edge === 'left' || edge === 'right' || (edge === 'flow' && block.layout === 'list');
  const content = (
    <div className={className} data-text-flow={block.settings.textFlow || undefined}>
      {children}
    </div>
  );
  if (!styled) return content;
  return (
    <nav
      aria-label={block.title || 'Page links'}
      data-edge={edge}
      data-site-header={block.settings.siteHeader || undefined}
      className={`navigation-dock editable-page-group ${vertical ? 'navigation-vertical' : 'navigation-horizontal'} ${block.settings.navigationSticky ? 'navigation-sticky' : ''}`}
    >
      {['collapsible', 'responsive'].includes(block.settings.navigationMode || '') ? (
        <NavigationDisclosure
          editing={editing}
          responsive={block.settings.navigationMode === 'responsive'}
          title={block.title || 'Menu'}
        >
          {content}
        </NavigationDisclosure>
      ) : (
        content
      )}
    </nav>
  );
}
