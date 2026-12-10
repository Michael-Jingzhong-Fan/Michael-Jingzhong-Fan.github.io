'use client';
import { siteHref } from '@/lib/site-links';
/** Shared frame policy for ordinary palace previews and wall projections. */
export function PagePresentationFrame({
  href,
  siteId,
  path,
  title,
  base,
  className,
}: {
  href?: string;
  siteId: string;
  path: string;
  title: string;
  base: string;
  className?: string;
}) {
  const route = base.startsWith('/studio/') ? base : '/sites/' + siteId;
  return (
    <iframe
      data-page-presentation
      className={className}
      title={title + ' embedded preview'}
      src={href || siteHref(route, path) + '?presentation=1'}
      sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox allow-modals allow-downloads"
      allow="camera; microphone; fullscreen"
      referrerPolicy="same-origin"
    />
  );
}
