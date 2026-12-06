'use client';
import type { SiteDefinition } from '@/lib/site-builder';
import { SiteLinkPicker } from './site-link-picker';
type Links = SiteDefinition['navigation'];
/** Editing an inherited menu materialises one local override only when it changes. */
export function NavigationLinksEditor({
  value,
  defaults,
  site,
  onChange,
}: {
  value?: Links;
  defaults: Links;
  site?: Pick<SiteDefinition, 'pages'>;
  onChange: (links: Links | undefined) => void;
}) {
  const links = value ?? defaults;
  return (
    <div className="navigation-links-editor form-grid">
      <label className="inline">
        <input
          type="checkbox"
          checked={value === undefined}
          onChange={(e) => onChange(e.target.checked ? undefined : structuredClone(defaults))}
        />
        Use the shared website menu
      </label>
      {links.map((link, index) => (
        <section
          key={index}
          className="navigation-link-row"
          aria-label={'Menu link ' + (index + 1)}
        >
          <label>
            Link label
            <input
              value={link.label}
              maxLength={80}
              onChange={(e) =>
                onChange(links.map((n, i) => (i === index ? { ...n, label: e.target.value } : n)))
              }
            />
          </label>
          <SiteLinkPicker
            site={site || { pages: [] }}
            value={link.path}
            pageId={site?.pages.find((p) => p.path === link.path)?.id}
            onChange={(path) => onChange(links.map((n, i) => (i === index ? { ...n, path } : n)))}
          />
          <button type="button" onClick={() => onChange(links.filter((_, i) => i !== index))}>
            Remove link {index + 1}
          </button>
        </section>
      ))}
      <button
        type="button"
        disabled={links.length >= 16}
        onClick={() => onChange([...links, { label: 'New link', path: '/' }])}
      >
        Add menu link
      </button>
      <small>Editing these links customises this menu. Other pages keep their shared menu.</small>
    </div>
  );
}
