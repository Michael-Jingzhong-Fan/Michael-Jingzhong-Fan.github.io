import { siteSchema, type SiteDefinition, type SiteBlock } from './site-builder';
import { walkBlocks } from './site-library';
import { freshBlocks } from './page-design';
import { rewriteContentPackage, type ContentPackage } from './content-package';
import { address } from './contracts';

/** Namespaces are rewritten by their contracts; authored words are never treated as IDs. */
export function mergeDocument(
  pack: ContentPackage,
  target: SiteDefinition,
  folder: string,
  replacements: Record<string, string> = {},
) {
  const prefix = '/' + address.parse(folder),
    transported = rewriteContentPackage(pack, target.id, replacements) as {
      site: SiteDefinition;
      resources: ContentPackage['resources'];
      links: ContentPackage['links'];
      palaces: ContentPackage['palaces'];
    };
  const source = transported.site;
  if (
    [...target.pages, ...target.collections].some(
      (p) => p.path === prefix || p.path.startsWith(prefix + '/'),
    )
  )
    throw Error('That folder is already in use. Choose another place for these pages.');
  const ids = (values: { id: string }[], kind: string) =>
    new Map(values.map((p) => [p.id, kind + '-' + crypto.randomUUID()]));
  const pageIds = ids(source.pages, 'page'),
    templateIds = ids(source.templates, 'template'),
    collectionIds = ids(source.collections, 'collection'),
    snippetIds = ids(source.snippets, 'shared');
  const pageMaps = new Map<string, Map<string, string>>(),
    templateMaps = new Map<string, Map<string, string>>();
  function relocate(link: string) {
    const localBase = '/sites/' + target.id;
    let local = link;
    if (
      local === localBase ||
      local.startsWith(localBase + '/') ||
      local.startsWith(localBase + '?') ||
      local.startsWith(localBase + '#')
    )
      local = local.slice(localBase.length) || '/';
    if (!local.startsWith('/') || local.startsWith('//') || local.startsWith('/api/')) return link;
    const path = local.split(/[?#]/)[0],
      suffix = local.slice(path.length);
    if (
      source.pages.some((p) => p.path === path) ||
      source.collections.some((c) => path === c.path || path.startsWith(c.path + '/'))
    )
      return prefix + (path === '/' ? '' : path) + suffix;
    return link;
  }
  function words(text: string) {
    return text.replace(/\]\((\/[^\s)]*)\)/g, (_all, url: string) => '](' + relocate(url) + ')');
  }
  function copied(blocks: SiteBlock[]) {
    const result = freshBlocks(blocks),
      before = walkBlocks(blocks),
      after = walkBlocks(result);
    return { blocks: result, map: new Map(before.map((b, i) => [b.id, after[i].id])) };
  }
  function rewriteBlocks(blocks: SiteBlock[]) {
    for (const b of walkBlocks(blocks)) {
      b.collectionId = collectionIds.get(b.collectionId) || b.collectionId;
      if (!b.settings.embedSite || b.settings.embedSite === target.id) b.href = relocate(b.href);
      b.text = words(b.text);
      if (b.settings.linkHref) b.settings.linkHref = relocate(b.settings.linkHref);
      if (b.settings.linkPageId)
        b.settings.linkPageId = pageIds.get(b.settings.linkPageId) || b.settings.linkPageId;
      if (b.settings.parentPath)
        b.settings.parentPath =
          b.settings.parentPath === '/' ? prefix : relocate(b.settings.parentPath);
      if (b.settings.snippetId)
        b.settings.snippetId = snippetIds.get(b.settings.snippetId) || b.settings.snippetId;
      if (b.settings.pageId)
        b.settings.pageId = pageIds.get(b.settings.pageId) || b.settings.pageId;
      if (b.settings.navigationLinks)
        b.settings.navigationLinks = b.settings.navigationLinks.map((n) => ({
          ...n,
          path: relocate(n.path),
        }));
    }
  }
  const templates = source.templates.map((t) => {
    const c = copied(t.blocks);
    templateMaps.set(t.id, c.map);
    rewriteBlocks(c.blocks);
    return {
      ...t,
      id: templateIds.get(t.id)!,
      navigation: t.navigation.map((n) => ({ ...n, path: relocate(n.path) })),
      blocks: c.blocks,
    };
  });
  const pages = source.pages.map((p) => {
    const c = copied(p.blocks);
    pageMaps.set(p.id, c.map);
    rewriteBlocks(c.blocks);
    const inheritedIds = templateMaps.get(p.templateId);
    for (const block of walkBlocks(c.blocks))
      if (block.settings.targetId && inheritedIds?.has(block.settings.targetId))
        block.settings.targetId = inheritedIds.get(block.settings.targetId);
    const copy = {
      ...structuredClone(p),
      id: pageIds.get(p.id)!,
      path: relocate(p.path),
      templateId: templateIds.get(p.templateId) || '',
      blocks: c.blocks,
      frame: {
        ...p.frame,
        ...(p.frame.navigation
          ? { navigation: p.frame.navigation.map((n) => ({ ...n, path: relocate(n.path) })) }
          : {}),
      },
    };
    if (copy.spatial)
      copy.spatial.ports = Object.fromEntries(
        Object.entries(copy.spatial.ports).flatMap(([id, port]) =>
          pageIds.has(id) ? [[pageIds.get(id)!, port]] : [],
        ),
      );
    if (copy.presentation?.blockId)
      copy.presentation.blockId =
        c.map.get(copy.presentation.blockId) ||
        templateMaps.get(p.templateId)?.get(copy.presentation.blockId) ||
        copy.presentation.blockId;
    return copy;
  });
  const mapped = (map: Map<string, string>, id: string) => {
    if (!map.has(id)) map.set(id, 'part-' + crypto.randomUUID());
    return map.get(id)!;
  };
  for (let i = 0; i < pages.length; i++) {
    const link = source.pages[i].formatLink;
    if (!link) continue;
    const parent = pageMaps.get(link.parentId);
    if (!parent) throw Error('A copied format is missing its base page');
    const own = pageMaps.get(source.pages[i].id)!;
    pages[i].formatLink = {
      parentId: pageIds.get(link.parentId)!,
      map: Object.fromEntries(
        Object.entries(link.map).map(([a, b]) => [mapped(parent, a), mapped(own, b)]),
      ),
      fragments: link.fragments.map((id) => (id === '@frame' ? id : mapped(parent, id))),
    };
  }
  const snippets = source.snippets.map((s) => ({
    ...s,
    id: snippetIds.get(s.id)!,
    versions: s.versions.map((v) => {
      const c = copied([v.root]);
      rewriteBlocks(c.blocks);
      return {
        ...v,
        root: c.blocks[0],
        inputs: v.inputs.map((i) => ({ ...i, targetId: c.map.get(i.targetId) || i.targetId })),
      };
    }),
  }));
  const collections = source.collections.map((c) => ({
    ...c,
    id: collectionIds.get(c.id)!,
    path: relocate(c.path),
    templateId: templateIds.get(c.templateId) || '',
    items: c.items.map((i) => ({ ...i, body: words(i.body) })),
  }));
  for (const r of transported.resources)
    for (const record of r.records) {
      record.body = words(record.body);
      for (const field of r.definition.fields)
        if (field.type === 'url' && typeof record.values[field.id] === 'string')
          record.values[field.id] = relocate(record.values[field.id] as string);
    }
  let pagePalace = target.pagePalace && structuredClone(target.pagePalace);
  if (source.pagePalace) {
    const incoming = structuredClone(source.pagePalace);
    const roomIds = new Map(
      incoming.layout.rooms.map((r) => [r.id, 'room-' + crypto.randomUUID()]),
    );
    const objectIds = new Map(Object.keys(incoming.pages).map((id) => [id, crypto.randomUUID()]));
    incoming.layout.rooms = incoming.layout.rooms.map((r) => ({ ...r, id: roomIds.get(r.id)! }));
    incoming.layout.doors = incoming.layout.doors.map((d) => ({
      from: roomIds.get(d.from)!,
      to: roomIds.get(d.to)!,
    }));
    incoming.layout.placements = Object.fromEntries(
      Object.entries(incoming.layout.placements).map(([id, p]) => [
        objectIds.get(id)!,
        { ...p, room: roomIds.get(p.room)! },
      ]),
    );
    incoming.pages = Object.fromEntries(
      Object.entries(incoming.pages).map(([id, page]) => [objectIds.get(id)!, pageIds.get(page)!]),
    );
    if (pagePalace) {
      if (
        pagePalace.layout.rooms.length + incoming.layout.rooms.length > 12 ||
        pagePalace.layout.doors.length + incoming.layout.doors.length > 24
      )
        throw Error(
          'These palaces exceed the shared room/door limit. Reduce their rooms before merging.',
        );
      pagePalace.layout.rooms.push(...incoming.layout.rooms);
      pagePalace.layout.doors.push(...incoming.layout.doors);
      Object.assign(pagePalace.layout.placements, incoming.layout.placements);
      Object.assign(pagePalace.pages, incoming.pages);
    } else pagePalace = incoming;
  }
  const site = siteSchema.parse({
    ...target,
    ...(pagePalace ? { pagePalace } : {}),
    pages: [...target.pages, ...pages],
    templates: [...target.templates, ...templates],
    collections: [...target.collections, ...collections],
    snippets: [...target.snippets, ...snippets],
    navigation:
      target.navigation.length < 16
        ? [
            ...target.navigation,
            { label: source.name.replace(/ \(transferred\)$/, ''), path: prefix },
          ]
        : target.navigation,
  });
  return { ...transported, site };
}
