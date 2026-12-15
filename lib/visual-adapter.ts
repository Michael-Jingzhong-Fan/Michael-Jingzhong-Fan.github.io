import type { Data as PuckData, Slot, DefaultComponents } from '@puckeditor/core';
import { blockSchema, type SiteBlock } from './site-builder';
import { pageFrameSchema, type PageFrame } from './site-builder';
import { pageRegions, libraryKind, dockEdges } from './page-design';
export type CanvasData = PuckData<DefaultComponents, { title?: string; [key: string]: unknown }>;
type Data = CanvasData;
/** Puck is an editor adapter; our versioned document stays the persistence contract. */
export function toCanvas(blocks: SiteBlock[], frame?: PageFrame): Data {
  const regions = pageRegions(blocks);
  return {
    root: {
      props: {
        ...frame,
        ...Object.fromEntries(dockEdges.map((edge) => [edge, encodeCanvasBlocks(regions[edge])])),
      },
    },
    content: encodeCanvasBlocks(regions.content),
  };
}
export function fromCanvas(data: Data): SiteBlock[] {
  function decode(node: Slot[number], depth: number): SiteBlock {
    if (depth > 6) throw Error('Layouts may nest at most six levels');
    const props = node.props;
    return blockSchema.parse({
      ...props,
      kind: libraryKind(node.type),
      children: Array.isArray(props.children)
        ? props.children.map((child) => decode(child, depth + 1))
        : [],
    });
  }
  function flow(block: SiteBlock): SiteBlock {
    return {
      ...block,
      settings:
        ['navigation', 'layout'].includes(block.kind) &&
        block.settings.navigationEdge &&
        block.settings.navigationEdge !== 'flow'
          ? { ...block.settings, navigationEdge: 'flow' }
          : block.settings,
      children: block.children.map(flow),
    };
  }
  const blocks = data.content.map((node) => flow(decode(node, 0)));
  for (const edge of dockEdges) {
    const values = data.root.props?.[edge];
    if (!Array.isArray(values)) continue;
    for (const node of values) {
      const b = decode(node, 0);
      if (!['navigation', 'layout'].includes(b.kind))
        throw Error('Only link groups can be placed at a page edge');
      blocks.push({ ...b, settings: { ...b.settings, navigationEdge: edge } });
    }
  }
  return blocks;
}
export function canvasFrame(data: Data) {
  return pageFrameSchema.parse({
    navigationStyle: data.root.props?.navigationStyle,
    ...(data.root.props?.navigation !== undefined
      ? { navigation: data.root.props.navigation }
      : {}),
    composition: data.root.props?.composition,
    ...(data.root.props?.footerStyle ? { footerStyle: data.root.props.footerStyle } : {}),
  });
}

export function encodeCanvasBlocks(blocks: SiteBlock[]): Slot {
  const encode = (b: SiteBlock): Slot[number] => {
    const { id, kind, children, ...props } = b;
    return { type: kind, props: { ...props, id, children: children.map(encode) } };
  };
  return blocks.map(encode);
}

/** Structural edits replace regions, while document/header metadata stays in the same history. */
export function replaceCanvasBlocks(
  previous: CanvasData,
  blocks: SiteBlock[],
  frame = canvasFrame(previous),
): CanvasData {
  const next = toCanvas(blocks, frame);
  next.root.props = { ...previous.root.props, ...next.root.props };
  return next;
}
