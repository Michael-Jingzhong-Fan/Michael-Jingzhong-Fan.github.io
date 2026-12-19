'use client';
import { useState, type ReactNode } from 'react';
/** Collapsing is presentation of an ordinary link group, never a separate menu data model. */
export function NavigationDisclosure({
  children,
  title,
  responsive,
  editing,
}: {
  children: ReactNode;
  title: string;
  responsive: boolean;
  editing: boolean;
}) {
  const [open, setOpen] = useState(false);
  if (responsive)
    return (
      <div
        className="navigation-disclosure"
        data-responsive
        data-editing={editing || undefined}
        data-open={editing || open || undefined}
        onClickCapture={(event) => {
          if (!editing && (event.target as Element).closest('a,[role="link"]')) setOpen(false);
        }}
      >
        <button
          type="button"
          aria-expanded={open}
          aria-label={open ? 'Close menu' : 'Open menu'}
          onClick={() => setOpen((value) => !value)}
        >
          {title}
        </button>
        <div className="navigation-disclosure-content">{children}</div>
      </div>
    );
  return (
    <details
      className="navigation-disclosure"
      data-responsive={responsive || undefined}
      data-editing={editing || undefined}
      open={editing || open}
      onToggle={(event) => setOpen(event.currentTarget.open)}
      onClickCapture={(event) => {
        if (!editing && (event.target as Element).closest('a,[role="link"]')) setOpen(false);
      }}
    >
      <summary aria-label={responsive ? (open ? 'Close menu' : 'Open menu') : undefined}>
        {title}
      </summary>
      <div className="navigation-disclosure-content">{children}</div>
    </details>
  );
}
