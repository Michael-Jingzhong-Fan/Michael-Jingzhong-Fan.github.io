import { z } from 'zod';
import { address } from './contracts';
import type { PalaceItem } from './palace-items';
import { palaceLayout, defaultPalace } from './palace-layout';
import type { SiteDefinition } from './site-builder';
import { expandSnippets } from './site-library';
import { pagePreview } from './page-presentation';
export const websitePalaceSchema = z
  .strictObject({
    layout: palaceLayout,
    pages: z
      .record(z.uuid(), address)
      .refine(
        (v) =>
          Object.keys(v).length <= 200 && new Set(Object.values(v)).size === Object.keys(v).length,
      ),
  })
  .superRefine((v, c) => {
    if (Object.keys(v.layout.placements).some((id) => !v.pages[id]))
      c.addIssue({ code: 'custom', message: 'Every placed object needs a page' });
  });
export type WebsitePalace = z.infer<typeof websitePalaceSchema>;
export function arrangeWebsite(site: SiteDefinition): WebsitePalace {
  const result = structuredClone(site.pagePalace || { layout: defaultPalace, pages: {} });
  for (const page of site.pages) {
    if (Object.values(result.pages).includes(page.id)) continue;
    const id = crypto.randomUUID();
    result.pages[id] = page.id;
  }
  return result;
}
export function palacePages(site: SiteDefinition, palace: WebsitePalace): PalaceItem[] {
  return Object.entries(palace.pages).flatMap(([id, pageId]) => {
    const p = site.pages.find((p) => p.id === pageId);
    if (!p) return [];
    const blocks = expandSnippets(site, [
      ...(site.templates.find((t) => t.id === p.templateId)?.blocks || []),
      ...p.blocks,
    ]);
    const preview = pagePreview(p, blocks);
    return [
      {
        id,
        title: p.title,
        subtitle: p.path,
        note: preview.description.slice(0, 1000) || 'Open this page',
        room: 0,
        imageUrl: preview.imageUrl,
      },
    ];
  });
}
