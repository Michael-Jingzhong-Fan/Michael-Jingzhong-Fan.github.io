'use client';
import { usePathname } from 'next/navigation';
import type { CSSProperties, ReactNode } from 'react';
import type { SiteChrome } from '@/lib/site-builder';
import { Header, Footer } from './shell';
export function SiteFrame({
  site,
  base = '',
  children,
  root = false,
}: {
  site: SiteChrome;
  base?: string;
  children: ReactNode;
  root?: boolean;
}) {
  const path = usePathname();
  if (root && (path.startsWith('/sites/') || /^\/studio\/sites\/[^/]+\/preview(?:\/|$)/.test(path)))
    return <>{children}</>;
  const relative = base && path.startsWith(base) ? path.slice(base.length) || '/' : path;
  const rule = site.rules.find(
    (r) => r.path === relative || (r.section && relative.startsWith(r.path + '/')),
  );
  const activeSite = {
    ...site,
    navigation: rule?.navigation.length ? rule.navigation : site.navigation,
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
  const theme =
    root && path.startsWith('/studio')
      ? {
          ...activeSite.theme,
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
  const style = {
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
  return (
    <div
      className={`site-frame layout-${theme.navigationStyle} ${theme.motion === 'reduced' ? 'reduce-motion' : ''}`}
      style={style}
    >
      {theme.navigationStyle !== 'none' && <Header site={activeSite} base={base} />}
      <main id="main">{children}</main>
      {theme.footerStyle !== 'none' && <Footer site={site} base={base} />}
    </div>
  );
}
