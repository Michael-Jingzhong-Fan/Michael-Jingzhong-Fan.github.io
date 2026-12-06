import {
  newBlock,
  type SiteBlock,
  type SitePage,
  type PageFrame,
  type SiteDefinition,
} from './site-builder';
import { capabilities, capabilityKinds } from './capabilities';
import { linkedInstance } from './site-library';
import { dockEdges, type DockEdge } from './site-modules';

export type PageRegions = Record<DockEdge, SiteBlock[]> & { content: SiteBlock[] };
/** Docked navigation belongs to the page frame, even when moved out of a nested section. */
export function pageRegions(blocks: SiteBlock[]): PageRegions {
  const regions: PageRegions = { top: [], left: [], right: [], bottom: [], content: [] };
  function visit(items: SiteBlock[]): SiteBlock[] {
    return items.flatMap((item) => {
      const edge = item.settings.navigationEdge;
      if (item.kind === 'navigation' && edge && edge !== 'flow') {
        regions[edge].push(item);
        return [];
      }
      return [{ ...item, children: visit(item.children) }];
    });
  }
  regions.content = visit(blocks);
  return regions;
}
export function freshBlocks(blocks: SiteBlock[]): SiteBlock[] {
  const copy = structuredClone(blocks);
  const all = (items: SiteBlock[]): SiteBlock[] => items.flatMap((b) => [b, ...all(b.children)]);
  const ids = new Map(all(copy).map((b) => [b.id, 'part-' + crypto.randomUUID()]));
  for (const b of all(copy)) {
    b.id = ids.get(b.id)!;
    if (b.settings.targetId && ids.has(b.settings.targetId))
      b.settings.targetId = ids.get(b.settings.targetId);
  }
  return copy;
}
/** Capture the effective page, including inherited sections and frame choices. */
export function capturePagePreset(
  site: SiteDefinition,
  page: Pick<SitePage, 'blocks' | 'frame' | 'templateId'>,
  name: string,
  id: string,
): SiteDefinition['templates'][number] {
  const inherited = site.templates.find((t) => t.id === page.templateId);
  return {
    id,
    name,
    blocks: freshBlocks([...(inherited?.blocks || []), ...page.blocks]),
    footerStyle:
      page.frame.footerStyle && page.frame.footerStyle !== 'inherit'
        ? page.frame.footerStyle
        : inherited?.footerStyle,
    navigationStyle:
      page.frame.navigationStyle !== 'inherit'
        ? page.frame.navigationStyle
        : inherited && inherited.navigationStyle !== 'inherit'
          ? inherited.navigationStyle
          : site.theme.navigationStyle,
    composition:
      page.frame.composition !== 'inherit'
        ? page.frame.composition
        : inherited?.composition || 'stack',
    navigation: structuredClone(
      page.frame.navigation ??
        (inherited?.navigation.length ? inherited.navigation : site.navigation),
    ),
  };
}
export type LayoutPreset = {
  id: string;
  name: string;
  description: string;
  diagram: string;
  build: () => { blocks: SiteBlock[]; frame: PageFrame };
};
const text = (title: string, body = 'Add your writing here.') => ({
  ...newBlock('markdown'),
  title,
  text: body,
});
const nav = (edge: DockEdge, collapsible = false): SiteBlock => ({
  ...newBlock('navigation'),
  title: edge === 'left' || edge === 'right' ? 'Explore' : 'Navigation',
  settings: {
    navigationEdge: edge,
    navigationMode: collapsible ? 'collapsible' : 'expanded',
    navigationSticky: true,
  },
});
const columns = (
  children: SiteBlock[],
  count = 2,
  ratio: 'even' | 'sidebar-left' = 'even',
): SiteBlock => ({
  ...newBlock('layout'),
  title: 'Content region',
  settings: { columns: count, ratio },
  children,
});
const frame: PageFrame = { navigationStyle: 'none', composition: 'stack' };
export const layoutPresets: LayoutPreset[] = [
  {
    id: 'scroll',
    name: 'Scrolling story',
    description: 'One top menu and a clear sequence of full-width sections.',
    diagram: 'story',
    build: () => ({
      frame,
      blocks: [
        nav('top'),
        { ...newBlock('hero'), title: 'A space for your story', text: 'Introduce your world.' },
        text('The next chapter'),
        text('Keep exploring'),
      ],
    }),
  },
  {
    id: 'sidebar',
    name: 'Sidebar workspace',
    description: 'A collapsible side menu beside a spacious main column.',
    diagram: 'sidebar',
    build: () => ({
      frame,
      blocks: [
        nav('left', true),
        { ...newBlock('hero'), title: 'Your workspace', layout: 'list' },
        text('Start here'),
      ],
    }),
  },
  {
    id: 'dashboard',
    name: 'Dashboard',
    description: 'Top navigation, a side dock and boxes for your tools.',
    diagram: 'dashboard',
    build: () => ({
      frame,
      blocks: [
        nav('top'),
        nav('left', true),
        text('At a glance', 'A home for your tools and updates.'),
        columns([text('Today'), text('Notes'), newBlock('spreadsheet')], 3),
      ],
    }),
  },
  {
    id: 'magazine',
    name: 'Magazine',
    description: 'A headline followed by two columns for stories and keepsakes.',
    diagram: 'magazine',
    build: () => ({
      frame,
      blocks: [
        nav('top'),
        { ...newBlock('hero'), title: 'From the margins' },
        columns([text('A longer story'), text('Small things worth keeping')]),
      ],
    }),
  },
  {
    id: 'gallery',
    name: 'Gallery',
    description: 'A quiet introduction, three content boxes and a bottom menu.',
    diagram: 'gallery',
    build: () => ({
      frame,
      blocks: [
        { ...newBlock('hero'), title: 'A collection of moments', layout: 'list' },
        columns([text('First collection'), text('Second collection'), text('Third collection')], 3),
        nav('bottom'),
      ],
    }),
  },
  {
    id: 'knowledge',
    name: 'Knowledge notebook',
    description: 'A Notion-inspired reading space with contents, callouts and expandable notes.',
    diagram: 'sidebar',
    build: () => ({
      frame,
      blocks: [
        nav('left', true),
        {
          ...newBlock('hero'),
          layout: 'list',
          title: 'A living notebook',
          text: 'Ideas, references, and things worth keeping.',
        },
        newBlock('toc'),
        { ...newBlock('heading'), title: 'Start here' },
        {
          ...newBlock('callout'),
          title: 'A thought worth keeping',
          text: 'Use callouts for context, reminders and useful links.',
        },
        { ...newBlock('toggle'), title: 'Read the background' },
        newBlock('pages'),
      ],
    }),
  },
  {
    id: 'documentation',
    name: 'Documentation hub',
    description: 'Navigation, a page directory and tabbed reference material.',
    diagram: 'sidebar',
    build: () => ({
      frame,
      blocks: [
        nav('top'),
        nav('left', true),
        { ...newBlock('hero'), layout: 'list', title: 'Find your way around' },
        newBlock('pages'),
        { ...newBlock('tabs'), title: 'Quick reference' },
      ],
    }),
  },
  {
    id: 'faq',
    name: 'Questions & answers',
    description: 'A simple, expandable FAQ with clear sections.',
    diagram: 'story',
    build: () => ({
      frame,
      blocks: [
        nav('top'),
        { ...newBlock('hero'), layout: 'list', title: 'A few useful answers' },
        ...['How does this work?', 'Where should I begin?', 'What happens next?'].map((title) => ({
          ...newBlock('toggle'),
          title,
        })),
      ],
    }),
  },
  {
    id: 'profile',
    name: 'Personal link page',
    description: 'A compact introduction and a collection of useful destinations.',
    diagram: 'story',
    build: () => ({
      frame,
      blocks: [
        { ...newBlock('hero'), layout: 'list', title: 'Hello, I’m Michael.' },
        { ...newBlock('button'), title: 'Read my journal', href: '/journal' },
        { ...newBlock('links'), title: 'A place for things worth keeping', href: '/collections' },
        { ...newBlock('quote'), title: 'A note to myself', text: 'Pay a little more attention.' },
        nav('bottom'),
      ],
    }),
  },
  {
    id: 'blank',
    name: 'Empty canvas',
    description: 'No global menu. Add your own navigation and content regions.',
    diagram: 'blank',
    build: () => ({ frame: { ...frame, footerStyle: 'none' }, blocks: [] }),
  },
  ...[
    ['film-diary', 'Film diary', 'reviews'],
    ['reading-library', 'Reading library', 'reviews'],
    ['games-library', 'Games backlog', 'cards'],
    ['community-forum', 'Community forum', 'feed'],
    ['questions-answers', 'Questions and answers', 'feed'],
    ['events-board', 'Events and meetups', 'calendar'],
    ['marketplace', 'Marketplace listings', 'cards'],
    ['story-archive', 'Story archive', 'cards'],
    ['art-community', 'Art community', 'masonry'],
    ['campaign-showcase', 'Campaign showcase', 'cards'],
    ['image-board', 'Image board', 'masonry'],
    ['community-feed', 'Community feed', 'feed'],
    ['profile-directory', 'Profile directory', 'profiles'],
    ['listening-room', 'Listening room', 'cards'],
    ['inbox-workspace', 'Inbox workspace', 'inbox'],
    ['conversation', 'Conversation room', 'chat'],
    ['ranking-board', 'Ranking board', 'board'],
  ].map(([id, name, view]): LayoutPreset => ({
    id,
    name,
    description: 'Connect a data source, then add real entries through its generated form.',
    diagram: view === 'inbox' ? 'sidebar' : 'dashboard',
    build: () => ({
      frame,
      blocks: [
        nav(view === 'inbox' ? 'left' : 'top', view === 'inbox'),
        { ...newBlock('hero'), title: name, layout: 'list' },
        {
          ...newBlock('records'),
          layout: id === 'ranking-board' ? 'list' : 'grid',
          settings: {
            recordView: view as NonNullable<SiteBlock['settings']['recordView']>,
            recordDesign: {
              preset:
                id === 'conversation'
                  ? 'message'
                  : id === 'ranking-board'
                    ? 'compact'
                    : ['image-board', 'listening-room'].includes(id)
                      ? 'media'
                      : 'standard',
            },
          },
        },
      ],
    }),
  })),
];

export const dockCategories = [
  {
    id: 'structure',
    name: 'Sections & boxes',
    hint: 'Arrange the page before adding its contents.',
  },
  { id: 'navigation', name: 'Navigation', hint: 'Drop a menu at any highlighted frame edge.' },
  { id: 'writing', name: 'Writing & links', hint: 'Headlines, stories and places to explore.' },
  { id: 'media', name: 'Photos & video', hint: 'Images, video, music and recordings.' },
  {
    id: 'tools',
    name: 'Data & applications',
    hint: 'Working tables, dashboards and the memory palace.',
  },
  {
    id: 'connections',
    name: 'Calls & checkout',
    hint: 'Connect meeting rooms and hosted payments.',
  },
] as const;
export type LibraryItem = {
  type: string;
  kind: SiteBlock['kind'];
  name: string;
  description: string;
  category: string;
  symbol: string;
  make: () => SiteBlock;
};
const item = (
  kind: SiteBlock['kind'],
  name: string,
  description: string,
  category: string,
  symbol: string,
  make = () => newBlock(kind),
): LibraryItem => ({ type: kind, kind, name, description, category, symbol, make });
export const componentLibrary: LibraryItem[] = [
  item(
    'layout',
    'Two boxes',
    'A responsive section with two content regions.',
    'structure',
    '▥',
    () => columns([text('Left region'), text('Right region')]),
  ),
  {
    ...item(
      'layout',
      'Three boxes',
      'Three equal regions; stacks on mobile.',
      'structure',
      '▤',
      () => columns([text('First region'), text('Second region'), text('Third region')], 3),
    ),
    type: 'three-boxes',
  },
  {
    ...item(
      'layout',
      'Sidebar + content',
      'A narrow box beside a wide content region.',
      'structure',
      '◧',
      () => columns([text('Sidebar'), text('Main region')], 2, 'sidebar-left'),
    ),
    type: 'sidebar-boxes',
  },
  item(
    'navigation',
    'Navigation dock',
    'Horizontal at top/bottom; vertical at either side.',
    'navigation',
    '☰',
  ),
  item(
    'hero',
    'Heading & introduction',
    'A headline, introduction and optional action.',
    'writing',
    'H',
  ),
  item('markdown', 'Text & article', 'Formatted writing with headings and links.', 'writing', '¶'),
  item('links', 'Link card', 'A clear action that opens another page.', 'writing', '↗'),
  item(
    'collection',
    'Content library',
    'A searchable section of posts. Choose its source after placing it.',
    'writing',
    '▧',
  ),
  item('image', 'Photograph', 'Upload a photo and add a caption.', 'media', '▣'),
  item('video', 'Video player', 'Upload MP4/WebM with native playback and seeking.', 'media', '▶'),
  item(
    'telemetry',
    'Telemetry explorer',
    'World, regional and CDN health with customer distribution and issue drill-downs.',
    'tools',
    '◎',
  ),
  item('spreadsheet', 'Spreadsheet', 'Editable data, formulas, filtering and CSV.', 'tools', '▦'),
  item(
    'feature',
    'Original site feature',
    'The original site’s journal, keepsakes, dashboard or palace, using its existing data.',
    'tools',
    '◇',
  ),
  item('call', 'Meeting room', 'An explicit click-to-join Jitsi room.', 'connections', '◉'),
  item(
    'product',
    'Product & checkout',
    'A product card linked to your payment provider.',
    'connections',
    '◈',
  ),
];
export function libraryForSite(site: SiteDefinition): LibraryItem[] {
  return [
    ...componentLibrary,
    ...[
      ['shop', 'Shop & enquiries', 'listings'],
      ['chat', 'Private chat', 'private-chat'],
      ['inbox', 'Inbox', 'inbox'],
      ['film', 'Film reviews', 'film-ranked'],
      ['music', 'Music reviews', 'music-review'],
      ['recipes', 'Recipes', 'recipe-blog'],
      ['coding', 'Coding notebook', 'coding-problems'],
    ].map(([id, name, preset]) => ({
      type: 'application-' + id,
      kind: id === 'shop' || id === 'coding' ? ('layout' as const) : ('records' as const),
      name,
      description:
        id === 'shop'
          ? 'Product catalogue and private enquiry desk. Configure each part once; purchasing uses hosted checkout.'
          : id === 'coding'
            ? 'Problem notebook and shared conventions. Configure each part once; customise their layout together.'
            : 'Ready-made application: choose its collection and entry layout in Configure.',
      category: 'tools',
      symbol: '▣',
      make: () => {
        if (id === 'shop' || id === 'coding') {
          const parts =
            id === 'shop'
              ? [
                  ['Products', 'listings'],
                  ['Private enquiries', 'private-chat'],
                ]
              : [
                  ['Problems', 'coding-problems'],
                  ['Conventions', 'coding-conventions'],
                ];
          return {
            ...newBlock('layout'),
            title: name,
            settings: { columns: 1, applicationGroup: id as 'shop' | 'coding' },
            children: parts.map(([title, resourcePreset]) => ({
              ...newBlock('records'),
              title,
              settings: { resourcePreset },
            })),
          };
        }
        return { ...newBlock('records'), title: name, settings: { resourcePreset: preset } };
      },
    })),
    ...capabilityKinds
      .filter(
        (kind) =>
          !componentLibrary.some((i) => i.kind === kind) &&
          kind !== 'instance' &&
          !kind.startsWith('interface-'),
      )
      .map((kind) => ({ type: kind, kind, ...capabilities[kind], make: () => newBlock(kind) })),
    ...(site.id === 'studio-interface'
      ? capabilityKinds
          .filter((k) => k.startsWith('interface-'))
          .map((kind) => ({ type: kind, kind, ...capabilities[kind], make: () => newBlock(kind) }))
      : []),
    ...site.snippets.map((snippet, index) => ({
      type: 'linked-instance-' + index,
      kind: 'instance' as const,
      name: snippet.name,
      description: 'Linked · version ' + snippet.versions.at(-1)!.version,
      category: 'saved',
      symbol: '⟲',
      make: () => linkedInstance(snippet),
    })),
    ...site.templates
      .filter((t) => t.blocks.length > 0)
      .map((t, index) => {
        const kind = t.blocks.length === 1 ? t.blocks[0].kind : 'layout';
        return {
          type: 'preset-' + kind + '-' + index,
          kind,
          name: t.name,
          description: 'Reusable sections from your own template.',
          category: 'saved',
          symbol: '✦',
          make: () =>
            t.blocks.length === 1
              ? freshBlocks(t.blocks)[0]
              : {
                  ...newBlock('layout'),
                  title: t.name,
                  settings: { columns: 1 },
                  children: freshBlocks(t.blocks),
                },
        };
      }),
  ];
}
export function libraryKind(type: string): SiteBlock['kind'] {
  if (['application-shop', 'application-coding'].includes(type)) return 'layout';
  if (type.startsWith('application-')) return 'records';
  if (type.startsWith('linked-instance-')) return 'instance';
  if (type in capabilities) return type as SiteBlock['kind'];
  if (type.startsWith('preset-')) {
    const kind = /^preset-(.+)-[0-9]+$/.exec(type)?.[1];
    if (!kind || !(kind in capabilities)) throw Error('Unknown reusable component');
    return kind as SiteBlock['kind'];
  }
  const found = componentLibrary.find((i) => i.type === type);
  if (!found) throw Error('Unknown component in canvas');
  return found.kind;
}
export { dockEdges };

/** Tab interiors are separate active views, so page-wide links target the tabbed section itself. */
export function addressableBlocks(blocks: SiteBlock[]): SiteBlock[] {
  return blocks.flatMap((b) => [b, ...(b.kind === 'tabs' ? [] : addressableBlocks(b.children))]);
}
export function contentsOutline(blocks: SiteBlock[]) {
  return addressableBlocks(blocks)
    .filter((b) => b.title && ['heading', 'markdown', 'toggle', 'tabs'].includes(b.kind))
    .map((b) => ({ id: b.id, title: b.title }));
}
