export const personalKinds = [
  'journal-feed',
  'keepsake-feed',
  'personal-dashboard',
  'memory-palace',
  'personal-entry-tools',
  'personal-artwork',
];
import features from './personal-features.json';
import templates from './personal-templates.json';
import type { SiteBlock, SiteDefinition } from './site-builder';
export function personalFeatureBlocks(block: SiteBlock): SiteBlock[] {
  let hash = 2166136261;
  for (const char of block.id) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  const prefix = 'compiled-' + (hash >>> 0).toString(16) + '-';
  const prepare = (raw: unknown): SiteBlock => {
    const b = raw as SiteBlock;
    return { ...b, id: prefix + b.id, children: (b.children || []).map(prepare) };
  };
  return features[block.feature].map(prepare);
}
/** Legacy native-page macros lower into the same editable graph as newly authored pages. */
export function lowerLegacyFeatures(site: SiteDefinition): SiteDefinition {
  let changed = false;
  function lower(blocks: SiteBlock[]): SiteBlock[] {
    return blocks.map((block) => {
      if (block.kind !== 'feature') return { ...block, children: lower(block.children) };
      changed = true;
      return {
        ...block,
        kind: 'layout',
        title: '',
        settings: { ...block.settings, columns: 1 },
        children: personalFeatureBlocks(block),
      };
    });
  }
  const pages = site.pages.map((p) => ({ ...p, blocks: lower(p.blocks) }));
  const layouts = site.templates.map((t) => ({ ...t, blocks: lower(t.blocks) }));
  if (site.id === 'main')
    for (const t of templates)
      if (!layouts.some((v) => v.id === t.id)) {
        layouts.push(structuredClone(t) as SiteDefinition['templates'][number]);
        changed = true;
      }
  return changed ? { ...site, schemaVersion: 2, pages, templates: layouts } : site;
}
export function personalTemplate(id: 'journal-entry' | 'keepsake-entry') {
  return structuredClone(
    templates.find((t) => t.id === id)!,
  ) as SiteDefinition['templates'][number];
}
