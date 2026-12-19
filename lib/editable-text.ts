/** Preserve simple Markdown semantics while the browser owns caret and native undo. */
export function editableMarkdown(root: HTMLElement, plain = false): string {
  if (plain) return root.textContent ? root.innerText.replace(/\u00a0/g, ' ') : '';
  const walk = (node: Node): string => {
    if (node.nodeType === 3) return node.textContent?.replace(/\u00a0/g, ' ') || '';
    if (node.nodeType !== 1) return '';
    const el = node as HTMLElement,
      body = [...el.childNodes].map(walk).join('');
    switch (el.tagName) {
      case 'BR':
        return '\n';
      case 'STRONG':
      case 'B':
        return '**' + body + '**';
      case 'EM':
      case 'I':
        return '*' + body + '*';
      case 'DEL':
      case 'S':
        return '~~' + body + '~~';
      case 'CODE':
        return el.parentElement?.tagName === 'PRE' ? body : '`' + body + '`';
      case 'PRE':
        return (
          '\n```' +
          (el.querySelector('code')?.className.match(/language-([\w+-]+)/)?.[1] || '') +
          '\n' +
          body +
          '\n```\n'
        );
      case 'A':
        return '[' + body + '](' + el.getAttribute('href') + ')';
      case 'P':
        return body + '\n\n';
      case 'DIV':
        return (el.previousSibling ? '\n' : '') + body + '\n';
      case 'BLOCKQUOTE':
        return (
          body
            .trimEnd()
            .split('\n')
            .map((line) => '> ' + line)
            .join('\n') + '\n\n'
        );
      case 'HR':
        return '\n---\n\n';
      case 'IMG':
        return '![' + (el.getAttribute('alt') || '') + '](' + (el.getAttribute('src') || '') + ')';
      case 'LI': {
        const ordered = el.parentElement?.tagName === 'OL';
        const index =
          [...(el.parentElement?.children || [])].indexOf(el) +
          Number(el.parentElement?.getAttribute('start') || 1);
        return (ordered ? index + '. ' : '- ') + body.trimEnd() + '\n';
      }
      case 'UL':
      case 'OL':
        return body + '\n';
      case 'H1':
      case 'H2':
      case 'H3':
      case 'H4':
      case 'H5':
      case 'H6':
        return '#'.repeat(Number(el.tagName[1])) + ' ' + body + '\n\n';
      default:
        return body;
    }
  };
  return [...root.childNodes].map(walk).join('').trimEnd();
}
export function editableCaret(root: HTMLElement, offset: number) {
  const doc = root.ownerDocument,
    iterator = doc.createTreeWalker(root, 4);
  let node = iterator.nextNode(),
    last: Node | null = null;
  while (node) {
    const length = node.textContent?.length || 0;
    if (offset <= length) {
      const range = doc.createRange();
      range.setStart(node, offset);
      range.collapse(true);
      doc.getSelection()?.removeAllRanges();
      doc.getSelection()?.addRange(range);
      return;
    }
    offset -= length;
    last = node;
    node = iterator.nextNode();
  }
  const range = doc.createRange();
  range.selectNodeContents(last || root);
  range.collapse(false);
  doc.getSelection()?.removeAllRanges();
  doc.getSelection()?.addRange(range);
}
