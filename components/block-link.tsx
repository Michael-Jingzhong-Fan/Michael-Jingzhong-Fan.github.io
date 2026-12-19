'use client';
import { useRouter } from 'next/navigation';
import type { CSSProperties, ReactNode } from 'react';
/** A link capability never nests anchors around interactive applications or other links. */
export function BlockLink({
  href,
  children,
  label,
  id,
  className = '',
  style,
}: {
  href: string;
  children: ReactNode;
  label?: string;
  id?: string;
  className?: string;
  style?: CSSProperties;
}) {
  const router = useRouter();
  const open = (newTab = false) => {
    if (newTab) {
      window.open(href, '_blank', 'noopener,noreferrer');
      return;
    }
    if (href.startsWith('/')) router.push(href);
    else location.assign(href);
  };
  return (
    <div
      id={id}
      style={style}
      data-section-id={id}
      className={className + ' linked-object'}
      role="link"
      tabIndex={0}
      aria-label={label}
      onClick={(e) => {
        if (e.defaultPrevented) return;
        const interactive = (e.target as Element).closest(
          'a,button,summary,input,textarea,select,video,audio,[role=link],[role=button],[contenteditable=true]',
        );
        if (interactive && interactive !== e.currentTarget) return;
        e.stopPropagation();
        open(e.ctrlKey || e.metaKey || e.shiftKey);
      }}
      onAuxClick={(e) => {
        if (e.defaultPrevented || e.button !== 1) return;
        const interactive = (e.target as Element).closest(
          'a,button,summary,input,textarea,select,video,audio,[role=link],[role=button],[contenteditable=true]',
        );
        if (interactive && interactive !== e.currentTarget) return;
        e.preventDefault();
        e.stopPropagation();
        open(true);
      }}
      onKeyDown={(e) => {
        if (e.target === e.currentTarget && e.key === 'Enter') {
          e.preventDefault();
          e.stopPropagation();
          open(e.ctrlKey || e.metaKey || e.shiftKey);
        }
      }}
    >
      {children}
    </div>
  );
}
