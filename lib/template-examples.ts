import { blankSite, newBlock, siteSchema, type SiteDefinition } from './site-builder';
import {
  resourcePresets,
  resourceDefinition,
  validateRecord,
  type ResourceDefinition,
  type RecordInput,
  type recordViews,
} from './records';
import { starterFiles } from './project-files';
import { arrangeWebsite, placeUnarrangedPages } from './website-palace';
import { walkBlocks } from './site-library';
export const exampleMarker = 'In-Between filled examples v5';
export const examplePages = [
  [
    'delivery-observatory',
    'Delivery observatory',
    'Interactive world → region → CDN exploration, customer distribution, missing-data states and issue evidence using clearly labelled fictional measurements.',
  ],
  [
    'mixed-journal',
    'A mixed personal blog',
    'A journal with embedded film, music and recipe entries, linking to the complete review pages.',
  ],
  ['film-note', 'One film review', 'A single entry reused from the film index.'],
  [
    'song-note',
    'One song review',
    'A single music entry with the original playback and annotations.',
  ],
  ['recipe-note', 'One recipe', 'The same recipe embedded in a journal and shown on its own page.'],
  [
    'workbench',
    'Writing & publishing',
    'Task-based authoring, private drafts, revision history, scheduling, shared media and content transfer.',
  ],
  [
    'people',
    'People & matching',
    'Opt-in profiles, follows, mutual matching and private conversations. Invite a second account to test together.',
  ],
  [
    'self-hosted-builder',
    'Builder within a page',
    'The site builder is itself an atomic component you can reuse inside your own pages.',
  ],
  ['journal', 'Journal', 'Long-form writing, headings, lists and photographs.'],
  ['keepsakes', 'Keepsakes', 'Objects, places and memories with photos and room assignments.'],
  [
    'palace',
    'Dream palace',
    'Design saved rooms, connect doors, place memories and walk through the lazy 3D view.',
  ],
  ['films', 'Film reviews', 'Relative ordering, closeness and automatic ratings.'],
  [
    'music',
    'Music reviews',
    'Original sample audio, timestamp comments and quoted lyric annotations.',
  ],
  [
    'recipes',
    'Recipe book',
    'Portion scaling, ingredient checklist, illustrated steps and timers.',
  ],
  ['diary', 'Diary', 'Private dated entries with mood and photos.'],
  ['art', 'Art process', 'An original drawing with browsable stages.'],
  ['boards', 'Inspiration board', 'A masonry board of original sample images.'],
  ['tiers', 'Tier list', 'Automatic tiers from the same relative ranking system.'],
  ['reading', 'Reading journal', 'A library with personal progress and notes.'],
  ['places', 'Places journal', 'Photos and reviews of places worth remembering.'],
  [
    'dashboard',
    'Personal dashboard',
    'Projects, sample notifications, a calendar and a weekly spreadsheet.',
  ],
  ['editor', 'Text workspace', 'File explorer, editor tabs, split groups and saved project files.'],
  ['panels', 'Windows and panels', 'Reusable draggable windows, split panes and persistent tabs.'],
  ['castle', 'Castle strategy', 'Building, production and timed adventures.'],
  ['city', 'City RPG', 'Jobs, training, equipment and missions.'],
  [
    'coding',
    'Coding notebook',
    'Editable conventions, problem notes and Python/C++ solutions with optional public problem lookup.',
  ],
  [
    'conversations',
    'Private conversations',
    'Create participant-only rooms using invited accounts.',
  ],
] as const;
export const exampleGroups = [
  {
    name: 'Start with your personal space',
    paths: ['mixed-journal', 'workbench', 'journal', 'keepsakes', 'palace', 'diary'],
  },
  {
    name: 'Reviews and collections',
    paths: [
      'films',
      'film-note',
      'music',
      'song-note',
      'recipes',
      'recipe-note',
      'art',
      'boards',
      'tiers',
      'reading',
      'places',
    ],
  },
  {
    name: 'Work and make things',
    paths: ['delivery-observatory', 'dashboard', 'coding', 'editor', 'panels'],
  },
  { name: 'People and conversations', paths: ['people', 'conversations'] },
  { name: 'Games and advanced building', paths: ['castle', 'city', 'self-hosted-builder'] },
];
export type ExampleAssets = { images: string[]; audio?: string };
export type ExampleSource = {
  id: string;
  definition: ResourceDefinition;
  records: RecordInput[];
  recordIds: string[];
};
export function buildExampleSite(id: string, assets: ExampleAssets = { images: [] }) {
  const site = blankSite(id, 'The personal-space playground');
  site.description = exampleMarker;
  const resources: ExampleSource[] = [];
  function source(preset: string, records: RecordInput[] = []) {
    const definition = structuredClone(resourcePresets.find((p) => p.id === preset)!.definition);
    definition.read = 'workspace';
    const r = {
      id: crypto.randomUUID(),
      definition: resourceDefinition.parse(definition),
      recordIds: records.map(() => crypto.randomUUID()),
      records: records.map((i) => validateRecord(definition, i)),
    };
    resources.push(r);
    return r;
  }
  const image = (i: number) =>
    assets.images.length ? assets.images[i % assets.images.length] : undefined;
  const picture = (key: string, i: number) => (image(i) ? { [key]: image(i)! } : {});
  const entry = (title: string, body: string, values: RecordInput['values'] = {}): RecordInput => ({
    title: '[Sample] ' + title,
    body,
    values,
  });
  const journal = source('journal-blog', [
    entry(
      'A place for the loose ends',
      '# A small beginning\n\nNot everything needs to become a project. Some things deserve a place simply because they mattered.\n\n## Things to keep\n\n- A sentence heard on a train\n- The light just before rain\n- An idea that is still becoming itself\n\n> Pay attention. There is more here than you think.',
      { date: '2026-12-01', category: 'Thoughts', ...picture('image', 0) },
    ),
  ]);
  const memories = source('keepsake-cabinet', [
    entry(
      'A small stone',
      'An ordinary object from an imagined walk. This is sample writing, ready to replace.',
      { category: 'Objects', room: 'Atrium', date: '2026-12-01', ...picture('image', 0) },
    ),
    entry(
      'The rain-lit window',
      'A remembered place, rendered as an original abstract sample image.',
      { category: 'Places', room: 'Memory room', ...picture('image', 1) },
    ),
    entry('A sentence worth keeping', 'Leave room for what you have not imagined yet.', {
      category: 'Words',
      room: 'Idea garden',
      ...picture('image', 2),
    }),
  ]);
  const film = source('film-ranked', [
    entry(
      'The long way home',
      'An invented film review: quiet pacing and patient attention to place.',
      { year: 2026, director: 'Sample filmmaker', ...picture('cover', 1) },
    ),
    entry('A room of rain', 'An invented second film. Try moving it between the others.', {
      year: 2025,
      ...picture('cover', 2),
    }),
    entry('The last lantern', 'A third fictional film to make the closeness control meaningful.', {
      year: 2024,
      ...picture('cover', 0),
    }),
  ]);
  const practice = source('coding-problems', [
    entry(
      'Pair practice',
      'Explain a linear-time way to find a pair with a target sum. This is original sample practice writing, not an imported statement.',
      {
        difficulty: 'Easy',
        topics: 'Hash maps',
        'python-solution':
          'def find_pair(values, target):\n    seen = {}\n    for i, value in enumerate(values):\n        if target - value in seen:\n            return [seen[target - value], i]\n        seen[value] = i\n    return []',
        'cpp-solution': '// Add your C++ solution here',
        lessons: 'Check duplicate values and avoid reusing the same index.',
      },
    ),
  ]);
  const conventions = source('coding-conventions', [
    entry(
      'State the invariant first',
      'Before writing the loop, say what the map contains at each step. Test empty input, duplicates and the smallest valid case.',
      { language: 'General', category: 'Correctness' },
    ),
  ]);
  const conversations = source('private-chat');
  const music = source('music-review', [
    entry(
      'Evening loop',
      'A short original synthesised tone for testing playback and timestamp comments. Open Details & activity to annotate the sample lyric or jump to a timestamp.',
      {
        artist: 'Original test audio',
        lyrics: 'Keep a little light for the way back home.\nLet the evening find its own shape.',
        ...picture('cover', 2),
        ...(assets.audio ? { audio: assets.audio } : {}),
      },
    ),
  ]);
  const recipe = source('recipe-blog', [
    entry(
      'Rosemary flatbread',
      'A sample recipe for testing the recipe tools. Adjust it to your own recipe before cooking.',
      {
        servings: 2,
        prep: 10,
        cook: 8,
        category: 'Side',
        ingredients: [
          { quantity: 200, unit: 'g', item: 'flour' },
          { quantity: 120, unit: 'ml', item: 'water' },
          { quantity: 1, unit: 'tsp', item: 'olive oil' },
        ],
        steps: [
          {
            text: 'Combine the ingredients into a soft dough.',
            seconds: 15,
            ...picture('imageUrl', 0),
          },
          { text: 'Rest, then roll into small flatbreads.', seconds: 20 },
          {
            text: 'Cook in a hot pan until golden on both sides.',
            seconds: 30,
            ...picture('imageUrl', 1),
          },
        ],
        ...picture('cover', 0),
      },
    ),
  ]);
  const diary = source('diary-blog', [
    entry(
      'An ordinary good day',
      'A fictional private diary entry. This source remains personal even if the surrounding example is published.',
      {
        date: '2026-12-01',
        mood: 'Calm',
        ...(image(1)
          ? { photos: [{ imageUrl: image(1)!, caption: 'Original sample artwork' }] }
          : {}),
      },
    ),
  ]);
  const art = source(
    'art-process',
    assets.images.length
      ? [
          entry('An imagined landscape', 'Move through the original sample drawing stages.', {
            medium: 'Procedural sample artwork',
            date: '2026-12-01',
            stages: assets.images.map((imageUrl, i) => ({
              imageUrl,
              caption:
                ['First shapes', 'Colour and light', 'Final composition'][i] || 'Another stage',
            })),
          }),
        ]
      : [],
  );
  const boards = source(
    'pins',
    [0, 1, 2].map((i) =>
      entry(
        'Colour study ' + (i + 1),
        'An original sample image; replace it with your own keepsake.',
        { category: 'Light and colour', ...picture('cover', i) },
      ),
    ),
  );
  const tiers = source('ranked-tiers', [
    entry('Slow mornings', 'Try adjusting this entry’s relative position.', picture('cover', 0)),
    entry('Rainy walks', 'The board follows computed rating bands.', picture('cover', 1)),
    entry('Old notebooks', 'An unhurried collection.', picture('cover', 2)),
  ]);
  const reading = source('books', [
    entry(
      'An imaginary field guide',
      'A fictional reading entry for testing saved status, progress and private notes.',
      { author: 'Sample author', format: 'Book', ...picture('cover', 1) },
    ),
  ]);
  const places = source('places', [
    entry('A quiet corner café', 'An imagined place rather than a real recommendation.', {
      location: 'An imagined town',
      cuisine: 'Local',
      ...picture('cover', 2),
    }),
  ]);
  const projects = source('projects', [
    entry('Make space for memories', 'A sample project card.', {
      stage: 'In progress',
      date: '2026-12-05',
    }),
    entry('Write a monthly reflection', 'A second sample card.', {
      stage: 'To do',
      date: '2026-12-10',
    }),
  ]);
  const inbox = source('inbox', [
    entry(
      'Sample notification',
      'A fictional notification for trying labels and saved state; no real external service is connected.',
      { stage: 'Inbox', date: '2026-12-01' },
    ),
  ]);
  const events = source('events', [
    entry('An afternoon for making things', 'An invented event.', {
      date: '2026-12-06',
      venue: 'At home',
      category: 'Workshop',
    }),
  ]);
  const editor = source('editor-workspace', starterFiles);
  const people = source('people');
  const castle = source('castle-strategy'),
    city = source('city-rpg');
  const record = (s: ExampleSource, title: string, view: string) => ({
    ...newBlock('records'),
    title,
    settings: { resourceId: s.id, recordView: view as (typeof recordViews)[number] },
  });
  const pages: Record<string, SiteDefinition['pages'][number]['blocks']> = {
    'mixed-journal': [
      {
        ...newBlock('markdown'),
        title: 'Notes from a curious week',
        text: 'A film that stayed with me, a song on repeat, and something to cook. Each card below is the original entry, reused here. Open its page for the full context.',
      },
      ...[
        ['film-note', 'A film from my week'],
        ['song-note', 'On repeat'],
        ['recipe-note', 'From the kitchen'],
      ].map(([path, title]) => ({
        ...newBlock('page-embed'),
        title,
        href: '/' + path,
        settings: { embedMode: 'component' as const },
      })),
    ],
    'film-note': [
      {
        ...record(film, 'Film review', 'reviews'),
        settings: { resourceId: film.id, recordId: film.recordIds[0], recordView: 'reviews' },
      },
    ],
    'song-note': [
      {
        ...record(music, 'Music review', 'cards'),
        settings: { resourceId: music.id, recordId: music.recordIds[0], recordView: 'cards' },
      },
    ],
    'recipe-note': [
      {
        ...record(recipe, 'Recipe', 'cards'),
        settings: { resourceId: recipe.id, recordId: recipe.recordIds[0], recordView: 'cards' },
      },
    ],
    workbench: [{ ...newBlock('authoring'), title: 'Your writing workspace' }],
    people: [record(people, 'Our community', 'cards')],
    'self-hosted-builder': [{ ...newBlock('site-workshop'), title: 'Website workshop' }],
    journal: [record(journal, 'Journal', 'feed')],
    keepsakes: [record(memories, 'Keepsake cabinet', 'masonry')],
    palace: [record(memories, 'Dream palace', 'palace')],
    films: [record(film, 'Film index', 'reviews')],
    music: [record(music, 'Music notebook', 'cards')],
    recipes: [record(recipe, 'Recipe book', 'cards')],
    diary: [record(diary, 'Private diary', 'feed')],
    art: [record(art, 'Drawing stages', 'cards')],
    boards: [record(boards, 'Inspiration board', 'masonry')],
    tiers: [
      {
        ...record(tiers, 'Relative tier board', 'board'),
        layout: 'list' as const,
        settings: {
          resourceId: tiers.id,
          recordView: 'board',
          recordDesign: { automaticTiers: true },
        },
      },
    ],
    reading: [record(reading, 'Reading journal', 'reviews')],
    places: [record(places, 'Places journal', 'reviews')],
    dashboard: [
      {
        ...newBlock('tabs'),
        title: 'Find your bearings',
        settings: { keepMounted: true },
        children: [
          record(projects, 'Projects', 'board'),
          record(inbox, 'Sample notifications', 'inbox'),
          record(events, 'Calendar', 'calendar'),
        ],
      },
      {
        ...newBlock('spreadsheet'),
        title: 'A sample week',
        settings: {
          columnHeaders: ['Day', 'Minutes'],
          cells: [
            ['Monday', '25'],
            ['Tuesday', '40'],
            ['Total', '=SUM(B1:B2)'],
          ],
        },
      },
    ],
    editor: [
      {
        ...newBlock('editor-workspace'),
        title: 'Project notebook',
        settings: { resourceId: editor.id },
      },
    ],
    panels: [
      {
        ...newBlock('desktop'),
        title: 'A desktop made from reusable windows',
        children: [
          {
            ...newBlock('window'),
            title: 'Scratchpad',
            children: [
              {
                ...newBlock('text-editor'),
                settings: {
                  editorText:
                    'Write a thought here. Minimise and restore this window; your text remains.',
                  editorSyntax: 'text',
                },
              },
            ],
          },
          {
            ...newBlock('window'),
            title: 'Reference notes',
            children: [
              {
                ...newBlock('markdown'),
                text: 'Move this window by its title bar. Arrow buttons also move it. The window is one complete component.',
              },
            ],
          },
        ],
      },
      {
        ...newBlock('split-pane'),
        title: 'Compare two thoughts',
        children: [
          { ...newBlock('text-editor'), title: 'Left draft' },
          { ...newBlock('text-editor'), title: 'Right draft' },
        ],
      },
    ],
    'delivery-observatory': [
      {
        ...newBlock('telemetry'),
        title: 'Global delivery observatory',
        settings: { telemetryDemo: true, telemetryView: 'explorer', telemetryLayout: 'map-first' },
      },
    ],
    castle: [{ ...newBlock('game'), title: 'Rosekeep', settings: { resourceId: castle.id } }],
    city: [{ ...newBlock('game'), title: 'After Hours', settings: { resourceId: city.id } }],
    coding: [record(practice, 'Problems', 'cards'), record(conventions, 'Conventions', 'feed')],
    conversations: [record(conversations, 'Participant-only rooms', 'chat')],
  };
  const first = site.pages[0];
  site.pages = [
    {
      ...first,
      templateId: '',
      blocks: [
        {
          ...newBlock('hero'),
          title: 'Try the pieces. Make them yours.',
          text: 'An isolated, editable set of filled examples. Every image, entry and audio clip is labelled sample content.',
          layout: 'list' as const,
        },
        ...exampleGroups.flatMap((group) => [
          { ...newBlock('heading'), title: group.name },
          {
            ...newBlock('layout'),
            title: group.name,
            settings: { columns: 3 as const },
            children: examplePages
              .filter(([path]) => group.paths.includes(path))
              .map(([path, title, description]) => ({
                ...newBlock('links'),
                title,
                text: description,
                href: '/' + path,
              })),
          },
        ]),
      ],
    },
    ...examplePages.map(([path, title, description]) => ({
      ...structuredClone(first),
      id: path,
      path: '/' + path,
      title,
      description,
      templateId: '',
      blocks: [
        { ...newBlock('hero'), title, text: description, layout: 'list' as const },
        ...pages[path],
      ],
    })),
  ];
  site.navigation = [
    { label: 'Examples', path: '/' },
    { label: 'Mixed blog', path: '/mixed-journal' },
    { label: 'Journal', path: '/journal' },
    { label: 'Keepsakes', path: '/keepsakes' },
    { label: 'Palace', path: '/palace' },
    { label: 'Music', path: '/music' },
    { label: 'Dashboard', path: '/dashboard' },
  ];
  for (const page of site.pages.filter((p) =>
    ['/film-note', 'song-note', 'recipe-note'].includes(p.path),
  ))
    for (const block of walkBlocks(page.blocks).filter((b) => b.kind === 'records'))
      block.settings.recordDesign = {
        ...block.settings.recordDesign,
        composition: 'split',
        regions: { media: 'aside', rating: 'aside', writing: 'main', audio: 'main' },
      };
  site.pagePalace = placeUnarrangedPages(arrangeWebsite(site));
  return { site: siteSchema.parse(site), resources };
}
