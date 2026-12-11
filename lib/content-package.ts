import { z } from 'zod';
import { telemetryConfigSchema } from './telemetry';
import { siteSchema } from './site-builder';
import { resourceDefinition, recordInput } from './records';
import { palaceLayout } from './palace-layout';
import { address } from './contracts';
export const contentPackageSchema = z.strictObject({
  format: z.literal('in-between-content'),
  schemaVersion: z.literal(1),
  site: siteSchema,
  resources: z
    .array(
      z.strictObject({
        id: z.uuid(),
        definition: resourceDefinition,
        telemetryConfig: telemetryConfigSchema.optional(),
        recordIds: z.array(z.uuid()).max(100),
        records: z.array(recordInput).max(100),
      }),
    )
    .max(30),
  links: z
    .array(z.strictObject({ from: z.uuid(), to: z.uuid(), label: z.string().min(1).max(60) }))
    .max(500),
  palaces: z.array(z.strictObject({ resourceId: z.uuid(), layout: palaceLayout })).max(30),
  assets: z
    .array(
      z.strictObject({
        url: z.string().regex(/^\/api\/(media|assets)\/[a-f0-9-]{36}$/),
        mime: z.string(),
        data: z.string().max(12 * 1024 * 1024),
      }),
    )
    .max(100),
});
export type ContentPackage = z.infer<typeof contentPackageSchema>;

/** Re-identify a reviewed package without touching the original or an existing website. */
export function rewriteContentPackage(
  pack: ContentPackage,
  id: string,
  replacements: Record<string, string>,
) {
  const checked = address.parse(id);
  if (new Set(pack.resources.map((r) => r.id)).size !== pack.resources.length)
    throw Error('Duplicate source identities');
  const all = pack.resources.flatMap((r) => r.recordIds);
  if (
    new Set(all).size !== all.length ||
    pack.resources.some((r) => r.records.length !== r.recordIds.length)
  )
    throw Error('Invalid entry identities');
  const ownedIds = Object.keys(replacements).filter((k) =>
    /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(k),
  );
  const idPattern = ownedIds.length ? new RegExp(ownedIds.join('|'), 'g') : null;
  function localLink(url: string) {
    if (!url.startsWith('/') || url.startsWith('//')) return url;
    const prefix = '/sites/' + pack.site.id;
    let next =
      url === prefix ||
      url.startsWith(prefix + '/') ||
      url.startsWith(prefix + '?') ||
      url.startsWith(prefix + '#')
        ? '/sites/' + checked + url.slice(prefix.length)
        : url;
    if (idPattern && !next.startsWith('/api/'))
      next = next.replace(idPattern, (id) => replacements[id]);
    return next;
  }
  const callRooms = new Map<string, string>();
  function rewrite(value: unknown, key = ''): unknown {
    if (typeof value === 'string') {
      if (key === 'callRoom') {
        if (!callRooms.has(value)) callRooms.set(value, 'room-' + crypto.randomUUID());
        return callRooms.get(value)!;
      }
      if (
        !['title', 'text', 'body', 'summary', 'name', 'description', 'footer', 'quote'].includes(
          key,
        ) &&
        Object.hasOwn(replacements, value)
      )
        return replacements[value];
      if (key === 'embedSite' && value === pack.site.id) return checked;
      let text = value;
      for (const [old, next] of Object.entries(replacements))
        if (old.startsWith('/api/')) text = text.split(old).join(next);
      const prefix = '/sites/' + pack.site.id;
      if (
        text === prefix ||
        text.startsWith(prefix + '/') ||
        text.startsWith(prefix + '?') ||
        text.startsWith(prefix + '#')
      )
        text = '/sites/' + checked + text.slice(prefix.length);
      if (['href', 'linkHref', 'path', 'url'].includes(key)) text = localLink(text);
      text = text.replace(/\]\(([^\s)]+)\)/g, (_m, url: string) => '](' + localLink(url) + ')');
      return text;
    }
    if (Array.isArray(value)) return value.map((v) => rewrite(v));
    if (value && typeof value === 'object')
      return Object.fromEntries(
        Object.entries(value)
          .filter(([k]) => k !== 'mailingListId')
          .map(([k, v]) => [Object.hasOwn(replacements, k) ? replacements[k] : k, rewrite(v, k)]),
      );
    return value;
  }
  return rewrite({
    site: {
      ...pack.site,
      id: checked,
      name: Array.from(pack.site.name).slice(0, 80).join('') + ' (transferred)',
    },
    resources: pack.resources,
    links: pack.links,
    palaces: pack.palaces,
  });
}
