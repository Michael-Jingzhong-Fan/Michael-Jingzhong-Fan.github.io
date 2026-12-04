import type { Locator } from '@playwright/test';

/** Deliver a supplied paste payload; ordinary OS keyboard copy/paste has separate coverage. */
export async function deliverPasteEvent(target: Locator, raw: string) {
  await target.evaluate((node, text) => {
    node.dispatchEvent(new KeyboardEvent('keydown', { key: 'v', ctrlKey: true, bubbles: true }));
    const data = new DataTransfer();
    data.setData('text/plain', text);
    const paste = new ClipboardEvent('paste', { bubbles: true, cancelable: true });
    // Firefox discards data passed through ClipboardEvent's constructor. Supply its read-only
    // payload explicitly so both engines exercise the same application event contract.
    Object.defineProperty(paste, 'clipboardData', { value: data });
    node.dispatchEvent(paste);
  }, raw);
}
