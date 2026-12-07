import kernel from './studio-kernel.json';
import bundled from './studio-interface.json';
import { resolveBlocks, siteSchema, type SiteBlock, type SiteDefinition } from './site-builder';
export const studioInterfaceId = kernel.documentId;
export type StudioSurfaceName = keyof typeof kernel.surfaces;
export type StudioPartName = keyof typeof kernel.parts;
export type StudioFrameName = keyof typeof kernel.frames;
export const builtinStudioInterface = () => siteSchema.parse(structuredClone(bundled));
const writing = new Set(['heading', 'markdown', 'callout', 'quote', 'divider']);
/** Compile the same page/template/snippet document used by ordinary websites into live panels. */
export function compileStudioInterface(input: unknown) {
  const site = siteSchema.parse(input);
  if (site.id !== studioInterfaceId) throw Error('This is not the builder interface document');
  if (site.collections.length || site.pagePalace)
    throw Error('Keep application data in its own document');
  const surfaces = {} as Record<StudioSurfaceName, SiteBlock[]>;
  for (const [name, contract] of Object.entries(kernel.surfaces)) {
    const page = site.pages.find((p) => p.path === contract.path);
    if (!page) throw Error(`Keep the ${name} interface page`);
    const blocks = resolveBlocks(site, page);
    if (
      blocks.length !== 1 ||
      blocks[0].kind !== 'interface-frame' ||
      blocks[0].settings.interfaceFrame !== contract.frame ||
      (blocks[0].settings.appearance?.device && blocks[0].settings.appearance.device !== 'all')
    )
      throw Error(`${page.title} needs its ${contract.frame} workspace frame`);
    const counts = new Map<string, number>();
    function visit(items: SiteBlock[], frame: StudioFrameName) {
      for (const b of items) {
        if (b.settings.appearance?.device && b.settings.appearance.device !== 'all')
          throw Error('Workspace panels must remain available on every screen size');
        if (b.kind === 'interface-part') {
          const part = b.settings.interfacePart;
          if (!part || !(kernel.frames[frame] as string[]).includes(part))
            throw Error(`Choose a panel belonging to the ${frame} frame`);
          counts.set(part, (counts.get(part) || 0) + 1);
        } else if (b.kind === 'interface-frame') {
          const child = b.settings.interfaceFrame;
          if (frame !== 'canvas' || child !== 'canvas-panes')
            throw Error('Workspace frames cannot recursively embed themselves');
          counts.set(child, (counts.get(child) || 0) + 1);
          visit(b.children, child);
        } else if (!writing.has(b.kind) || b.children.length)
          throw Error('Use workspace panels or simple writing inside the builder interface');
      }
    }
    visit(blocks[0].children, contract.frame as StudioFrameName);
    const required = [
      ...kernel.frames[contract.frame],
      ...(name === 'canvas' ? kernel.frames['canvas-panes'] : []),
    ];
    for (const part of required)
      if (counts.get(part) !== 1)
        throw Error(`Keep exactly one ${kernel.parts[part as StudioPartName] || part} panel`);
    // Functional commands have a fixed workspace role, unlike authored page content.
    // Keep them above the work even when a custom interface reorders its document.
    const anchors = kernel.anchors[name as keyof typeof kernel.anchors];
    const children = blocks[0].children;
    surfaces[name as StudioSurfaceName] = [
      {
        ...blocks[0],
        children: [
          ...anchors.map((part) => children.find((b) => b.settings.interfacePart === part)!),
          ...children.filter(
            (b) => !(anchors as string[]).includes(b.settings.interfacePart || ''),
          ),
        ],
      },
    ];
  }
  return { site, surfaces };
}
export function interfacePartTitle(site: SiteDefinition, part: StudioPartName) {
  const scan = (blocks: SiteBlock[]): string | undefined => {
    for (const b of blocks) {
      if (b.kind === 'interface-part' && b.settings.interfacePart === part) return b.title;
      const nested = scan(b.children);
      if (nested !== undefined) return nested;
    }
  };
  return (
    site.pages.map((p) => scan(resolveBlocks(site, p))).find((v) => v !== undefined) ||
    kernel.parts[part]
  );
}
