import { z } from 'zod';
import { address, text, mediaUrl } from './contracts';
import { siteLink } from './site-paths';
export const recordViews = [
  'table',
  'cards',
  'feed',
  'masonry',
  'reviews',
  'profiles',
  'board',
  'calendar',
  'chat',
  'inbox',
] as const;
export const resourceField = z.strictObject({
  id: address,
  label: text(1, 80),
  type: z.enum([
    'text',
    'longtext',
    'number',
    'date',
    'url',
    'image',
    'audio',
    'video',
    'boolean',
    'select',
  ]),
  required: z.boolean(),
  options: z.array(text(1, 80)).max(20).optional(),
});
export const resourceDefinition = z
  .strictObject({
    name: text(1, 100),
    description: text(0, 500),
    read: z.enum(['workspace', 'public']),
    write: z.enum(['editors', 'members']),
    scope: z.enum(['all', 'own']),
    fields: z.array(resourceField).max(20),
  })
  .superRefine((d, c) => {
    if (new Set(d.fields.map((f) => f.id)).size !== d.fields.length)
      c.addIssue({ code: 'custom', message: 'Field IDs must be distinct' });
    for (const f of d.fields)
      if (
        f.type === 'select' &&
        (!f.options?.length || new Set(f.options).size !== f.options.length)
      )
        c.addIssue({ code: 'custom', message: 'Choice fields need distinct options' });
    for (const f of d.fields)
      if (f.options && new Set(f.options).size !== f.options.length)
        c.addIssue({ code: 'custom', message: 'Field choices must be distinct' });
    if (d.read === 'public' && d.scope === 'own')
      c.addIssue({ code: 'custom', message: 'Personal records cannot be public' });
  });
export const resourceSchema = resourceDefinition.safeExtend({
  id: z.uuid(),
  siteId: address,
  revision: z.number().int().positive(),
});
export type Resource = z.infer<typeof resourceSchema>;
export type ResourceDefinition = z.infer<typeof resourceDefinition>;
export const recordInput = z.strictObject({
  title: text(1, 180),
  body: text(0, 20000),
  values: z.record(address, z.union([text(0, 5000), z.number().finite(), z.boolean()])),
  sourceUrl: z.union([z.null(), siteLink.refine((s) => s.startsWith('https://'))]).optional(),
});
export const appRecord = recordInput.extend({
  id: z.uuid(),
  revision: z.number().int().positive(),
  author: z.string(),
  createdAt: z.string(),
  updatedAt: z.string(),
  canEdit: z.boolean(),
});
export type AppRecord = z.infer<typeof appRecord>;
export type RecordInput = z.infer<typeof recordInput>;
export function validateRecord(resource: ResourceDefinition, raw: unknown): RecordInput {
  const input = recordInput.parse(raw);
  for (const key of Object.keys(input.values))
    if (!resource.fields.some((f) => f.id === key)) throw Error('Unknown field: ' + key);
  for (const field of resource.fields) {
    const v = input.values[field.id];
    if (v === undefined || v === '') {
      if (field.required) throw Error(field.label + ' is required');
      continue;
    }
    const valid =
      field.type === 'number'
        ? typeof v === 'number' && Math.abs(v) <= 1e9
        : field.type === 'boolean'
          ? typeof v === 'boolean'
          : typeof v === 'string';
    if (!valid) throw Error('Invalid ' + field.label);
    if (field.type === 'select' && !field.options?.includes(String(v)))
      throw Error('Choose a valid ' + field.label);
    if (field.type === 'url' && !siteLink.safeParse(v).success) throw Error('Invalid link');
    if (field.type === 'image' && !mediaUrl.safeParse(v).success)
      throw Error('Choose an uploaded image');
    if (
      ['audio', 'video'].includes(field.type) &&
      (typeof v !== 'string' ||
        !/^\/api\/assets\/[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(v))
    )
      throw Error('Choose an uploaded media file');
    if (field.type === 'date' && !z.iso.date().safeParse(v).success)
      throw Error('Choose a valid date');
  }
  return input;
}
const field = (
  id: string,
  label: string,
  type: ResourceDefinition['fields'][number]['type'] = 'text',
  options?: string[],
) => ({ id, label, type, required: false, ...(options ? { options } : {}) });
export const resourcePresets: {
  id: string;
  name: string;
  view: (typeof recordViews)[number];
  definition: ResourceDefinition;
}[] = [
  {
    id: 'tiers',
    name: 'Ranking board',
    view: 'board',
    definition: {
      name: 'Ranking board',
      description: 'Arrange entries into ranked tiers. Drag a card, or use its Move selector.',
      read: 'workspace',
      write: 'members',
      scope: 'all',
      fields: [
        field('stage', 'Tier', 'select', ['S', 'A', 'B', 'C', 'D']),
        field('cover', 'Image', 'image'),
      ],
    },
  },
  {
    id: 'notes',
    name: 'Shared notebook',
    view: 'cards',
    definition: {
      name: 'Shared notebook',
      description: 'Notes and useful discoveries.',
      read: 'workspace',
      write: 'editors',
      scope: 'all',
      fields: [field('category', 'Category'), field('cover', 'Cover', 'image')],
    },
  },
  {
    id: 'films',
    name: 'Film diary',
    view: 'reviews',
    definition: {
      name: 'Film diary',
      description: 'Films, ratings and reviews.',
      read: 'workspace',
      write: 'members',
      scope: 'all',
      fields: [
        field('rating', 'Rating out of five', 'number'),
        field('watched', 'Watched on', 'date'),
        field('year', 'Release year', 'number'),
        field('cover', 'Poster', 'image'),
        field('director', 'Director'),
        field('image-source', 'Poster source', 'url'),
      ],
    },
  },
  {
    id: 'pins',
    name: 'Image board',
    view: 'masonry',
    definition: {
      name: 'Image board',
      description: 'Pictures and references worth keeping.',
      read: 'workspace',
      write: 'members',
      scope: 'all',
      fields: [
        field('cover', 'Image', 'image'),
        field('category', 'Board'),
        field('image-source', 'Original image source', 'url'),
      ],
    },
  },
  {
    id: 'posts',
    name: 'Community feed',
    view: 'feed',
    definition: {
      name: 'Community feed',
      description: 'Updates from this workspace.',
      read: 'workspace',
      write: 'members',
      scope: 'all',
      fields: [
        field('cover', 'Photograph', 'image'),
        field('video', 'Video', 'video'),
        field('category', 'Topic'),
      ],
    },
  },
  {
    id: 'music',
    name: 'Music catalogue',
    view: 'cards',
    definition: {
      name: 'Music catalogue',
      description: 'Tracks, recordings and listening notes.',
      read: 'workspace',
      write: 'editors',
      scope: 'all',
      fields: [
        field('artist', 'Artist'),
        field('audio', 'Audio', 'audio'),
        field('cover', 'Artwork', 'image'),
        field('genre', 'Genre'),
      ],
    },
  },
  {
    id: 'profiles',
    name: 'Profile directory',
    view: 'profiles',
    definition: {
      name: 'Profile directory',
      description: 'People and interests.',
      read: 'workspace',
      write: 'members',
      scope: 'all',
      fields: [
        field('cover', 'Photograph', 'image'),
        field('video', 'Video', 'video'),
        field('interests', 'Interests'),
        field('location', 'Location'),
      ],
    },
  },
  {
    id: 'projects',
    name: 'Project board',
    view: 'board',
    definition: {
      name: 'Project board',
      description: 'Track progress together.',
      read: 'workspace',
      write: 'members',
      scope: 'all',
      fields: [
        field('stage', 'Stage', 'select', ['To do', 'In progress', 'Done']),
        field('date', 'Due on', 'date'),
      ],
    },
  },
  {
    id: 'chat',
    name: 'Workspace conversation',
    view: 'chat',
    definition: {
      name: 'Workspace conversation',
      description: 'A conversation for invited workspace members.',
      read: 'workspace',
      write: 'members',
      scope: 'all',
      fields: [],
    },
  },
  {
    id: 'inbox',
    name: 'Personal inbox',
    view: 'inbox',
    definition: {
      name: 'Personal inbox',
      description: 'Private records visible only to their author and workspace owners.',
      read: 'workspace',
      write: 'members',
      scope: 'own',
      fields: [
        field('stage', 'Label', 'select', ['Inbox', 'Saved', 'Archived']),
        field('date', 'Date', 'date'),
      ],
    },
  },
];
