import { z } from 'zod';
import { catalogueAttachment } from './catalogue';
import { editorSyntaxes, filePath } from './project-files';
import { gameDefinition, gamePresets } from './game';
import { address, text, mediaUrl } from './contracts';
import { structuredSchemas } from './structured-records';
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
  'palace',
] as const;
export const resourceField = z.strictObject({
  editor: z.enum([...editorSyntaxes, 'cpp']).optional(),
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
    'ingredients',
    'steps',
    'gallery',
  ]),
  required: z.boolean(),
  options: z.array(text(1, 80)).max(20).optional(),
});
export const activityFeatures = [
  'discussion',
  'voting',
  'tracking',
  'rsvp',
  'annotations',
  'answers',
  'ranking',
  'timestamps',
] as const;
export function toggleActivityFeature(
  current: readonly (typeof activityFeatures)[number][],
  feature: (typeof activityFeatures)[number],
  enabled: boolean,
) {
  const next = new Set(current);
  const needsDiscussion = ['answers', 'annotations', 'timestamps'];
  if (enabled) {
    next.add(feature);
    if (needsDiscussion.includes(feature)) next.add('discussion');
  } else {
    next.delete(feature);
    if (feature === 'discussion')
      for (const f of ['answers', 'annotations', 'timestamps'] as const) next.delete(f);
  }
  return [...next];
}
export const resourceDefinition = z
  .strictObject({
    telemetry: z.boolean().optional(),
    lookup: z.enum(['none', 'film', 'music', 'image', 'problem']).optional(),
    people: z.boolean().optional(),
    conversations: z.boolean().optional(),
    project: z.boolean().optional(),
    game: gameDefinition.optional(),
    name: text(1, 100),
    description: text(0, 500),
    read: z.enum(['workspace', 'public']),
    write: z.enum(['editors', 'members']),
    scope: z.enum(['all', 'own']),
    fields: z.array(resourceField).max(20),
    features: z.array(z.enum(activityFeatures)).max(8).optional(),
  })
  .superRefine((d, c) => {
    if (
      d.telemetry &&
      (d.read !== 'workspace' ||
        d.write !== 'editors' ||
        d.scope !== 'all' ||
        d.fields.length ||
        d.features?.length ||
        d.people ||
        d.project ||
        d.game ||
        d.conversations ||
        (d.lookup && d.lookup !== 'none'))
    )
      c.addIssue({
        code: 'custom',
        message: 'Telemetry uses a private shared editor source without record fields',
      });
    if (
      d.people &&
      (d.read !== 'workspace' ||
        d.write !== 'members' ||
        d.scope !== 'all' ||
        d.fields.length ||
        d.project ||
        d.game ||
        d.conversations ||
        d.features?.length)
    )
      c.addIssue({
        code: 'custom',
        message: 'People directories use private member access without record fields',
      });
    if (
      d.conversations &&
      (d.read !== 'workspace' ||
        d.scope !== 'all' ||
        d.write !== 'members' ||
        d.fields.length ||
        d.project ||
        d.game ||
        d.features?.length)
    )
      c.addIssue({
        code: 'custom',
        message:
          'Private conversations use a private shared source with member access and no record fields',
      });
    if (
      d.project &&
      (d.game ||
        d.read !== 'workspace' ||
        d.write !== 'editors' ||
        d.scope !== 'all' ||
        d.fields.length !== 2 ||
        !d.fields.some((f) => f.id === 'path' && f.type === 'text' && f.required) ||
        !d.fields.some(
          (f) =>
            f.id === 'syntax' &&
            f.type === 'select' &&
            f.required &&
            JSON.stringify(f.options) === JSON.stringify(editorSyntaxes),
        ))
    )
      c.addIssue({
        code: 'custom',
        message: 'Project sources use private shared editor access and standard path/syntax fields',
      });

    if (d.game && (d.scope !== 'all' || d.write !== 'members'))
      c.addIssue({ code: 'custom', message: 'Games need shared scope and member participation' });
    if (
      d.features &&
      (new Set(d.features).size !== d.features.length ||
        (d.features.some((f) => f === 'answers' || f === 'annotations' || f === 'timestamps') &&
          !d.features.includes('discussion')))
    )
      c.addIssue({
        code: 'custom',
        message: 'Answers and annotations require discussion; features must be distinct',
      });

    if (new Set(d.fields.map((f) => f.id)).size !== d.fields.length)
      c.addIssue({ code: 'custom', message: 'Field IDs must be distinct' });
    for (const f of d.fields)
      if (f.editor && f.type !== 'longtext')
        c.addIssue({ code: 'custom', message: 'Code editors require a long-text field' });
    for (const f of d.fields)
      if (
        f.type === 'select' &&
        (!f.options?.length || new Set(f.options).size !== f.options.length)
      )
        c.addIssue({ code: 'custom', message: 'Choice fields need distinct options' });
    for (const f of d.fields)
      if (f.options && new Set(f.options).size !== f.options.length)
        c.addIssue({ code: 'custom', message: 'Field choices must be distinct' });
    if (d.features?.includes('ranking') && d.scope === 'own')
      c.addIssue({ code: 'custom', message: 'Relative ranking requires a shared index' });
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
  catalog: catalogueAttachment.optional(),
  title: text(1, 180),
  body: text(0, 20000),
  values: z.record(
    address,
    z.union([text(0, 5000), z.number().finite(), z.boolean(), ...Object.values(structuredSchemas)]),
  ),
  sourceUrl: z.union([z.null(), siteLink.refine((s) => s.startsWith('https://'))]).optional(),
});
export const appRecord = recordInput.extend({
  id: z.uuid(),
  revision: z.number().int().positive(),
  author: z.string(),
  createdAt: z.string(),
  updatedAt: z.string(),
  canEdit: z.boolean(),
  rankingRating: z.number().min(0).max(5).nullable().optional(),
});
export type AppRecord = z.infer<typeof appRecord>;
export type RecordInput = z.infer<typeof recordInput>;
export function validateRecord(resource: ResourceDefinition, raw: unknown): RecordInput {
  if (resource.telemetry || resource.conversations || resource.people)
    throw Error('This source uses its dedicated telemetry, conversation or profile editor');
  const input = recordInput.parse(raw);
  if (
    input.catalog &&
    resource.lookup &&
    resource.lookup !== 'none' &&
    input.catalog.kind !== resource.lookup
  )
    throw Error('The linked item must match this section’s configured catalogue');
  if (resource.project) {
    filePath.parse(input.values.path);
    if (
      input.title !== String(input.values.path).split('/').at(-1) ||
      input.sourceUrl ||
      input.catalog
    )
      throw Error('Use the filename as the title and omit source URLs');
  }

  for (const key of Object.keys(input.values))
    if (!resource.fields.some((f) => f.id === key)) throw Error('Unknown field: ' + key);
  for (const field of resource.fields) {
    const v = input.values[field.id];
    if (v === undefined || v === '') {
      if (field.required) throw Error(field.label + ' is required');
      continue;
    }
    if (field.required && Array.isArray(v) && !v.length)
      throw Error(field.label + ' needs at least one item');
    if (field.type in structuredSchemas) {
      structuredSchemas[field.type as keyof typeof structuredSchemas].parse(v);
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
  if (resource.fields.some((f) => f.type === 'ingredients'))
    for (const [key, min, max] of [
      ['servings', 1, 1000],
      ['prep', 0, 10080],
      ['cook', 0, 10080],
    ] as const) {
      const value = input.values[key];
      if (
        value !== undefined &&
        value !== '' &&
        (typeof value !== 'number' || value < min || value > max)
      )
        throw Error(`Use ${min}–${max} for ${key}`);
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

// Recipes assemble the same contracts; they do not introduce new application engines.
resourcePresets.push(
  ...(
    [
      [
        'books',
        'Reading library',
        'reviews',
        ['tracking', 'discussion'],
        [
          field('author', 'Author'),
          field('cover', 'Cover', 'image'),
          field('format', 'Format', 'select', ['Book', 'Audiobook', 'Essay']),
        ],
      ],
      [
        'anime',
        'Anime and manga library',
        'cards',
        ['tracking', 'discussion'],
        [
          field('cover', 'Cover', 'image'),
          field('format', 'Format', 'select', ['Anime', 'Manga']),
          field('episodes', 'Episodes or chapters', 'number'),
        ],
      ],
      [
        'games',
        'Games backlog',
        'cards',
        ['tracking', 'discussion'],
        [
          field('cover', 'Cover', 'image'),
          field('platform', 'Platform'),
          field('genre', 'Genre', 'select', [
            'Adventure',
            'Action',
            'Strategy',
            'Role-playing',
            'Puzzle',
            'Other',
          ]),
        ],
      ],
      [
        'places',
        'Places and dining diary',
        'reviews',
        ['tracking', 'discussion'],
        [
          field('cover', 'Photo', 'image'),
          field('location', 'Location'),
          field('cuisine', 'Cuisine', 'select', [
            'Local',
            'Asian',
            'European',
            'Middle Eastern',
            'Other',
          ]),
        ],
      ],
      [
        'forum',
        'Community forum',
        'feed',
        ['discussion', 'voting'],
        [
          field('channel', 'Channel', 'select', ['General', 'Help', 'Showcase']),
          field('cover', 'Image', 'image'),
        ],
      ],
      [
        'questions',
        'Questions and answers',
        'feed',
        ['discussion', 'voting', 'answers'],
        [field('topic', 'Topic', 'select', ['General', 'Technical', 'Creative'])],
      ],
      [
        'events',
        'Events and meetups',
        'calendar',
        ['rsvp', 'discussion', 'tracking'],
        [
          field('date', 'Event date', 'date'),
          field('venue', 'Venue'),
          field('category', 'Category', 'select', ['Meetup', 'Workshop', 'Performance']),
          field('tickets', 'External tickets', 'url'),
        ],
      ],
      [
        'listings',
        'Listings with external checkout',
        'cards',
        ['discussion', 'tracking'],
        [
          field('cover', 'Photo', 'image'),
          field('price', 'Price', 'number'),
          field('currency', 'Currency'),
          field('condition', 'Condition', 'select', ['New', 'Like new', 'Used']),
          field('purchase', 'External purchase link', 'url'),
        ],
      ],
      [
        'works',
        'Stories and chapters',
        'cards',
        ['discussion', 'annotations', 'tracking'],
        [
          field('series', 'Series or fandom'),
          field('chapter', 'Chapter number', 'number'),
          field('genre', 'Genre', 'select', ['Fiction', 'Poetry', 'Essay']),
          field('warnings', 'Content notes'),
          field('cover', 'Cover', 'image'),
        ],
      ],
      [
        'artworks',
        'Art community',
        'masonry',
        ['discussion', 'voting', 'tracking'],
        [
          field('cover', 'Artwork', 'image'),
          field('medium', 'Medium', 'select', [
            'Drawing',
            'Painting',
            'Photography',
            'Digital',
            'Other',
          ]),
        ],
      ],
      [
        'campaigns',
        'Campaign showcase',
        'cards',
        ['discussion', 'tracking'],
        [
          field('cover', 'Image', 'image'),
          field('goal', 'Goal (manually maintained)', 'number'),
          field('raised', 'Raised (manually maintained)', 'number'),
          field('deadline', 'Deadline', 'date'),
          field('pledge', 'External campaign link', 'url'),
        ],
      ],
    ] as [
      string,
      string,
      (typeof recordViews)[number],
      (typeof activityFeatures)[number][],
      ResourceDefinition['fields'],
    ][]
  ).map<(typeof resourcePresets)[number]>(([id, name, view, features, fields]) => ({
    id,
    name,
    view,
    definition: {
      name,
      description: 'A starting point for your community. Configure only what you need.',
      read: 'workspace',
      write: id === 'forum' || id === 'questions' ? 'members' : 'editors',
      scope: 'all',
      features,
      fields,
    },
  })),
);

for (const [id, name, fields, features, scope] of [
  [
    'film-ranked',
    'Relative film blog',
    resourcePresets
      .find((p) => p.id === 'films')!
      .definition.fields.filter((f) => f.id !== 'rating'),
    ['discussion', 'ranking'],
    'all',
  ],
  [
    'recipe-blog',
    'Recipe blog',
    [
      { ...field('ingredients', 'Ingredients', 'ingredients'), required: true },
      { ...field('steps', 'Method', 'steps'), required: true },
      field('servings', 'Base servings', 'number'),
      field('prep', 'Prep minutes', 'number'),
      field('cook', 'Cook minutes', 'number'),
      field('category', 'Course', 'select', ['Breakfast', 'Main', 'Side', 'Dessert', 'Drink']),
      field('cover', 'Photo', 'image'),
    ],
    ['discussion'],
    'all',
  ],
  [
    'music-review',
    'Music review with timeline',
    [
      field('artist', 'Artist'),
      field('audio', 'Audio', 'audio'),
      field('lyrics', 'Lyrics (optional)', 'longtext'),
      field('genius', 'Genius page (optional)', 'url'),
      field('lyrics-source', 'Lyrics source (optional)', 'url'),
      field('cover', 'Artwork', 'image'),
    ],
    ['discussion', 'annotations', 'timestamps', 'ranking'],
    'all',
  ],
  [
    'diary-blog',
    'Private diary',
    [
      { ...field('date', 'Entry date', 'date'), required: true },
      field('mood', 'Mood', 'select', ['Bright', 'Calm', 'Mixed', 'Difficult']),
      field('photos', 'Photos', 'gallery'),
    ],
    [],
    'own',
  ],
  [
    'art-process',
    'Art blog with drawing stages',
    [
      { ...field('stages', 'Drawing stages', 'gallery'), required: true },
      field('medium', 'Medium'),
      field('date', 'Created on', 'date'),
    ],
    ['discussion'],
    'all',
  ],
  [
    'ranked-tiers',
    'Tier board with relative ratings',
    resourcePresets.find((p) => p.id === 'tiers')!.definition.fields,
    ['ranking', 'discussion'],
    'all',
  ],
] as [
  string,
  string,
  ResourceDefinition['fields'],
  (typeof activityFeatures)[number][],
  ResourceDefinition['scope'],
][]) {
  resourcePresets.push({
    id,
    name,
    view:
      id === 'ranked-tiers'
        ? 'board'
        : id === 'diary-blog'
          ? 'feed'
          : id === 'film-ranked'
            ? 'reviews'
            : 'cards',
    definition: {
      name,
      description: 'Start writing, then customise only what you need.',
      read: 'workspace',
      write: scope === 'own' ? 'members' : 'editors',
      scope,
      fields: structuredClone(fields),
      features,
    },
  });
}

for (const [id, game] of Object.entries(gamePresets))
  resourcePresets.push({
    id,
    name: game.name + ' · ' + (id === 'castle-strategy' ? 'castle strategy' : 'city RPG'),
    view: 'cards',
    definition: {
      name: game.name,
      description: game.description,
      read: 'workspace',
      write: 'members',
      scope: 'all',
      fields: [],
      game: structuredClone(game),
    },
  });

resourcePresets.push({
  id: 'editor-workspace',
  name: 'IDE-style text workspace',
  view: 'table',
  definition: {
    name: 'Project files',
    description: 'Private text files for a tabbed editing workspace.',
    read: 'workspace',
    write: 'editors',
    scope: 'all',
    project: true,
    fields: [
      { id: 'path', label: 'File path', type: 'text', required: true },
      {
        id: 'syntax',
        label: 'Syntax',
        type: 'select',
        required: true,
        options: [...editorSyntaxes],
      },
    ],
  },
});

const keepsakeFields: ResourceDefinition['fields'] = [
  { id: 'image', label: 'Photograph', type: 'image', required: false },
  {
    id: 'category',
    label: 'Kind of keepsake',
    type: 'select',
    required: false,
    options: ['Objects', 'Words', 'Places'],
  },
  { id: 'date', label: 'Remembered on', type: 'date', required: false },
  { id: 'place', label: 'Place', type: 'text', required: false },
  {
    id: 'room',
    label: 'Palace room',
    type: 'select',
    required: false,
    options: ['Atrium', 'Memory room', 'Idea garden'],
  },
];
for (const [id, name, view, fields] of [
  [
    'journal-blog',
    'Personal journal',
    'feed',
    [
      { id: 'date', label: 'Date', type: 'date', required: false },
      {
        id: 'category',
        label: 'Section',
        type: 'select',
        required: false,
        options: ['Thoughts', 'Life & memory', 'Making things'],
      },
      { id: 'image', label: 'Cover photograph', type: 'image', required: false },
      { id: 'tags', label: 'Tags', type: 'text', required: false },
    ],
  ],
  ['keepsake-cabinet', 'Keepsake cabinet', 'masonry', keepsakeFields],
  ['dream-palace', 'Dream palace', 'palace', keepsakeFields],
] as const)
  resourcePresets.push({
    id,
    name,
    view,
    definition: {
      name,
      description: 'Writing and memories, collected at your own pace.',
      read: 'workspace',
      write: 'editors',
      scope: 'all',
      fields: structuredClone(fields) as ResourceDefinition['fields'],
    },
  });

resourcePresets.push(
  {
    id: 'coding-problems',
    name: 'Coding practice notebook',
    view: 'cards',
    definition: {
      name: 'Coding practice',
      description: 'Look up a public problem, record a solution and reflect on what you learned.',
      read: 'workspace',
      write: 'members',
      scope: 'own',
      features: ['tracking'],
      fields: [
        field('difficulty', 'Difficulty', 'select', ['Easy', 'Medium', 'Hard']),
        field('topics', 'Topics'),
        field('completed', 'Completed on', 'date'),
        { ...field('python-solution', 'Python solution', 'longtext'), editor: 'python' },
        { ...field('cpp-solution', 'C++ solution', 'longtext'), editor: 'cpp' },
        field('lessons', 'Lessons and mistakes', 'longtext'),
      ],
    },
  },
  {
    id: 'coding-conventions',
    name: 'Coding conventions',
    view: 'feed',
    definition: {
      name: 'Conventions',
      description: 'A living list of patterns, conventions and reminders to revisit.',
      read: 'workspace',
      write: 'members',
      scope: 'own',
      features: [],
      fields: [
        field('language', 'Language', 'select', ['General', 'Python', 'C++']),
        field('category', 'Category', 'select', [
          'Patterns',
          'Correctness',
          'Complexity',
          'Style',
          'Testing',
        ]),
      ],
    },
  },
);

resourcePresets.push({
  id: 'private-chat',
  name: 'Private direct and group conversations',
  view: 'chat',
  definition: {
    name: 'Private conversations',
    description:
      'Participant-only rooms for invited accounts. Separate from workspace-wide conversation records.',
    read: 'workspace',
    write: 'members',
    scope: 'all',
    fields: [],
    conversations: true,
  },
});

export function resourcePresetGroup(id: string) {
  if (id === 'edge-observatory') return 'Workspaces';
  if (['castle-strategy', 'city-rpg'].includes(id)) return 'Games';
  if (
    ['editor-workspace', 'projects', 'inbox', 'coding-problems', 'coding-conventions'].includes(id)
  )
    return 'Workspaces';
  if (
    [
      'posts',
      'profiles',
      'people',
      'chat',
      'private-chat',
      'forum',
      'questions',
      'events',
      'listings',
      'campaigns',
    ].includes(id)
  )
    return 'Community';
  if (
    [
      'films',
      'film-ranked',
      'pins',
      'music',
      'music-review',
      'books',
      'anime',
      'games',
      'places',
      'tiers',
      'ranked-tiers',
      'artworks',
      'art-process',
      'recipe-blog',
    ].includes(id)
  )
    return 'Media & interests';
  return 'Writing & memories';
}

resourcePresets.push({
  id: 'people',
  name: 'People · follows, matching and opt-in pairing',
  view: 'profiles',
  definition: {
    name: 'Our people',
    description: 'Profiles and mutual connections for invited members.',
    read: 'workspace',
    write: 'members',
    scope: 'all',
    fields: [],
    people: true,
  },
});

// Presets describe the section's authoring task; entry writers never choose another task type.
for (const preset of resourcePresets) {
  if (['film-ranked', 'films'].includes(preset.id)) preset.definition.lookup = 'film';
  else if (['music', 'music-review'].includes(preset.id)) preset.definition.lookup = 'music';
  else if (preset.id === 'coding-problems') preset.definition.lookup = 'problem';
  else if (['pins', 'image-board', 'artworks', 'art-process'].includes(preset.id))
    preset.definition.lookup = 'image';
  else preset.definition.lookup = 'none';
}

resourcePresets.push({
  id: 'edge-observatory',
  name: 'Telemetry · regions, CDNs and customer impact',
  view: 'table',
  definition: {
    name: 'Delivery telemetry',
    description:
      'Private five-minute aggregates for geographic service health and customer distribution.',
    read: 'workspace',
    write: 'editors',
    scope: 'all',
    fields: [],
    telemetry: true,
    lookup: 'none',
  },
});
