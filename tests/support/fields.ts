import { expect as base, type Locator } from '@playwright/test';

/** Read the value users edit, whether a native form control or in-place rendered text. */
export async function fieldValue(locator: Locator) {
  return locator.evaluate((el) =>
    'value' in el ? String(el.value) : el.textContent ? (el as HTMLElement).innerText : '',
  );
}
export async function fieldCaret(locator: Locator) {
  return locator.evaluate((el) => {
    if ('selectionStart' in el) return Number(el.selectionStart);
    const selection = el.ownerDocument.getSelection();
    if (!selection?.rangeCount || !el.contains(selection.focusNode)) return -1;
    const range = el.ownerDocument.createRange();
    range.selectNodeContents(el);
    range.setEnd(selection.focusNode!, selection.focusOffset);
    return range.toString().length;
  });
}
export const expect = base.extend({
  async toHaveFieldValue(
    locator: Locator,
    expected: string | RegExp,
    options?: { timeout?: number },
  ) {
    let actual = '';
    try {
      const check = base.poll(async () => (actual = await fieldValue(locator)), options);
      if (this.isNot) {
        if (typeof expected === 'string') await check.not.toBe(expected);
        else await check.not.toMatch(expected);
      } else if (typeof expected === 'string') await check.toBe(expected);
      else await check.toMatch(expected);
      return {
        pass: !this.isNot,
        message: () =>
          `Expected field value ${this.isNot ? 'not ' : ''}to match ${expected}; received ${actual}`,
      };
    } catch {
      return {
        pass: this.isNot,
        message: () =>
          `Expected field value ${this.isNot ? 'not ' : ''}to match ${expected}; received ${actual}`,
      };
    }
  },
});
