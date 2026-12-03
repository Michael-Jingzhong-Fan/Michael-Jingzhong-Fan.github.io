'use client';
import type { SiteDefinition, SitePage } from '@/lib/site-builder';
import { pagePresentationLabels } from '@/lib/page-presentation';
import { walkBlocks } from '@/lib/site-library';
export function PagePresentationEditor({
  site,
  page,
  onChange,
}: {
  site: SiteDefinition;
  page: SitePage;
  onChange: (value: NonNullable<SitePage['presentation']>) => void;
}) {
  const parts = walkBlocks([
    ...(site.templates.find((t) => t.id === page.templateId)?.blocks || []),
    ...page.blocks,
  ]);
  return (
    <div className="form-grid">
      <p>
        The same presentation is used by page embeds and the palace. Link only controls display, not
        access to a published page.
      </p>
      <label>
        Default presentation
        <select
          value={page.presentation?.mode || 'auto'}
          onChange={(e) =>
            onChange({
              ...page.presentation,
              mode: e.target.value as NonNullable<SitePage['presentation']>['mode'],
            })
          }
        >
          {Object.entries(pagePresentationLabels).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <details open={page.presentation?.mode === 'component' ? true : undefined}>
        <summary>Choose a representative part</summary>
        <label>
          Representative component
          <select
            value={page.presentation?.blockId || ''}
            onChange={(e) =>
              onChange({
                mode: page.presentation?.mode || 'auto',
                ...(e.target.value ? { blockId: e.target.value } : {}),
              })
            }
          >
            <option value="">Choose automatically</option>
            {parts.map((b) => (
              <option key={b.id} value={b.id}>
                {b.title || b.kind}
              </option>
            ))}
          </select>
        </label>
      </details>
    </div>
  );
}
