import type { Metadata, Viewport } from 'next';
import { SiteFrame } from '@/components/site-frame';
import { siteChrome } from '@/lib/site-builder';
import { siteDefinition } from '@/lib/server';
import './globals.css';
import '@/components/editor-dialog.css';
import '@/components/spatial-workspace.css';
import '@/components/document-library.css';
import '@/components/workspace-usability.css';
import '@/components/page-connections.css';
import '@/components/editor-chrome.css';
import '@/components/palace-rooms.css';
import { Dictation } from '@/components/dictation';
import { ReleaseControls } from '@/components/release-controls';
import { WorkspaceContext } from '@/components/workspace-context';
export const metadata: Metadata = {
  metadataBase: new URL(process.env.SITE_URL || 'https://michaelfan.dev'),
  title: { default: 'The In-Between · Michael Fan', template: '%s · The In-Between' },
  description: 'Thoughts, keepsakes, and the spaces between. A personal collection by Michael Fan.',
  icons: { icon: '/icon.svg' },
  alternates: { types: { 'application/rss+xml': '/feed.xml' } },
};
export const viewport: Viewport = { themeColor: '#111113', colorScheme: 'dark' };
export const dynamic = 'force-dynamic';
export default async function Layout({ children }: { children: React.ReactNode }) {
  const record = await siteDefinition();
  if (!record) throw new Error('The main site definition is missing');
  return (
    <html lang="en">
      <body>
        <WorkspaceContext>
          <a href="#main" className="skip-link">
            Skip to content
          </a>
          <SiteFrame site={siteChrome(record.site)} root>
            {children}
          </SiteFrame>
          <ReleaseControls />
          <Dictation />
        </WorkspaceContext>
      </body>
    </html>
  );
}
