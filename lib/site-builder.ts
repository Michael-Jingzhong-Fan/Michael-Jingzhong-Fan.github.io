import { lowerLegacyFeatures } from './site-compiler';
import { websitePalaceSchema } from './website-palace';
import builderLimits from './builder-limits.json';
import { z } from 'zod';
import { externalPageUrl, pagePresentation } from './page-presentation';
import { capabilityKinds, canContain, capabilities } from './capabilities';
import { moduleSettings, navigationStyles, videoUrl } from './site-modules';
import { address, text, mediaUrl } from './contracts';

import { sitePath, siteLink } from './site-paths';
import {
  walkBlocks as walkPresentationBlocks,
  validateSnippets,
  expandSnippets,
  findSnippet,
} from './site-library';
import { providerFrame } from './provider-embed';
export { sitePath, siteLink } from './site-paths';
export const pageFrameSchema = z
  .strictObject({
    navigationStyle: z.enum(['inherit', ...navigationStyles]).default('inherit'),
    composition: z.enum(['inherit', 'stack', 'magazine', 'dashboard']).default('inherit'),
    footerStyle: z.enum(['inherit', 'standard', 'none']).optional(),
    navigation: z
      .array(z.strictObject({ label: text(1, 80), path: siteLink }))
      .max(16)
      .optional(),
  })
  .default({ navigationStyle: 'inherit', composition: 'inherit' });
export type PageFrame = z.infer<typeof pageFrameSchema>;
export const featureNames = [
  'home',
  'journal',
  'collections',
  'observatory',
  'palace',
  'about',
] as const;
export const blockKinds = capabilityKinds;
export const blockSchema = z.strictObject({
  id: address,
  version: z.literal(1).optional(),
  kind: z.enum(blockKinds),
  title: text(0, 180),
  text: text(0, 100000),
  href: z.union([z.literal(''), siteLink]),
  imageUrl: mediaUrl,
  collectionId: z.union([z.literal(''), address]),
  feature: z.enum(featureNames),
  layout: z.enum(['grid', 'list']),
  settings: moduleSettings,
  get children(): z.ZodDefault<z.ZodArray<typeof blockSchema>> {
    return z.array(blockSchema).max(50).default([]);
  },
});
export const snippetInputSchema = z.strictObject({
  id: address,
  label: text(1, 80),
  targetId: address,
  property: z.enum(['title', 'text', 'href']),
});
export const snippetVersionSchema = z.strictObject({
  version: z.number().int().min(1).max(20),
  root: blockSchema,
  inputs: z.array(snippetInputSchema).max(30),
});
export const snippetSchema = z.strictObject({
  id: address,
  name: text(1, 100),
  description: text(0, 500),
  versions: z.array(snippetVersionSchema).min(1).max(20),
});
export type Snippet = z.infer<typeof snippetSchema>;
export type SnippetVersion = z.infer<typeof snippetVersionSchema>;
export const pageSchema = z.strictObject({
  spatial: z
    .strictObject({
      x: z.number().int().min(-2048).max(2048),
      z: z.number().int().min(-2048).max(2048),
      ports: z
        .record(address, z.number().int().min(0).max(11))
        .refine((v) => Object.keys(v).length <= 100)
        .default({}),
    })
    .optional(),
  formatLink: z
    .strictObject({
      parentId: address,
      map: z
        .record(address, address)
        .refine((v) => Object.keys(v).length <= 300, 'Too many linked components'),
      fragments: z
        .array(z.union([address, z.literal('@frame')]))
        .max(301)
        .default([]),
    })
    .optional(),
  presentation: pagePresentation.optional(),
  frame: pageFrameSchema,
  id: address,
  path: sitePath,
  title: text(1, 180),
  description: text(0, 500),
  templateId: z.union([z.literal(''), address]),
  blocks: z.array(blockSchema).max(50),
});
export const templateSchema = z.strictObject({
  footerStyle: z.enum(['inherit', 'standard', 'none']).optional(),
  navigationStyle: z.enum(['inherit', ...navigationStyles]).default('inherit'),
  composition: z.enum(['stack', 'magazine', 'dashboard']).default('stack'),
  navigation: z
    .array(z.strictObject({ label: text(1, 80), path: siteLink }))
    .max(16)
    .default([]),
  id: address,
  name: text(1, 100),
  blocks: z.array(blockSchema).max(50),
});
export const templatePackSchema = z.strictObject({
  format: z.literal('in-between-template'),
  schemaVersion: z.literal(1),
  template: templateSchema,
});
export const fieldSchema = z.strictObject({
  id: address,
  label: text(1, 100),
  type: z.enum(['text', 'markdown', 'number', 'date', 'url', 'image', 'video', 'boolean']),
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
export const themeParts = [
  'page',
  'header',
  'footer',
  'section',
  'text',
  'button',
  'image',
] as const;
export const siteThemeSchema = z.strictObject({
  surfaces: z
    .partialRecord(
      z.enum(themeParts),
      z.strictObject({
        background: z
          .string()
          .regex(/^#[0-9a-fA-F]{6}$/)
          .optional(),
        foreground: z
          .string()
          .regex(/^#[0-9a-fA-F]{6}$/)
          .optional(),
        imageUrl: mediaUrl.optional(),
      }),
    )
    .optional(),
  footerStyle: z.enum(['standard', 'none']).optional(),
  background: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  foreground: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  accent: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  surface: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  font: z.enum(['serif', 'sans']),
  motion: z.enum(['full', 'reduced']),
  navigationStyle: z.enum(navigationStyles).default('top'),
  spacing: z.enum(['compact', 'comfortable', 'spacious']).optional(),
  radius: z.enum(['square', 'soft', 'rounded']).optional(),
  typography: z.enum(['small', 'regular', 'large']).optional(),
});
export const themePackSchema = z.strictObject({
  format: z.literal('in-between-theme'),
  schemaVersion: z.literal(1),
  theme: siteThemeSchema,
});
export const siteSchema = z
  .strictObject({
    schemaVersion: z.union([z.literal(1), z.literal(2)]),
    pagePalace: websitePalaceSchema.optional(),
    snippets: z.array(snippetSchema).max(30).default([]),
    id: address,
    name: text(1, 100),
    description: text(0, 500),
    logoUrl: mediaUrl.optional(),
    footer: text(0, 500),
    theme: siteThemeSchema,
    navigation: z.array(z.strictObject({ label: text(1, 80), path: siteLink })).max(16),
    pages: z.array(pageSchema).min(1).max(builderLimits.pages),
    templates: z.array(templateSchema).max(30),
    collections: z.array(collectionSchema).max(30),
  })
  .superRefine((site, ctx) => {
    const error = (message: string) => ctx.addIssue({ code: 'custom', message });
    if (new TextEncoder().encode(JSON.stringify(site)).length > builderLimits.documentBytes) {
      error('Site documents must be under 900 KB');
      return;
    }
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
    if (
      site.pagePalace &&
      Object.values(site.pagePalace.pages).some((id) => !site.pages.some((p) => p.id === id))
    )
      error('A palace object points to a missing page');
    for (const page of site.pages) {
      const seen = new Set([page.id]);
      let next = page;
      while (next.formatLink) {
        const link = next.formatLink;
        if (seen.has(link.parentId)) {
          error('Page formats cannot contain a cycle');
          break;
        }
        seen.add(link.parentId);
        const parent = site.pages.find((p) => p.id === link.parentId);
        if (!parent) {
          error('A linked page format is missing its base page');
          break;
        }
        if (
          new Set(Object.values(link.map)).size !== Object.values(link.map).length ||
          new Set(link.fragments).size !== link.fragments.length
        )
          error('Page format references must be unique');
        next = parent;
      }
    }
    const templates = new Set(site.templates.map((t) => t.id)),
      collections = new Set(site.collections.map((c) => c.id));
    validateSnippets(site, error);
    const checkedPageLinks = new Set<string>();
    function validatePageLinks(blocks: SiteBlock[]) {
      for (const b of walkPresentationBlocks(blocks)) {
        for (const id of [b.settings.pageId, b.settings.linkPageId])
          if (id && !site.pages.some((p) => p.id === id))
            error('A page link points to a missing page');
        if (b.kind === 'instance') {
          const key = `${b.settings.snippetId}@${b.settings.snippetVersion}`;
          if (!checkedPageLinks.has(key)) {
            checkedPageLinks.add(key);
            const version = findSnippet(site, b);
            if (version) validatePageLinks([version.root]);
          }
        }
      }
    }
    // Immutable old snapshots may refer to a deleted page. Current pages,
    // templates, library defaults and their pinned dependencies may not.
    for (const group of [
      ...site.pages,
      ...site.templates,
      ...site.snippets.map((s) => ({ blocks: [s.versions.at(-1)!.root] })),
    ])
      validatePageLinks(group.blocks);

    const paths = [...site.pages.map((p) => p.path), ...site.collections.map((c) => c.path)];
    for (const path of paths) if (reservedPath(path)) error(`Reserved path: ${path}`);
    for (const c of site.collections)
      if (paths.some((p) => p !== c.path && p.startsWith(c.path + '/')))
        error(`Section ${c.path} owns its child paths`);
    for (const entry of [...site.pages, ...site.collections])
      if (entry.templateId && !templates.has(entry.templateId))
        error(`Missing template ${entry.templateId}`);
    for (const group of [
      ...site.pages,
      ...site.templates,
      ...site.snippets.flatMap((s) => s.versions.map((v) => ({ blocks: [v.root] }))),
    ]) {
      const flat: SiteBlock[] = [];
      function visit(blocks: SiteBlock[], depth: number) {
        if (depth > 6) {
          error('Layouts may nest at most six levels');
          return;
        }
        for (const b of blocks) {
          flat.push(b);
          visit(b.children, depth + 1);
        }
      }
      visit(group.blocks, 0);
      if (flat.length > 300) error('At most 300 nested blocks per page or template');
      unique(
        flat.map((b) => b.id),
        'block ID',
      );
      for (const b of flat) {
        if (b.settings.applicationGroup && b.kind !== 'layout')
          error('Application groups need a layout container');
        if (b.kind === 'split-pane' && b.children.length !== 2)
          error('Split panes need exactly two child components');
        if (
          ['hero', 'markdown', 'quote', 'callout'].includes(b.kind) &&
          b.children.length &&
          !b.settings.composedContent
        )
          error('Enter this section’s content before adding child components');
        if (
          b.settings.composedContent &&
          !['hero', 'markdown', 'quote', 'callout'].includes(b.kind)
        )
          error('Only writing sections can use composed content');
        if (b.kind === 'page-embed' && b.href && !sitePath.safeParse(b.href).success)
          error('Choose a local page path for a native embed');
        if (b.kind === 'webpage' && b.href && !externalPageUrl(b.href))
          error('Use an HTTPS webpage without a custom port');
        if (b.kind === 'embed' && b.href && !providerFrame(b.href))
          error('Use a supported SoundCloud, Spotify, YouTube or Vimeo link');
        if (!canContain(b.kind) && b.children.length) error('This module cannot contain children');
        if (b.kind === 'collection' && b.collectionId && !collections.has(b.collectionId))
          error(`Missing collection ${b.collectionId}`);
        if (
          b.kind === 'spreadsheet' &&
          (!b.settings.columnHeaders ||
            !b.settings.cells ||
            b.settings.cells.some((row) => row.length !== b.settings.columnHeaders!.length))
        )
          error('Spreadsheet rows must match its column headers');
      }
    }
    for (const page of site.pages)
      if (
        page.presentation?.blockId &&
        !walkPresentationBlocks([
          ...(site.templates.find((t) => t.id === page.templateId)?.blocks || []),
          ...page.blocks,
        ]).some((b) => b.id === page.presentation!.blockId)
      )
        error('Choose an existing component for the page presentation');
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
          if (f.type === 'video' && !videoUrl.safeParse(value).success)
            error(`Invalid video for ${f.label}`);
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
  access: z.enum(['owner', 'editor', 'viewer']).optional(),
  id: address,
  revision: z.number().int().positive(),
  publishedRevision: z.number().int().positive().nullable(),
  draft: siteSchema.transform(lowerLegacyFeatures),
});
export const publishedSite = z.object({
  revision: z.number().int().positive(),
  site: siteSchema.transform(lowerLegacyFeatures),
});
export function reservedPath(path: string) {
  const first = path.split('/')[1];
  return (
    ['api', 'studio', 'sites', '_access', '_releases', '_next', 'memories'].includes(first) ||
    (first === 'journal' && path !== '/journal')
  );
}
export { siteBase, siteHref } from './site-links';
export function newBlock(kind: SiteBlock['kind'] = 'markdown'): SiteBlock {
  const id = 'block-' + crypto.randomUUID().slice(0, 8);
  const defaults = capabilities[kind].defaults;
  return blockSchema.parse({
    id,
    kind,
    version: 1,
    text: '',
    href: '',
    imageUrl: null,
    collectionId: '',
    feature: 'journal',
    layout: 'grid',
    settings: {},
    ...defaults,
    ...(kind === 'call' ? { settings: { callRoom: 'room-' + crypto.randomUUID() } } : {}),
    children:
      kind === 'split-pane'
        ? [
            { ...newBlock('markdown'), title: 'First pane' },
            { ...newBlock('markdown'), title: 'Second pane' },
          ]
        : kind === 'window'
          ? [newBlock('markdown')]
          : kind === 'desktop'
            ? [
                { ...newBlock('window'), title: 'First window' },
                { ...newBlock('window'), title: 'Second window' },
              ]
            : kind === 'tabs'
              ? [
                  { ...newBlock('markdown'), title: 'First view' },
                  { ...newBlock('markdown'), title: 'Second view' },
                ]
              : kind === 'toggle'
                ? [{ ...newBlock('markdown'), text: 'Add the details here.' }]
                : [],
  });
}
export function blankSite(id: string, name: string): SiteDefinition {
  return {
    schemaVersion: 2,
    snippets: [],
    id,
    name,
    description: '',
    footer: 'Made with the document editor.',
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
        frame: { navigationStyle: 'inherit', composition: 'inherit' },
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
        navigationStyle: 'inherit',
        composition: 'stack',
        navigation: [],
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
  const blocks = expandSnippets(site, [
    ...(site.templates.find((t) => t.id === page.templateId)?.blocks || []),
    ...(page.blocks || []),
  ]);
  function resolve(b: SiteBlock): SiteBlock {
    return {
      ...b,
      children: b.children.map(resolve),
      settings: {
        ...b.settings,
        ...(b.settings.personalId === '{{id}}'
          ? { personalId: String(values.id || '{{id}}') }
          : {}),
      },
      ...Object.fromEntries(
        ['title', 'text', 'href'].map((key) => [
          key,
          String(b[key as 'title' | 'text' | 'href']).replace(/\{\{([a-z0-9-]+)\}\}/g, (_, k) =>
            String(values[k] ?? ''),
          ),
        ]),
      ),
    };
  }
  return blocks.map(resolve);
}

export type SiteChrome = Pick<
  SiteDefinition,
  'id' | 'name' | 'description' | 'logoUrl' | 'footer' | 'theme' | 'navigation'
> & {
  pages: { path: string }[];
  rules: {
    path: string;
    section: boolean;
    navigationStyle: SiteDefinition['templates'][number]['navigationStyle'];
    footerStyle?: 'inherit' | 'standard' | 'none';
    navigation: { label: string; path: string }[];
  }[];
};
export function siteChrome(site: SiteDefinition): SiteChrome {
  return {
    id: site.id,
    name: site.name,
    description: site.description,
    logoUrl: site.logoUrl,
    footer: site.footer,
    theme: site.theme,
    navigation: site.navigation,
    pages: site.pages.map((p) => ({ path: p.path })),
    rules: [
      ...site.pages.map((p) => ({ ...p, section: false })),
      ...(site.id === 'main'
        ? [
            { path: '/journal', templateId: 'journal-entry', section: true },
            { path: '/memories', templateId: 'keepsake-entry', section: true },
          ]
        : []),
      ...site.collections.map((c) => ({ ...c, section: true })),
    ].map((p) => {
      const t = site.templates.find((t) => t.id === p.templateId);
      return {
        path: p.path,
        section: p.section,
        footerStyle:
          'frame' in p && p.frame.footerStyle && p.frame.footerStyle !== 'inherit'
            ? p.frame.footerStyle
            : t?.footerStyle,
        navigationStyle:
          'frame' in p && p.frame.navigationStyle !== 'inherit'
            ? p.frame.navigationStyle
            : t?.navigationStyle || 'inherit',
        navigation:
          'frame' in p && p.frame.navigation !== undefined
            ? p.frame.navigation
            : t?.navigation.length
              ? t.navigation
              : site.navigation,
      };
    }),
  };
}
