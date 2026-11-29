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
  const theme =
    root && path.startsWith('/studio')
      ? {
          ...site.theme,
          background: '#111113',
          foreground: '#eee8e3',
          accent: '#d8b09b',
          surface: '#1c1b1e',
          font: 'serif',
          motion: 'full',
          navigationStyle: 'top',
        }
      : site.theme;
  const style = {
    '--bg': theme.background,
    '--text': theme.foreground,
    '--gold': theme.accent,
    '--panel': theme.surface,
    '--serif': theme.font === 'sans' ? 'var(--sans)' : "'Cormorant Garamond', Georgia, serif",
  } as CSSProperties;
  return (
    <div
      className={`site-frame layout-${theme.navigationStyle} ${theme.motion === 'reduced' ? 'reduce-motion' : ''}`}
      style={style}
    >
      <Header site={site} base={base} />
      <main id="main">{children}</main>
      <Footer site={site} base={base} />
    </div>
  );
}
