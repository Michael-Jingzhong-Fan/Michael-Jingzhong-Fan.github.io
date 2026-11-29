import type { Metadata, Viewport } from 'next';
import { Header, Footer } from '@/components/shell';
import './globals.css';
import { ReleaseControls } from '@/components/release-controls';
export const metadata: Metadata = {
  metadataBase: new URL(process.env.SITE_URL || 'https://michaelfan.dev'),
  title: { default: 'The In-Between · Michael Fan', template: '%s · The In-Between' },
  description: 'Thoughts, keepsakes, and the spaces between. A personal collection by Michael Fan.',
  icons: { icon: '/icon.svg' },
  alternates: { types: { 'application/rss+xml': '/feed.xml' } },
};
export const viewport: Viewport = { themeColor: '#111113', colorScheme: 'dark' };
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <a href="#main" className="skip-link">
          Skip to content
        </a>
        <Header />
        <main id="main">{children}</main>
        <Footer />
        <ReleaseControls />
      </body>
    </html>
  );
}
