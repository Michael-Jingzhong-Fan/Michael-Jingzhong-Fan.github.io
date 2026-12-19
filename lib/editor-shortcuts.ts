type Key = {
  key: string;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
  isComposing?: boolean;
  repeat?: boolean;
};
export function modifierKey(event: Key, key: string, shift = false) {
  return (
    !event.isComposing &&
    !event.altKey &&
    (event.ctrlKey || event.metaKey) &&
    event.shiftKey === shift &&
    event.key.toLowerCase() === key.toLowerCase()
  );
}
export function historyKey(event: Key): 'undo' | 'redo' | null {
  if (modifierKey(event, 'z')) return 'undo';
  if (modifierKey(event, 'z', true) || modifierKey(event, 'y')) return 'redo';
  return null;
}
export function textTarget(target: EventTarget | null) {
  return !!(target as HTMLElement | null)?.closest?.(
    'input,textarea,select,[contenteditable]:not([contenteditable="false"]),[role="textbox"]',
  );
}
/** Inputs with browser-native text history; selects and toggles use form history instead. */
export function nativeUndoTarget(target: EventTarget | null) {
  const field = (target as HTMLElement | null)?.closest?.(
    'input,textarea,[contenteditable]:not([contenteditable="false"]),[role="textbox"]',
  );
  if (!field) return false;
  return (
    field.tagName !== 'INPUT' ||
    ![
      'checkbox',
      'radio',
      'range',
      'color',
      'file',
      'button',
      'submit',
      'reset',
      'hidden',
      'date',
      'datetime-local',
      'time',
      'month',
      'week',
    ].includes((field as HTMLInputElement).type)
  );
}
export function selectedText(target: EventTarget | null) {
  return !!(target as HTMLElement | null)?.ownerDocument?.getSelection()?.toString();
}
const fields = new WeakMap<Element, string>();
let sequence = 0;
let boundary = 0;
/** Separate reviewed insertions and native Undo/Redo from the surrounding typing group. */
export function breakTextGroup() {
  boundary++;
}
export function activeTextGroup() {
  let active = document.activeElement;
  const seen = new Set<Element>();
  while (active?.tagName === 'IFRAME' && !seen.has(active)) {
    seen.add(active);
    try {
      const inside = (active as HTMLIFrameElement).contentDocument?.activeElement;
      if (!inside) break;
      active = inside;
    } catch {
      break;
    }
  }
  if (!active || !nativeUndoTarget(active)) return undefined;
  if (!fields.has(active)) fields.set(active, 'field-' + ++sequence);
  return fields.get(active) + ':' + boundary;
}
export function focusOutsideMenu(anchor: HTMLElement | null, backward = false) {
  if (!anchor) return;
  const scope = anchor.closest('dialog[open]') || anchor.ownerDocument;
  const items = Array.from(
    scope.querySelectorAll<HTMLElement>('button,a[href],input,textarea,select,[tabindex]'),
  ).filter(
    (item) =>
      !item.closest('[role="menu"],[hidden],[inert]') &&
      !item.matches(':disabled') &&
      item.tabIndex >= 0 &&
      item.getClientRects().length > 0,
  );
  const index = items.indexOf(anchor);
  (items[index + (backward ? -1 : 1)] || anchor).focus();
}

/** Native typing/dictation share a controlled-input fallback, including cross-document focus. */
export function insertNativeText(target: HTMLElement, text: string) {
  if (target.isContentEditable) {
    const doc = target.ownerDocument,
      win = doc.defaultView as Window & typeof globalThis;
    win.focus();
    target.focus({ preventScroll: true });
    const selection = doc.getSelection();
    if (!selection?.anchorNode || !target.contains(selection.anchorNode)) {
      const r = doc.createRange();
      r.selectNodeContents(target);
      r.collapse(false);
      selection?.removeAllRanges();
      selection?.addRange(r);
    }
    let inserted = false,
      notified = false;
    const notice = () => {
      notified = true;
    };
    target.addEventListener('input', notice, { once: true });
    try {
      inserted = doc.execCommand('insertText', false, text);
    } catch {}
    target.removeEventListener('input', notice);
    if (!inserted && !notified) {
      const r = selection?.getRangeAt(0);
      if (r) {
        r.deleteContents();
        const node = doc.createTextNode(text);
        r.insertNode(node);
        r.setStartAfter(node);
        r.collapse(true);
        selection?.removeAllRanges();
        selection?.addRange(r);
      }
    }
    if (!notified) target.dispatchEvent(new win.Event('input', { bubbles: true }));
    return true;
  }
  const area = target as HTMLInputElement | HTMLTextAreaElement;
  const from = area.selectionStart ?? area.value.length,
    to = area.selectionEnd ?? from;
  const next = area.value.slice(0, from) + text + area.value.slice(to);
  if (area.disabled || area.readOnly || (area.maxLength >= 0 && next.length > area.maxLength))
    return false;
  const win = area.ownerDocument.defaultView as Window & typeof globalThis;
  win.focus();
  area.focus({ preventScroll: true });
  area.setSelectionRange(from, to);
  try {
    area.ownerDocument.execCommand('insertText', false, text);
  } catch {}
  if (area.value !== next) {
    const prototype =
      area.tagName === 'INPUT' ? win.HTMLInputElement.prototype : win.HTMLTextAreaElement.prototype;
    Object.getOwnPropertyDescriptor(prototype, 'value')!.set!.call(area, next);
  }
  // Firefox can perform the edit without notifying React when focus crossed an iframe.
  // React's value tracker suppresses a duplicate notification if the native edit already fired.
  area.dispatchEvent(new win.Event('input', { bubbles: true }));
  area.setSelectionRange(from + text.length, from + text.length);
  return true;
}
