import { fromMarkdown } from 'mdast-util-from-markdown';
import type { Nodes, Link, LinkReference, Definition } from 'mdast';

function parsedLinks(text: string) {
  const nodes: Nodes[] = [];
  function visit(node: Nodes) {
    nodes.push(node);
    if ('children' in node) node.children.forEach(visit);
  }
  visit(fromMarkdown(text));
  const definitions = new Map<string, Definition>();
  for (const node of nodes)
    if (node.type === 'definition' && !definitions.has(node.identifier))
      definitions.set(node.identifier, node);
  const links: { node: Link | LinkReference; url: string }[] = [];
  for (const node of nodes) {
    if (node.type === 'link') links.push({ node, url: node.url });
    else if (node.type === 'linkReference' && definitions.has(node.identifier))
      links.push({ node, url: definitions.get(node.identifier)!.url });
  }
  const imageReferences = new Set(
    nodes.filter((node) => node.type === 'imageReference').map((node) => node.identifier),
  );
  return { links, definitions, imageReferences };
}

/** Code, images and unused reference definitions are not navigation links. */
export function markdownLinks(text: string) {
  return text.includes('[') ? parsedLinks(text).links.map((link) => link.url) : [];
}

function labelRange(node: Link | LinkReference) {
  return [
    node.children[0]?.position?.start.offset ?? node.position!.start.offset! + 1,
    node.children.at(-1)?.position?.end.offset ?? node.position!.start.offset! + 1,
  ];
}
function urlRange(text: string, node: Link | Definition): [number, number, boolean] | null {
  const end = node.position?.end.offset;
  if (end === undefined) return null;
  let at =
    node.type === 'definition'
      ? text.indexOf(']:', node.position!.start.offset!) + 2
      : text.indexOf('](', labelRange(node)[1]) + 2;
  if (at < 2 || at >= end) return null;
  while (/\s/.test(text[at] || '') && at < end) at++;
  const angled = text[at] === '<';
  if (angled) at++;
  const start = at;
  let depth = 0;
  for (; at < end; at++) {
    const char = text[at];
    if (char === '\\') {
      at++;
      continue;
    }
    if (angled) {
      if (char === '>') break;
    } else {
      if (/\s/.test(char) || (char === ')' && !depth)) break;
      if (char === '(') depth++;
      if (char === ')') depth--;
    }
  }
  return [start, at, angled];
}

/** Change URL tokens only: preserve labels, emphasis, titles, code, images and original formatting. */
export function rewriteMarkdownLinks(text: string, change: (url: string) => string) {
  if (!text.includes('[')) return text;
  const { links, definitions, imageReferences } = parsedLinks(text);
  const patches: { from: number; to: number; text: string }[] = [];
  function resource(node: Link | Definition, target: string) {
    const range = urlRange(text, node);
    if (!range) return;
    const [from, to, angled] = range;
    const url = target.replace(/[\s<>]/g, (v) => encodeURIComponent(v));
    patches.push({ from, to, text: angled ? url : url.replace(/[\\()]/g, '\\$&') });
  }
  for (const { node, url } of links) {
    const target = change(url);
    if (target === url) continue;
    if (!target) {
      const [from, to] = labelRange(node);
      patches.push({
        from: node.position!.start.offset!,
        to: node.position!.end.offset!,
        text: text.slice(from, to),
      });
    } else if (node.type === 'link') resource(node, target);
    else if (imageReferences.has(node.identifier)) {
      // A reference definition can be shared with an image. Change this link without moving the image.
      const [from, to] = labelRange(node);
      const title = definitions.get(node.identifier)?.title;
      const destination = target.replace(/[\s<>]/g, (v) => encodeURIComponent(v));
      patches.push({
        from: node.position!.start.offset!,
        to: node.position!.end.offset!,
        text: `[${text.slice(from, to)}](<${destination}>${title ? ' ' + JSON.stringify(title) : ''})`,
      });
    }
  }
  const referenced = new Set(
    links
      .filter(({ node }) => node.type === 'linkReference')
      .map(({ node }) => (node as LinkReference).identifier),
  );
  for (const node of definitions.values()) {
    if (!referenced.has(node.identifier) || imageReferences.has(node.identifier)) continue;
    const target = change(node.url);
    if (target === node.url) continue;
    if (target) resource(node, target);
    else
      patches.push({
        from: node.position!.start.offset!,
        to: node.position!.end.offset!,
        text: '',
      });
  }
  return patches
    .sort((a, b) => b.from - a.from)
    .reduce(
      (result, patch) => result.slice(0, patch.from) + patch.text + result.slice(patch.to),
      text,
    );
}
