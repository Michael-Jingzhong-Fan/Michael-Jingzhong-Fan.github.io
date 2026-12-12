'use client';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import { themeVariables, themeTreatments } from '@/lib/site-presentation';
import type { SiteChrome } from '@/lib/site-builder';
import { Header, Footer } from './shell';
export function SiteFrame({
  site,
  base = '',
  children,
  root = false,
  onSelectChrome,
}: {
  site: SiteChrome;
  base?: string;
  children: ReactNode;
  root?: boolean;
  onSelectChrome?: (part: 'header' | 'footer') => void;
}) {
  const path = usePathname();
  if (
    root &&
    (path === '/' ||
      path === '/studio/themes' ||
      path.startsWith('/sites/') ||
      /^\/studio\/sites\/[^/]+\/preview(?:\/|$)/.test(path))
  )
    return <>{children}</>;
  const relative = base && path.startsWith(base) ? path.slice(base.length) || '/' : path;
  const rule = site.rules.find(
    (r) => r.path === relative || (r.section && relative.startsWith(r.path + '/')),
  );
  const activeSite = {
    ...site,
    navigation: rule ? rule.navigation : site.navigation,
    theme: {
      ...site.theme,
      footerStyle:
        rule?.footerStyle && rule.footerStyle !== 'inherit'
          ? rule.footerStyle
          : site.theme.footerStyle,
      navigationStyle:
        rule && rule.navigationStyle !== 'inherit'
          ? rule.navigationStyle
          : site.theme.navigationStyle,
    },
  };
  const theme: SiteChrome['theme'] =
    root && path.startsWith('/studio')
      ? {
          ...activeSite.theme,
          surfaces: undefined,
          background: '#111113',
          foreground: '#eee8e3',
          accent: '#d8b09b',
          surface: '#1c1b1e',
          font: 'serif',
          motion: 'full',
          navigationStyle: 'top',
          footerStyle: 'standard' as const,
          spacing: 'comfortable',
          radius: 'soft',
          typography: 'regular',
        }
      : activeSite.theme;
  const style = themeVariables(theme);
  return (
    <div
      className={`site-frame layout-${theme.navigationStyle} ${theme.motion === 'reduced' ? 'reduce-motion' : ''}`}
      data-treatments={themeTreatments(theme)}
      style={style}
    >
      {theme.navigationStyle !== 'none' && (
        <Header
          site={activeSite}
          base={base}
          onEdit={onSelectChrome ? () => onSelectChrome('header') : undefined}
        />
      )}
      <main id="main">{children}</main>
      {theme.footerStyle !== 'none' && (
        <Footer
          site={site}
          base={base}
          onEdit={onSelectChrome ? () => onSelectChrome('footer') : undefined}
        />
      )}
    </div>
  );
}
