import type { SiteBlock, Snippet, SnippetVersion } from './site-builder';
import { siteLink } from './site-paths';
type LibrarySite = {
  snippets: Snippet[];
  pages: { blocks: SiteBlock[]; templateId?: string }[];
  templates: { id: string; blocks: SiteBlock[] }[];
};
export function walkBlocks(blocks: SiteBlock[]): SiteBlock[] {
  return blocks.flatMap((b) => [b, ...walkBlocks(b.children)]);
}
export function findSnippet(site: Pick<LibrarySite, 'snippets'>, block: SiteBlock) {
  return site.snippets
    .find((s) => s.id === block.settings.snippetId)
    ?.versions.find((v) => v.version === block.settings.snippetVersion);
}
/** Expand pinned references, with independent DOM identities and remapped internal actions. */
export function expandSnippets(
  site: Pick<LibrarySite, 'snippets'>,
  blocks: SiteBlock[],
): SiteBlock[] {
  let count = 0;
  function expand(b: SiteBlock, chain: string[], depth: number): SiteBlock {
    if (depth > 6 || ++count > 300)
      throw Error('Expanded designs are limited to six levels and 300 components');
    if (b.kind !== 'instance')
      return { ...b, children: b.children.map((c) => expand(c, chain, depth + 1)) };
    const key = `${b.settings.snippetId}@${b.settings.snippetVersion}`;
    if (chain.includes(key)) throw Error('Linked components cannot contain a reference cycle');
    const version = findSnippet(site, b);
    if (!version) throw Error('A linked component or pinned version is missing');
    const root = structuredClone(version.root);
    for (const [id, value] of Object.entries(b.settings.overrides || {})) {
      const input = version.inputs.find((i) => i.id === id);
      if (!input) throw Error('Unknown linked component input');
      const target = walkBlocks([root]).find((c) => c.id === input.targetId);
      if (!target) throw Error('Missing input target');
      target[input.property] = value;
    }
    const ids = new Map(
      walkBlocks([root]).map((c) => [c.id, c.id === root.id ? b.id : `${b.id}::${c.id}`]),
    );
    for (const c of walkBlocks([root])) {
      c.id = ids.get(c.id)!;
      if (c.settings.targetId && ids.has(c.settings.targetId))
        c.settings.targetId = ids.get(c.settings.targetId);
    }
    const resolved = expand(root, [...chain, key], depth + 1);
    return {
      ...resolved,
      settings: {
        ...resolved.settings,
        appearance: { ...resolved.settings.appearance, ...b.settings.appearance },
        ...(b.settings.sizing ? { sizing: b.settings.sizing } : {}),
      },
    };
  }
  return blocks.map((b) => expand(b, [], 0));
}
export function validateSnippets(site: LibrarySite, error: (s: string) => void) {
  try {
    if (new Set(site.snippets.map((s) => s.id)).size !== site.snippets.length)
      throw Error('Duplicate linked component ID');
    for (const s of site.snippets) {
      if (s.versions.some((v, index) => v.version <= (s.versions[index - 1]?.version || 0)))
        throw Error('Component versions must increase');
      for (const v of s.versions) {
        if (
          walkBlocks([v.root]).some(
            (b) =>
              ['navigation', 'layout'].includes(b.kind) &&
              b.settings.navigationEdge &&
              b.settings.navigationEdge !== 'flow',
          )
        )
          throw Error(
            'Linked components contain page content. Share edge navigation through a page template, or put this menu in page flow.',
          );
        if (new Set(v.inputs.map((i) => i.id)).size !== v.inputs.length)
          throw Error('Duplicate component input');
        for (const input of v.inputs) {
          const target = walkBlocks([v.root]).find((b) => b.id === input.targetId);
          if (!target || target.kind === 'instance')
            throw Error('Choose an ordinary component for each editable input');
        }
      }
    }
    const groups = [
      ...site.pages.map((p) => ({
        blocks: [...(site.templates.find((t) => t.id === p.templateId)?.blocks || []), ...p.blocks],
      })),
      ...site.templates,
      ...site.snippets.flatMap((s) => s.versions.map((v) => ({ blocks: [v.root] }))),
    ];
    for (const group of groups) {
      for (const b of walkBlocks(group.blocks)) {
        if (b.kind === 'instance') {
          const v = findSnippet(site, b);
          if (!v) throw Error('Missing linked component version');
          for (const [key, value] of Object.entries(b.settings.overrides || {})) {
            const input = v.inputs.find((i) => i.id === key);
            if (
              !input ||
              Array.from(value).length >
                (input.property === 'title' ? 180 : input.property === 'href' ? 2000 : 100000) ||
              (input.property === 'href' && value !== '' && !siteLink.safeParse(value).success)
            )
              throw Error('Invalid linked component input value');
          }
        }
      }
      const expanded = expandSnippets(site, group.blocks);
      if (new Set(walkBlocks(expanded).map((b) => b.id)).size !== walkBlocks(expanded).length)
        throw Error('Inherited and page components must have distinct identities');
    }
  } catch (e) {
    error(e instanceof Error ? e.message : 'Invalid component library');
  }
}
export function captureSnippet(root: SiteBlock, name: string): Snippet {
  if (
    walkBlocks([root]).some(
      (b) =>
        ['navigation', 'layout'].includes(b.kind) &&
        b.settings.navigationEdge &&
        b.settings.navigationEdge !== 'flow',
    )
  )
    throw Error(
      'For reusable edge navigation, save a page template. Linked components use navigation in page flow.',
    );
  const copy = structuredClone(root);
  return {
    id: 'component-' + crypto.randomUUID(),
    name,
    description: '',
    versions: [
      {
        version: 1,
        root: copy,
        inputs: ['title', 'text']
          .filter((p) => !!copy[p as 'title' | 'text'])
          .map((property) => ({
            id: property,
            label: property === 'title' ? 'Title' : 'Text',
            targetId: copy.id,
            property: property as 'title' | 'text',
          })),
      },
    ],
  };
}
export function linkedInstance(
  snippet: Snippet,
  version = snippet.versions.at(-1)!.version,
): SiteBlock {
  return {
    id: 'part-' + crypto.randomUUID(),
    kind: 'instance',
    version: 1,
    title: '',
    text: '',
    href: '',
    imageUrl: null,
    collectionId: '',
    feature: 'journal',
    layout: 'grid',
    settings: { snippetId: snippet.id, snippetVersion: version },
    children: [],
  };
}
export function detachInstance(site: Pick<LibrarySite, 'snippets'>, block: SiteBlock): SiteBlock {
  const expanded = expandSnippets(site, [block]);
  const ids = new Map(walkBlocks(expanded).map((b) => [b.id, 'part-' + crypto.randomUUID()]));
  for (const b of walkBlocks(expanded)) {
    if (b.settings.targetId && ids.has(b.settings.targetId))
      b.settings.targetId = ids.get(b.settings.targetId);
    b.id = ids.get(b.id)!;
  }
  return expanded[0];
}
export function nextSnippetVersion(
  snippet: Snippet,
  root: SiteBlock,
  inputs: SnippetVersion['inputs'],
) {
  if (snippet.versions.at(-1)!.version >= 20)
    throw Error('This component has 20 versions; create a new component');
  return {
    version: snippet.versions.at(-1)!.version + 1,
    root,
    inputs: inputs.filter((i) => walkBlocks([root]).some((b) => b.id === i.targetId)),
  };
}

/** Page/template instances can be upgraded together; library snapshots stay pinned. */
export function instanceUpdates(site: LibrarySite, snippet: Snippet) {
  const latest = snippet.versions.at(-1)!.version;
  return [
    ...site.pages.map((p, index) => ({ label: `Page ${index + 1}`, blocks: p.blocks })),
    ...site.templates.map((t) => ({ label: `Template ${t.id}`, blocks: t.blocks })),
  ].flatMap((group) =>
    walkBlocks(group.blocks)
      .filter(
        (b) =>
          b.kind === 'instance' &&
          b.settings.snippetId === snippet.id &&
          b.settings.snippetVersion !== latest,
      )
      .map((block) => ({ label: group.label, block })),
  );
}
export function upgradeInstances(site: LibrarySite, snippet: Snippet) {
  const version = snippet.versions.at(-1)!;
  for (const { block } of instanceUpdates(site, snippet)) {
    block.settings.snippetVersion = version.version;
    block.settings.overrides = Object.fromEntries(
      Object.entries(block.settings.overrides || {}).filter(([id]) =>
        version.inputs.some((i) => i.id === id),
      ),
    );
  }
}
export function snippetReferences(site: LibrarySite, id: string) {
  return [
    ...site.pages,
    ...site.templates,
    ...site.snippets.flatMap((s) => s.versions.map((v) => ({ blocks: [v.root] }))),
  ]
    .flatMap((group) => walkBlocks(group.blocks))
    .filter((b) => b.kind === 'instance' && b.settings.snippetId === id).length;
}
