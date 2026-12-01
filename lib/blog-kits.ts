import { blankSite, newBlock, siteSchema } from './site-builder';
import { resourcePresets } from './records';
export const blogKits = [
  { id: 'personal-space', name: 'Personal home · journal, keepsakes and palace' },
  { id: 'journal-blog', name: 'Journal · thoughts and long-form writing' },
  { id: 'keepsake-cabinet', name: 'Keepsake cabinet' },
  { id: 'dream-palace', name: 'Dream palace · memories in 3D' },
  { id: 'reading-journal', name: 'Reading journal' },
  { id: 'travel-journal', name: 'Places and travel journal' },
  { id: 'personal-dashboard', name: 'Personal dashboard · projects, inbox and calendar' },
  { id: 'editor-workspace', name: 'IDE-style text workspace' },
  { id: 'castle-strategy', name: 'Castle strategy game · build and explore' },
  { id: 'city-rpg', name: 'City RPG · train and progress' },
  { id: 'personal-blog', name: 'Personal blog · mixed pages' },
  { id: 'film-ranked', name: 'Film blog · relative ratings' },
  { id: 'recipe-blog', name: 'Recipe blog' },
  { id: 'music-review', name: 'Music reviews · timestamps and lyrics' },
  { id: 'diary-blog', name: 'Private diary' },
  { id: 'art-process', name: 'Art blog · drawing stages' },
  { id: 'ranked-tiers', name: 'Tier board · relative ratings' },
] as const;
export function buildBlogKit(id: string, name: string, kit: string) {
  if (!blogKits.some((k) => k.id === kit)) throw Error('Choose a known blog template');
  const site = blankSite(id, name);
  const selections =
    kit === 'personal-space'
      ? [
          ['journal-blog', 'Journal', '/journal'],
          ['keepsake-cabinet', 'Keepsakes', '/keepsakes'],
        ]
      : kit === 'personal-dashboard'
        ? [
            ['projects', 'Projects', '/'],
            ['inbox', 'Inbox', '/inbox'],
            ['events', 'Calendar', '/calendar'],
          ]
        : kit === 'personal-blog'
          ? [
              ['film-ranked', 'Films', '/films'],
              ['recipe-blog', 'Recipes', '/recipes'],
              ['ranked-tiers', 'Tier lists', '/tiers'],
              ['pins', 'Image boards', '/boards'],
              ['music-review', 'Music', '/music'],
              ['diary-blog', 'Diary', '/diary'],
              ['art-process', 'Art', '/art'],
            ]
          : [
              [
                kit === 'reading-journal' ? 'books' : kit === 'travel-journal' ? 'places' : kit,
                blogKits.find((k) => k.id === kit)!.name,
                '/',
              ],
            ];
  const resources = selections.map(([preset]) => ({
    id: crypto.randomUUID(),
    definition: structuredClone(resourcePresets.find((p) => p.id === preset)!.definition),
  }));
  for (const source of resources)
    if (
      source.definition.scope !== 'own' &&
      !source.definition.project &&
      kit !== 'personal-dashboard'
    ) {
      source.definition.read = 'public';
      source.definition.write = source.definition.game ? 'members' : 'editors';
    }
  const example = site.pages[0];
  site.pages = selections.map(([preset, title, path], i) => ({
    ...structuredClone(example),
    id: 'page-' + i,
    path,
    title,
    templateId: '',
    blocks: [
      { ...newBlock('hero'), title, text: resources[i].definition.description, layout: 'list' },
      {
        ...newBlock(
          resources[i].definition.project
            ? 'editor-workspace'
            : resources[i].definition.game
              ? 'game'
              : 'records',
        ),
        title,
        layout: preset === 'ranked-tiers' ? 'list' : 'grid',
        settings: {
          resourceId: resources[i].id,
          ...(preset === 'ranked-tiers' ? { recordDesign: { automaticTiers: true } } : {}),
          recordView: resourcePresets.find((p) => p.id === preset)!.view,
        },
      },
    ],
  }));
  if (kit === 'personal-space')
    site.pages.push({
      ...structuredClone(example),
      id: 'palace',
      path: '/palace',
      title: 'Dream palace',
      templateId: '',
      blocks: [
        {
          ...newBlock('records'),
          title: 'Dream palace',
          settings: { resourceId: resources[1].id, recordView: 'palace' },
        },
      ],
    });
  if (kit === 'personal-blog' || kit === 'personal-space')
    site.pages.unshift({
      ...structuredClone(example),
      id: 'home',
      title: name,
      path: '/',
      templateId: '',
      blocks: [
        {
          ...newBlock('hero'),
          title: name,
          text: 'A place for the different things worth keeping.',
          layout: 'list',
        },
        {
          ...newBlock('pages'),
          title: 'Find your way in',
          settings: { parentPath: '/', directoryMode: 'previews', embedMode: 'summary' },
        },
      ],
    });
  site.navigation = site.pages.map((p) => ({
    label: p.path === '/' ? 'Home' : p.title,
    path: p.path,
  }));
  return { site: siteSchema.parse(site), resources };
}

export function templateGroup(id: string) {
  return ['editor-workspace', 'personal-dashboard'].includes(id)
    ? 'Workspaces'
    : ['castle-strategy', 'city-rpg'].includes(id)
      ? 'Experiments'
      : [
            'film-ranked',
            'recipe-blog',
            'music-review',
            'art-process',
            'ranked-tiers',
            'reading-journal',
            'travel-journal',
          ].includes(id)
        ? 'Reviews & interests'
        : 'Personal space';
}
