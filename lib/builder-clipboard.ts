import type { SiteBlock, SitePage } from './site-builder';

export type BuilderPacket =
  | { format: 'in-between-component'; siteId: string; block: SiteBlock; cut?: boolean }
  | { format: 'in-between-page'; siteId: string; page: SitePage };

// Diagram-style keyboard copying must also work when a browser emits no native
// clipboard event for a non-text selection. Never copy over a text field's events.
let current: BuilderPacket | null = null;
export function rememberBuilderClipboard(packet: BuilderPacket) {
  current = structuredClone(packet);
}
export function readBuilderClipboard() {
  return current && structuredClone(current);
}
export function clearBuilderClipboard() {
  current = null;
}
export async function writeBuilderClipboard(payload: string) {
  try {
    if (!navigator.clipboard?.writeText) return false;
    await navigator.clipboard.writeText(payload);
    return true;
  } catch {
    return false;
  }
}
