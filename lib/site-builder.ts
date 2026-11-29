import { z } from 'zod';
import { address, text, mediaUrl } from './contracts';

export const sitePath = z
  .string()
  .max(300)
  .regex(/^\/(?:[a-z0-9]+(?:-[a-z0-9]+)*(?:\/[a-z0-9]+(?:-[a-z0-9]+)*)*)?$/)
  .refine(
    (p) =>
      p === '/' ||
      p
        .slice(1)
        .split('/')
        .every((segment) => address.safeParse(segment).success),
  );
export const siteLink = z
  .string()
  .max(2000)
  .refine((s) => {
    if (sitePath.safeParse(s).success) return true;
    try {
      const u = new URL(s);
      return u.protocol === 'https:' && !u.username && !u.password && !/[\s\u0000-\u001f]/.test(s);
    } catch {
      return false;
    }
  }, 'Use a local page path or HTTPS URL');
export const featureNames = [
  'home',
  'journal',
  'collections',
  'observatory',
  'palace',
  'about',
] as const;
export const blockKinds = ['hero', 'markdown', 'image', 'links', 'collection', 'feature'] as const;
export const blockSchema = z.strictObject({
  id: address,
  kind: z.enum(blockKinds),
  title: text(0, 180),
  text: text(0, 100000),
  href: z.union([z.literal(''), siteLink]),
  imageUrl: mediaUrl,
  collectionId: z.union([z.literal(''), address]),
  feature: z.enum(featureNames),
  layout: z.enum(['grid', 'list']),
});
export const pageSchema = z.strictObject({
  id: address,
  path: sitePath,
  title: text(1, 180),
  description: text(0, 500),
  templateId: z.union([z.literal(''), address]),
  blocks: z.array(blockSchema).max(50),
});
export const templateSchema = z.strictObject({
  id: address,
  name: text(1, 100),
  blocks: z.array(blockSchema).min(1).max(50),
});
export const fieldSchema = z.strictObject({
  id: address,
  label: text(1, 100),
  type: z.enum(['text', 'markdown', 'number', 'date', 'url', 'image', 'boolean']),
  required: z.boolean(),
});
export const itemSchema = z.strictObject({
  id: address,
  title: text(1, 180),
  summary: text(0, 500),
  body: text(0, 100000),
  status: z.enum(['draft', 'published']),
  values: z.record(address, z.union([text(0, 100000), z.number().finite(), z.boolean()])),
});
export const collectionSchema = z.strictObject({
  id: address,
  name: text(1, 100),
  path: sitePath.refine((p) => p !== '/', 'Choose a section path'),
  description: text(0, 500),
  templateId: z.union([z.literal(''), address]),
  fields: z.array(fieldSchema).max(20),
  items: z.array(itemSchema).max(500),
});
export const siteSchema = z
  .strictObject({
    schemaVersion: z.literal(1),
    id: address,
    name: text(1, 100),
    description: text(0, 500),
    footer: text(0, 500),
    theme: z.strictObject({
      background: z.string().regex(/^#[0-9a-fA-F]{6}$/),
      foreground: z.string().regex(/^#[0-9a-fA-F]{6}$/),
      accent: z.string().regex(/^#[0-9a-fA-F]{6}$/),
      surface: z.string().regex(/^#[0-9a-fA-F]{6}$/),
      font: z.enum(['serif', 'sans']),
      motion: z.enum(['full', 'reduced']),
      navigationStyle: z.enum(['top', 'sidebar', 'minimal']).default('top'),
    }),
    navigation: z.array(z.strictObject({ label: text(1, 80), path: siteLink })).max(16),
    pages: z.array(pageSchema).min(1).max(50),
    templates: z.array(templateSchema).max(30),
    collections: z.array(collectionSchema).max(30),
  })
  .superRefine((site, ctx) => {
    const error = (message: string) => ctx.addIssue({ code: 'custom', message });
    const unique = (values: string[], label: string) => {
      if (new Set(values).size !== values.length) error(`Duplicate ${label}`);
    };
    unique(
      site.pages.map((p) => p.id),
      'page ID',
    );
    unique(
      site.templates.map((p) => p.id),
      'template ID',
    );
    unique(
      site.collections.map((p) => p.id),
      'collection ID',
    );
    unique(
      [...site.pages.map((p) => p.path), ...site.collections.map((p) => p.path)],
      'page/section path',
    );
    if (!site.pages.some((p) => p.path === '/')) error('A homepage at / is required');
    const templates = new Set(site.templates.map((t) => t.id)),
      collections = new Set(site.collections.map((c) => c.id));
    const paths = [...site.pages.map((p) => p.path), ...site.collections.map((c) => c.path)];
    for (const path of paths) if (reservedPath(path)) error(`Reserved path: ${path}`);
    for (const c of site.collections)
      if (paths.some((p) => p !== c.path && p.startsWith(c.path + '/')))
        error(`Section ${c.path} owns its child paths`);
    for (const entry of [...site.pages, ...site.collections])
      if (entry.templateId && !templates.has(entry.templateId))
        error(`Missing template ${entry.templateId}`);
    for (const group of [...site.pages, ...site.templates]) {
      unique(
        group.blocks.map((b) => b.id),
        'block ID',
      );
      for (const b of group.blocks) {
        if (b.kind === 'collection' && !collections.has(b.collectionId))
          error(`Missing collection ${b.collectionId}`);
        if (b.kind === 'image' && !b.imageUrl) error('Image blocks need an uploaded image');
      }
    }
    for (const c of site.collections) {
      unique(
        c.fields.map((f) => f.id),
        'field ID',
      );
      unique(
        c.items.map((i) => i.id),
        'item ID',
      );
      for (const f of c.fields)
        if (['title', 'summary', 'body', 'id'].includes(f.id)) error(`Reserved field ID: ${f.id}`);
      for (const item of c.items) {
        for (const key of Object.keys(item.values))
          if (!c.fields.some((f) => f.id === key)) error(`Unknown field ${key}`);
        for (const f of c.fields) {
          const value = item.values[f.id];
          if (value === undefined || value === '') {
            if (f.required) error(`Required field ${f.label} on ${item.title}`);
            continue;
          }
          const valid =
            f.type === 'number'
              ? typeof value === 'number'
              : f.type === 'boolean'
                ? typeof value === 'boolean'
                : typeof value === 'string';
          if (!valid) error(`Wrong type for ${f.label}`);
          if (f.type === 'url' && !siteLink.safeParse(value).success)
            error(`Invalid URL for ${f.label}`);
          if (f.type === 'image' && !mediaUrl.safeParse(value).success)
            error(`Invalid image for ${f.label}`);
          if (f.type === 'date' && !z.iso.date().safeParse(value).success)
            error(`Invalid date for ${f.label}`);
        }
      }
    }
  });
export type SiteDefinition = z.infer<typeof siteSchema>;
export type SiteBlock = z.infer<typeof blockSchema>;
export type SitePage = z.infer<typeof pageSchema>;
export type SiteCollection = z.infer<typeof collectionSchema>;
export type SiteItem = z.infer<typeof itemSchema>;
export const siteRecord = z.object({
  id: address,
  revision: z.number().int().positive(),
  publishedRevision: z.number().int().positive().nullable(),
  draft: siteSchema,
});
export const publishedSite = z.object({ revision: z.number().int().positive(), site: siteSchema });
export function reservedPath(path: string) {
  const first = path.split('/')[1];
  return (
    ['api', 'studio', 'sites', '_access', '_releases', '_next', 'memories'].includes(first) ||
    (first === 'journal' && path !== '/journal')
  );
}
export { siteBase, siteHref } from './site-links';
export function newBlock(kind: SiteBlock['kind'] = 'markdown'): SiteBlock {
  return {
    id: 'block-' + crypto.randomUUID().slice(0, 8),
    kind,
    title: '',
    text: '',
    href: '',
    imageUrl: null,
    collectionId: '',
    feature: 'journal',
    layout: 'grid',
  };
}
export function blankSite(id: string, name: string): SiteDefinition {
  return {
    schemaVersion: 1,
    id,
    name,
    description: '',
    footer: 'Made with the site workshop.',
    theme: {
      background: '#111113',
      foreground: '#eee8e3',
      accent: '#d8b09b',
      surface: '#1c1b1e',
      font: 'serif',
      motion: 'full',
      navigationStyle: 'top',
    },
    navigation: [{ label: 'Home', path: '/' }],
    pages: [
      {
        id: 'home',
        path: '/',
        title: name,
        description: '',
        templateId: '',
        blocks: [
          { ...newBlock('hero'), title: name, text: 'A new space, ready to become something.' },
        ],
      },
    ],
    templates: [
      {
        id: 'article',
        name: 'Article',
        blocks: [
          { ...newBlock('hero'), title: '{{title}}', text: '{{summary}}' },
          { ...newBlock('markdown'), text: '{{body}}' },
        ],
      },
    ],
    collections: [],
  };
}
export function resolveBlocks(
  site: SiteDefinition,
  page: { templateId: string; blocks?: SiteBlock[] },
  values: Record<string, string | number | boolean> = {},
) {
  const blocks = [
    ...(site.templates.find((t) => t.id === page.templateId)?.blocks || []),
    ...(page.blocks || []),
  ];
  return blocks.map((b) => ({
    ...b,
    ...Object.fromEntries(
      ['title', 'text', 'href'].map((key) => [
        key,
        String(b[key as 'title' | 'text' | 'href']).replace(/\{\{([a-z0-9-]+)\}\}/g, (_, k) =>
          String(values[k] ?? ''),
        ),
      ]),
    ),
  }));
}

export type SiteChrome = Pick<
  SiteDefinition,
  'id' | 'name' | 'description' | 'footer' | 'theme' | 'navigation'
> & { pages: { path: string }[] };
export function siteChrome(site: SiteDefinition): SiteChrome {
  return {
    id: site.id,
    name: site.name,
    description: site.description,
    footer: site.footer,
    theme: site.theme,
    navigation: site.navigation,
    pages: site.pages.map((p) => ({ path: p.path })),
  };
}
