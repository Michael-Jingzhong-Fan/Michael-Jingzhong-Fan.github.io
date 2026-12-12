import { z } from 'zod';
import { siteThemeSchema, type SiteDefinition } from './site-builder';
export const savedTheme = z.object({
  id: z.string().uuid(),
  name: z.string(),
  theme: siteThemeSchema,
  revision: z.number().int().positive(),
});
export const savedThemes = z.object({ themes: z.array(savedTheme) });
/** A skin changes appearance, not the author's navigation layout or motion preference. */
export function applySavedTheme(
  current: SiteDefinition['theme'],
  next: SiteDefinition['theme'],
): SiteDefinition['theme'] {
  return {
    ...structuredClone(next),
    navigationStyle: current.navigationStyle,
    footerStyle: current.footerStyle,
    motion: current.motion,
  };
}
export const themePresets: { id: string; name: string; theme: SiteDefinition['theme'] }[] = [
  {
    id: 'rose',
    name: 'Rose gold',
    theme: {
      background: '#111113',
      foreground: '#eee8e3',
      accent: '#d8b09b',
      surface: '#1c1b1e',
      font: 'serif',
      motion: 'full',
      navigationStyle: 'top',
    },
  },
  {
    id: 'paper',
    name: 'Paper',
    theme: {
      background: '#f7f3ec',
      foreground: '#292622',
      accent: '#80553f',
      surface: '#ebe3d7',
      font: 'serif',
      motion: 'full',
      navigationStyle: 'top',
    },
  },
  {
    id: 'forest',
    name: 'Night garden',
    theme: {
      background: '#101c18',
      foreground: '#e7eee8',
      accent: '#a7c9aa',
      surface: '#1a2c24',
      font: 'sans',
      motion: 'full',
      navigationStyle: 'top',
    },
  },
];
