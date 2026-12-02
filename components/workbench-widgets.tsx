'use client';
import dynamic from 'next/dynamic';
import { ContentExplorer } from './content-explorer';
import { MediaLibrary } from './media-library';
import { PersonalInbox } from './personal-inbox';
const Authoring = dynamic(() => import('./authoring-home').then((m) => m.AuthoringHome), {
  ssr: false,
  loading: () => <p>Opening writing workspace…</p>,
});
const Workshop = dynamic(() => import('./site-workshop').then((m) => m.SiteWorkshop), {
  ssr: false,
  loading: () => <p>Opening website builder…</p>,
});
export function WorkbenchWidget({ kind, siteId }: { kind: string; siteId: string }) {
  if (kind === 'authoring') return <Authoring initialSiteId={siteId} />;
  if (kind === 'site-workshop') return <Workshop initialSiteId={siteId} />;
  if (kind === 'content-search') return <ContentExplorer site={siteId} />;
  if (kind === 'media-library') return <MediaLibrary site={siteId} />;
  if (kind === 'personal-inbox') return <PersonalInbox />;
  return null;
}
