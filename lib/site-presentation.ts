import type { SiteBlock, SiteDefinition } from './site-builder';
import type { CSSProperties } from 'react';
/** Explicit style capabilities avoid coupling CSS to browser serialization of inline styles. */
export function themeTreatments(theme: SiteDefinition['theme']) {
  return (
    Object.entries(theme.surfaces || {})
      .flatMap(([part, values]) =>
        Object.entries(values)
          .filter(([, value]) => !!value)
          .map(([property]) => part + '-' + property),
      )
      .join(' ') || undefined
  );
}
// Choose the higher-contrast label colour using WCAG relative luminance.
// An explicit button foreground always takes precedence.
function labelColour(background: string) {
  const [red, green, blue] = [1, 3, 5].map((offset) => {
    const value = parseInt(background.slice(offset, offset + 2), 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  const luminance = 0.2126 * red + 0.7152 * green + 0.0722 * blue;
  return 1.05 / (luminance + 0.05) > (luminance + 0.05) / 0.05 ? '#ffffff' : '#000000';
}
export function themeVariables(theme: SiteDefinition['theme']): CSSProperties {
  const surfaces = Object.fromEntries(
    Object.entries(theme.surfaces || {}).flatMap(([slot, v]) => [
      ...(v.background ? [[`--theme-${slot}-bg`, v.background]] : []),
      ...(v.foreground ? [[`--theme-${slot}-text`, v.foreground]] : []),
      ...(v.imageUrl ? [[`--theme-${slot}-image`, `url("${v.imageUrl}")`]] : []),
    ]),
  );
  return {
    ...surfaces,
    colorScheme:
      labelColour(theme.surfaces?.page?.background || theme.background) === '#000000'
        ? 'light'
        : 'dark',
    '--on-accent': labelColour(theme.surfaces?.button?.background || theme.accent),
    '--muted': 'color-mix(in srgb, var(--text) 76%, var(--bg))',
    '--line': 'color-mix(in srgb, var(--text) 18%, var(--bg))',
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
  return `site-block block-${block.kind} surface-${a.surface || 'plain'} align-${a.align || 'start'} space-${a.space || 'inherit'} device-${a.device || 'all'} mobile-columns-${a.mobileColumns || 'stack'} text-wrap-${block.settings.textWrap || 'none'}`;
}
