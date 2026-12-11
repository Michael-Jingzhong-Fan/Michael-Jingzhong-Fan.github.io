import { z } from 'zod';
import { snippetSchema, siteSchema, templateSchema, type SiteDefinition } from './site-builder';
import { text } from './contracts';
import { walkBlocks } from './site-library';
export const libraryPackSchema = z
  .strictObject({
    format: z.literal('in-between-library'),
    schemaVersion: z.literal(1),
    name: text(1, 100),
    author: text(0, 100),
    license: text(0, 100),
    snippets: z.array(snippetSchema).max(30),
    template: templateSchema.optional(),
  })
  .refine(
    (p) => !!p.snippets.length || !!p.template,
    'Choose at least one component or page template',
  );
export type LibraryPack = z.infer<typeof libraryPackSchema>;
export function exportLibrary(site: SiteDefinition, id: string, version?: number): LibraryPack {
  const source = site.snippets.find((s) => s.id === id);
  if (!source) throw Error('Reusable component is missing');
  const pending: [string, number][] = [[id, version ?? source.versions.at(-1)!.version]];
  const selected = new Map<string, Set<number>>();
  while (pending.length) {
    const [key, revision] = pending.pop()!;
    if (selected.get(key)?.has(revision)) continue;
    const snippet = site.snippets.find((s) => s.id === key),
      snapshot = snippet?.versions.find((v) => v.version === revision);
    if (!snippet || !snapshot) throw Error('A component dependency is missing');
    if (!selected.has(key)) selected.set(key, new Set());
    selected.get(key)!.add(revision);
    for (const b of walkBlocks([snapshot.root]))
      if (b.kind === 'instance' && b.settings.snippetId && b.settings.snippetVersion)
        pending.push([b.settings.snippetId, b.settings.snippetVersion]);
  }
  return {
    format: 'in-between-library',
    schemaVersion: 1,
    name: source.name,
    author: '',
    license: '',
    snippets: site.snippets
      .filter((s) => selected.has(s.id))
      .map((s) => ({
        ...structuredClone(s),
        versions: structuredClone(s.versions.filter((v) => selected.get(s.id)!.has(v.version))),
      })),
  };
}
export function reviewLibrary(site: SiteDefinition, pack: LibraryPack) {
  const nodes = packBlocks(pack);
  const media = [
    ...new Set(
      nodes.flatMap((b) =>
        [b.imageUrl, b.settings.videoUrl, b.settings.audioUrl].filter((v): v is string => !!v),
      ),
    ),
  ];
  const missingCollections = [
    ...new Set(
      nodes
        .filter(
          (b) => b.kind === 'collection' && !site.collections.some((c) => c.id === b.collectionId),
        )
        .map((b) => b.collectionId),
    ),
  ];
  const missingComponents = [
    ...new Set(
      nodes
        .filter(
          (b) => b.kind === 'instance' && !pack.snippets.some((s) => s.id === b.settings.snippetId),
        )
        .map((b) => b.settings.snippetId || 'missing'),
    ),
  ];
  return {
    media,
    missingCollections,
    missingComponents,
    recordViews: nodes.filter((b) => b.kind === 'records').length,
  };
}
export function installLibrary(site: SiteDefinition, pack: LibraryPack) {
  const review = reviewLibrary(site, pack);
  if (review.missingCollections.length || review.missingComponents.length)
    throw Error('Resolve missing content sections or component dependencies before installing');
  const copy = structuredClone(pack.snippets);
  const ids = new Map(copy.map((s) => [s.id, 'component-' + crypto.randomUUID()]));
  for (const s of copy) {
    s.id = ids.get(s.id)!;
    for (const b of s.versions.flatMap((v) => walkBlocks([v.root])))
      if (b.kind === 'instance') b.settings.snippetId = ids.get(b.settings.snippetId!)!;
  }
  const templates = structuredClone(site.templates);
  if (pack.template) {
    const template = structuredClone(pack.template);
    template.id = 'template-' + crypto.randomUUID();
    for (const b of walkBlocks(template.blocks))
      if (b.kind === 'instance') b.settings.snippetId = ids.get(b.settings.snippetId!)!;
    templates.push(template);
  }
  // Live data never travels with reusable designs. Reconnect explicitly after installation.
  for (const b of packBlocks({
    ...pack,
    snippets: copy,
    template: pack.template ? templates.at(-1) : undefined,
  })) {
    delete b.settings.mailingListId;
    if (b.settings.linkPageId) {
      delete b.settings.linkPageId;
      delete b.settings.linkHref;
      b.settings.clickable = false;
    }
    if (b.settings.pageId) {
      delete b.settings.pageId;
      if (b.href !== '/') b.href = '';
    }
    delete b.settings.resourceId;
    delete b.settings.recordId;
  }
  return siteSchema.parse({
    ...site,
    schemaVersion: 2,
    snippets: [...site.snippets, ...copy],
    templates,
  });
}

export function packBlocks(pack: LibraryPack) {
  return [
    ...pack.snippets.flatMap((s) => s.versions.flatMap((v) => walkBlocks([v.root]))),
    ...walkBlocks(pack.template?.blocks || []),
  ];
}
export function exportPageTemplate(
  site: SiteDefinition,
  template: SiteDefinition['templates'][number],
): LibraryPack {
  const snippets = new Map<string, SiteDefinition['snippets'][number]>();
  for (const b of walkBlocks(template.blocks))
    if (b.kind === 'instance' && b.settings.snippetId)
      for (const s of exportLibrary(site, b.settings.snippetId, b.settings.snippetVersion)
        .snippets) {
        const current = snippets.get(s.id);
        if (!current) snippets.set(s.id, s);
        else
          for (const v of s.versions)
            if (!current.versions.some((old) => old.version === v.version))
              current.versions.push(v);
      }
  return {
    format: 'in-between-library',
    schemaVersion: 1,
    name: template.name,
    author: '',
    license: '',
    snippets: [...snippets.values()].map((s) => ({
      ...s,
      versions: s.versions.sort((a, b) => a.version - b.version),
    })),
    template: structuredClone(template),
  };
}
