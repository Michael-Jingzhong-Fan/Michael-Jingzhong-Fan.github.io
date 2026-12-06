import type { SiteBlock, SiteDefinition } from './site-builder';
import type { CSSProperties } from 'react';
export function themeVariables(theme: SiteDefinition['theme']): CSSProperties {
  return {
    '--bg': theme.background,
    '--text': theme.foreground,
    '--gold': theme.accent,
    '--panel': theme.surface,
    '--section-space':
      theme.spacing === 'compact' ? '12px' : theme.spacing === 'spacious' ? '48px' : '24px',
    '--section-radius':
      theme.radius === 'square' ? '0px' : theme.radius === 'rounded' ? '24px' : '10px',
    '--content-scale':
      theme.typography === 'small' ? '0.9' : theme.typography === 'large' ? '1.15' : '1',
    '--serif': theme.font === 'sans' ? 'var(--sans)' : "'Cormorant Garamond', Georgia, serif",
  } as CSSProperties;
}
export function blockClass(block: SiteBlock) {
  const a = block.settings.appearance || {};
  return `site-block block-${block.kind} surface-${a.surface || 'plain'} align-${a.align || 'start'} space-${a.space || 'inherit'} device-${a.device || 'all'} mobile-columns-${a.mobileColumns || 'stack'}`;
}
