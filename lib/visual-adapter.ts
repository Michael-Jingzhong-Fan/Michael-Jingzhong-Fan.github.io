import type { Data, Slot } from '@puckeditor/core';
import { blockSchema, type SiteBlock } from './site-builder';
/** Puck is an editor adapter; our versioned document stays the persistence contract. */
export function toCanvas(blocks: SiteBlock[]): Data {
  const encode = (b: SiteBlock): Slot[number] => {
    const { id, kind, children, ...props } = b;
    return { type: kind, props: { ...props, id, children: children.map(encode) } };
  };
  return { root: { props: {} }, content: blocks.map(encode) };
}
export function fromCanvas(data: Data): SiteBlock[] {
  function decode(node: Slot[number], depth: number): SiteBlock {
    if (depth > 6) throw Error('Layouts may nest at most six levels');
    const props = node.props;
    return blockSchema.parse({
      ...props,
      kind: node.type,
      children: Array.isArray(props.children)
        ? props.children.map((child) => decode(child, depth + 1))
        : [],
    });
  }
  return data.content.map((node) => decode(node, 0));
}
