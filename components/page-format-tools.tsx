'use client';
import type { SiteDefinition, SitePage } from '@/lib/site-builder';
import { detachPage, formatBase, restoreFormat, linkPageFormat } from '@/lib/page-formats';
import { walkBlocks } from '@/lib/site-library';
export function PageFormatTools({
  site,
  page,
  onChange,
  onEditShared,
  open = false,
}: {
  site: SiteDefinition;
  page: SitePage;
  onChange: (site: SiteDefinition) => void;
  onEditShared: (id: string) => void;
  open?: boolean;
}) {
  const parent = site.pages.find((p) => p.id === page.formatLink?.parentId),
    base = formatBase(site, page),
    family = site.pages.filter((p) => formatBase(site, p).id === base.id);
  function change(next: SitePage) {
    onChange({ ...site, pages: site.pages.map((p) => (p.id === page.id ? next : p)) });
  }
  return (
    <details open={open || undefined} className="page-format-tools">
      <summary>Shared layout options</summary>
      <p>
        {parent
          ? `This page follows the layout of ${parent.title}. Its text and pictures are independent.`
          : `This page has its own base layout${family.length > 1 ? `, used by ${family.length} pages` : ''}.`}
      </p>
      {family.length > 1 && (
        <button onClick={() => onEditShared(base.id)}>
          Edit layout for {family.length} matching pages
        </button>
      )}
      {parent && (
        <>
          <button onClick={() => onChange(detachPage(site, page.id))}>
            Use an independent layout for this page
          </button>
          {!!page.formatLink?.fragments.length && (
            <>
              <p>{page.formatLink.fragments.length} components keep local formatting.</p>
              <button
                onClick={() => {
                  if (
                    window.confirm(
                      'Restore the shared formatting? Existing text and pictures will be kept.',
                    )
                  )
                    change(restoreFormat(site, page));
                }}
              >
                Use shared formatting again
              </button>
              <ul>
                {page.formatLink.fragments.map((id) => (
                  <li key={id}>
                    {id === '@frame'
                      ? 'Page menus and frame'
                      : walkBlocks(parent.blocks).find((b) => b.id === id)?.title ||
                        'Local component exception'}
                    <button onClick={() => change(restoreFormat(site, page, [id]))}>
                      Reconnect this component
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
        </>
      )}
      <details>
        <summary>Choose a different base layout</summary>
        <label>
          Base page
          <select
            value={parent?.id || ''}
            onChange={(e) => {
              const selected = site.pages.find((p) => p.id === e.target.value);
              if (!selected) {
                onChange(detachPage(site, page.id));
                return;
              }
              if (
                window.confirm(
                  'Match this layout while keeping existing content where component types match?',
                )
              )
                change(linkPageFormat(site, page, selected));
            }}
          >
            <option value="">Independent layout</option>
            {site.pages
              .filter((p) => {
                if (p.id === page.id) return false;
                const seen = new Set([p.id]);
                let next = p;
                while (next.formatLink) {
                  if (next.formatLink.parentId === page.id) return false;
                  const parent = site.pages.find((p) => p.id === next.formatLink!.parentId);
                  if (!parent || seen.has(parent.id)) break;
                  seen.add(parent.id);
                  next = parent;
                }
                return true;
              })
              .map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title}
                </option>
              ))}
          </select>
        </label>
      </details>
      <details>
        <summary>Layout families in this document</summary>
        <ul>
          {site.pages.map((p) => (
            <li key={p.id}>
              {p.title} —{' '}
              {p.formatLink
                ? `follows ${site.pages.find((x) => x.id === p.formatLink!.parentId)?.title}`
                : 'base layout'}
            </li>
          ))}
        </ul>
      </details>
    </details>
  );
}
