import type { MetadataRoute } from 'next';
import { entries, memories, siteDefinition, siteIndex } from '@/lib/server';
import { siteBase } from '@/lib/site-builder';
export const dynamic = 'force-dynamic';
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const root = process.env.SITE_URL || 'https://michaelfan.dev';
  const [e, m, index] = await Promise.all([entries(), memories(), siteIndex()]);
  const sites = await Promise.all(index.map((s) => siteDefinition(s.id)));
  return [
    ...sites.flatMap((r) => {
      if (!r) return [];
      const base = root + siteBase(r.site.id);
      return [
        ...r.site.pages.map((p) => ({ url: base + p.path })),
        ...r.site.collections.flatMap((c) => [
          { url: base + c.path },
          ...c.items.map((i) => ({ url: base + c.path + '/' + i.id })),
        ]),
      ];
    }),
    ...e.map((e) => ({ url: `${root}/journal/${e.slug}`, lastModified: e.updatedAt })),
    ...m.map((m) => ({ url: `${root}/memories/${m.id}`, lastModified: m.updatedAt })),
  ];
}
