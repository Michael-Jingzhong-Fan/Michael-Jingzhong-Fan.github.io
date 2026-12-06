'use client';
import type { SiteDefinition } from '@/lib/site-builder';
export function SiteLinkPicker({
  site,
  value,
  pageId,
  onChange,
}: {
  site: Pick<SiteDefinition, 'pages'>;
  value: string;
  pageId?: string;
  onChange: (value: string, pageId?: string) => void;
}) {
  const selected = pageId && site.pages.some((p) => p.id === pageId) ? pageId : '';
  return (
    <div className="form-grid">
      <label>
        Link to a page
        <select
          value={selected}
          onChange={(e) => {
            const page = site.pages.find((p) => p.id === e.target.value);
            onChange(page?.path || '', page?.id);
          }}
        >
          <option value="">Custom address or external website</option>
          {site.pages.map((p) => (
            <option key={p.id} value={p.id}>
              {p.title} · {p.path}
            </option>
          ))}
        </select>
      </label>
      {!selected && (
        <label>
          Link address
          <input value={value} onChange={(e) => onChange(e.target.value)} />
        </label>
      )}
      <small>Page links follow the page when its address changes.</small>
    </div>
  );
}
