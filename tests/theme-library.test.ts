import { test } from 'node:test';
import assert from 'node:assert/strict';
import { blankSite, siteThemeSchema } from '../lib/site-builder';
import { themeVariables } from '../lib/site-presentation';
import { applySavedTheme, themePresets } from '../lib/theme-library';
test('partial theme treatments inherit defaults and applying a skin preserves navigation, content and motion choices', () => {
  const site = blankSite('skin', 'Skin');
  site.theme.navigationStyle = 'sidebar';
  site.theme.motion = 'reduced';
  site.theme.footerStyle = 'none';
  const next = siteThemeSchema.parse({
    ...site.theme,
    navigationStyle: 'top',
    motion: 'full',
    background: '#102030',
    surfaces: { header: { foreground: '#fedcba' } },
  });
  const applied = applySavedTheme(site.theme, next);
  assert.equal(applied.navigationStyle, 'sidebar');
  assert.equal(applied.footerStyle, 'none');
  assert.equal(applied.motion, 'reduced');
  assert.equal(applied.background, '#102030');
  assert.equal(
    themeVariables(applied)['--theme-header-text' as keyof ReturnType<typeof themeVariables>],
    '#fedcba',
  );
  assert.equal(
    Object.keys(themeVariables(applied)).some((k) => k === '--theme-button-bg'),
    false,
  );
  assert.equal(site.theme.background, '#111113');
  assert.equal(
    siteThemeSchema.safeParse({ ...next, surfaces: { unknown: { background: '#000000' } } })
      .success,
    false,
  );
});

test('accent labels keep contrast when changing palettes or just the button background', () => {
  const label = (theme: (typeof themePresets)[number]['theme']) =>
    themeVariables(theme)['--on-accent' as keyof ReturnType<typeof themeVariables>];
  const paper = themePresets.find((p) => p.id === 'paper')!.theme;

  assert.equal(label(paper), '#ffffff');
  assert.equal(themeVariables(paper).colorScheme, 'light');
  assert.equal(themeVariables({ ...paper, background: '#111113' }).colorScheme, 'dark');
  assert.equal(label({ ...paper, surfaces: { button: { background: '#efefef' } } }), '#000000');
});
