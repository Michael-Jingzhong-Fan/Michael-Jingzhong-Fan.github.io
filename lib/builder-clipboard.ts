import type { SiteBlock, SitePage } from './site-builder';

type Packet =
  | { format: 'in-between-component'; siteId: string; block: SiteBlock }
  | { format: 'in-between-page'; siteId: string; page: SitePage };

// Diagram-style keyboard copying must also work when a browser emits no native
// clipboard event for a non-text selection. Never copy over a text field's events.
let current: Packet | null = null;
export function rememberBuilderClipboard(packet: Packet) {
  current = structuredClone(packet);
}
export function readBuilderClipboard() {
  return current;
}
