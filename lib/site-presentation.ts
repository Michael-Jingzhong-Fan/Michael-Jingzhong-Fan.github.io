import type { SiteBlock } from './site-builder';
export function blockClass(block: SiteBlock) {
  const a = block.settings.appearance || {};
  return `site-block block-${block.kind} surface-${a.surface || 'plain'} align-${a.align || 'start'} space-${a.space || 'inherit'} device-${a.device || 'all'} mobile-columns-${a.mobileColumns || 'stack'}`;
}
