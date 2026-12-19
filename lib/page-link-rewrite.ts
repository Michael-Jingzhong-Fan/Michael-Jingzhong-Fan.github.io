import { pageGroupInfo, linkedPageId } from './page-groups';
import type { SiteDefinition, SiteBlock } from './site-builder';
import { nextSnippetVersion } from './site-library';
import { rewriteMarkdownLinks } from './markdown-links';

/** Update an owned draft, preserving saved component snapshots and repinning their consumers. */
export function rewritePageReferences(
  site: SiteDefinition,
  link: (value: string) => string,
  removedPageId?: string,
) {
  const original = new Map(site.snippets.map((s) => [s.id, [...s.versions]]));
  const revised = new Map<string, number>(),
    visiting = new Set<string>();
  const markdown = (value: string) => rewriteMarkdownLinks(value, link);
  function block(source: SiteBlock): SiteBlock {
    const b = structuredClone(source);
    const group = pageGroupInfo(b, site);
    if (group && !b.settings.directoryMode) {
      b.settings.directoryMode = group.mode;
      b.settings.parentPath = group.parentPath;
    }
    const foreign = !!b.settings.embedSite && b.settings.embedSite !== site.id;
    if (!foreign) {
      b.href = link(b.href);
      if (b.settings.linkHref) b.settings.linkHref = link(b.settings.linkHref);
    }
    if (
      removedPageId &&
      b.settings.linkPageId === removedPageId &&
      (!b.settings.embedSite || b.settings.embedSite === site.id)
    ) {
      delete b.settings.linkPageId;
      delete b.settings.linkHref;
      b.settings.clickable = false;
    }
    b.text = markdown(b.text);
    if (b.settings.parentPath) b.settings.parentPath = link(b.settings.parentPath) || undefined;
    if (b.settings.navigationLinks)
      b.settings.navigationLinks = b.settings.navigationLinks.flatMap((n) => {
        const path = link(n.path);
        return path ? [{ ...n, path }] : [];
      });
    if (
      removedPageId &&
      b.settings.pageId === removedPageId &&
      (!b.settings.embedSite || b.settings.embedSite === site.id)
    ) {
      delete b.settings.pageId;
      b.href = '';
    }
    if (b.kind === 'instance') {
      const id = b.settings.snippetId!,
        version = b.settings.snippetVersion!,
        inputs = original.get(id)?.find((v) => v.version === version)?.inputs || [];
      b.settings.snippetVersion = revise(id, version);
      for (const [key, value] of Object.entries(b.settings.overrides || {})) {
        const property = inputs.find((i) => i.id === key)?.property;
        if (property === 'href') b.settings.overrides![key] = link(value);
        if (property === 'text') b.settings.overrides![key] = markdown(value);
      }
    }
    b.children = b.children
      .filter(
        (child) =>
          !(
            removedPageId &&
            b.settings.directoryMode &&
            (linkedPageId(child, site) === removedPageId ||
              ((!child.settings.embedSite || child.settings.embedSite === site.id) &&
                (child.settings.linkHref || child.href) &&
                !link(child.settings.linkHref || child.href)))
          ),
      )
      .map(block);
    return b;
  }
  function revise(id: string, version: number): number {
    const key = `${id}@${version}`;
    if (revised.has(key)) return revised.get(key)!;
    if (visiting.has(key)) throw Error('Linked components cannot contain a reference cycle.');
    const snippet = site.snippets.find((s) => s.id === id),
      previous = original.get(id)?.find((v) => v.version === version);
    if (!snippet || !previous) throw Error('A linked component version is missing.');
    visiting.add(key);
    const root = block(previous.root);
    visiting.delete(key);
    let next = version;
    if (JSON.stringify(root) !== JSON.stringify(previous.root)) {
      const saved = nextSnippetVersion(snippet, root, previous.inputs);
      snippet.versions.push(saved);
      next = saved.version;
    }
    revised.set(key, next);
    return next;
  }
  for (const group of [...site.pages, ...site.templates]) group.blocks = group.blocks.map(block);
  // Unused library components must also work when inserted later. Keep the original
  // latest design as the default, even when a page uses an older pinned design.
  for (const [id, versions] of original) {
    const latest = versions.at(-1)!;
    revise(id, latest.version);
  }
  for (const [id, versions] of original) {
    const snippet = site.snippets.find((s) => s.id === id)!,
      desired = snippet.versions.find(
        (v) => v.version === revised.get(`${id}@${versions.at(-1)!.version}`),
      )!;
    if (
      JSON.stringify(snippet.versions.at(-1)!.root) !== JSON.stringify(desired.root) ||
      JSON.stringify(snippet.versions.at(-1)!.inputs) !== JSON.stringify(desired.inputs)
    )
      snippet.versions.push(nextSnippetVersion(snippet, desired.root, desired.inputs));
  }
}
