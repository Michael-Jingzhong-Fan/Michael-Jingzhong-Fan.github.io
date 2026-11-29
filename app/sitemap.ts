import type { MetadataRoute } from 'next';
import { entries, memories } from '@/lib/server';
export const dynamic = 'force-dynamic';
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const root = process.env.SITE_URL || 'https://michaelfan.dev';
  const [e, m] = await Promise.all([entries(), memories()]);
  return [
    ...['', '/journal', '/collections', '/about', '/palace', '/observatory'].map((path) => ({
      url: root + path,
    })),
    ...e.map((e) => ({ url: `${root}/journal/${e.slug}`, lastModified: e.updatedAt })),
    ...m.map((m) => ({ url: `${root}/memories/${m.id}`, lastModified: m.updatedAt })),
  ];
}
