import 'server-only';
import { cache } from 'react';
import { cookies } from 'next/headers';
import { z } from 'zod';
import { address, entrySchema, fullEntrySchema, memorySchema } from './contracts';
// Request-local input for daily rediscovery; client render stays deterministic during hydration.
export const utcDay = cache(async () => Math.floor(Date.now() / 86400000));
export function backend() {
  const u = new URL(process.env.BACKEND_URL || 'http://127.0.0.1:8090');
  if (
    !['http:', 'https:'].includes(u.protocol) ||
    u.username ||
    u.password ||
    u.pathname !== '/' ||
    u.search ||
    u.hash
  )
    throw new Error('BACKEND_URL must be a trusted origin');
  return u.origin;
}
async function get(path: string) {
  const jar = await cookies();
  const auth = jar.get('__Host-in-between') || jar.get('in-between');
  const r = await fetch(`${backend()}${path}`, {
    headers: { cookie: auth ? auth.name + '=' + auth.value : '' },
    cache: 'no-store',
    signal: AbortSignal.timeout(10000),
  });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error('The content service is unavailable. Please try again.');
  return r.json();
}
async function list<T>(kind: string, schema: z.ZodType<T>) {
  const all: T[] = [];
  for (let offset = 0; offset <= 100000; offset += 60) {
    const page = z
      .object({ [kind]: z.array(schema), total: z.number().int().nonnegative() })
      .parse(await get(`/api/${kind}?limit=60&offset=${offset}`));
    const items = page[kind] as T[];
    all.push(...items);
    if (all.length >= Number(page.total)) return all;
    if (!items.length) throw new Error('Incomplete content page');
  }
  throw new Error('Collection is too large');
}
export const entries = cache(() => list('entries', entrySchema));
export const memories = cache(() => list('keepsakes', memorySchema));
export const entry = cache(async (slug: string) => {
  if (!address.safeParse(slug).success) return null;
  const data = await get(`/api/entries/${slug}`);
  return data ? fullEntrySchema.parse(data) : null;
});
export const memory = cache(async (id: string) => {
  if (!address.safeParse(id).success) return null;
  const data = await get(`/api/keepsakes/${id}`);
  return data ? memorySchema.parse(data) : null;
});

export const siteDefinition = cache(async (id = 'main') => {
  const { publishedSite } = await import('./site-builder');
  if (!address.safeParse(id).success) return null;
  const data = await get(`/api/sites/${id}`);
  if (!data) return null;
  const record = publishedSite.parse(data);
  const { componentizeSiteHeaders } = await import('./component-header');
  return { ...record, site: componentizeSiteHeaders(record.site) };
});
export const siteIndex = cache(
  async () =>
    z
      .object({ sites: z.array(z.object({ id: address, name: z.string() })) })
      .parse(await get('/api/sites')).sites,
);

export async function sitePageMetadata(id: string, path: string) {
  const record = await siteDefinition(id);
  if (!record) return { title: 'Page not found' };
  const site = record.site,
    page = site.pages.find((p) => p.path === path),
    collection = site.collections.find((c) => path === c.path || path.startsWith(c.path + '/'));
  const item = collection?.items.find((i) => path === collection.path + '/' + i.id);
  return {
    title: {
      absolute: `${item?.title || page?.title || collection?.name || site.name} · ${site.name}`,
    },
    description: item?.summary || page?.description || collection?.description || site.description,
  };
}
