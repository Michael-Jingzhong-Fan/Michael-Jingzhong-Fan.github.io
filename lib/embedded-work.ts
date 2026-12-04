/** Same-origin presentation frames share only edit-state flags, never their content. */
export function embeddedWork(root: ParentNode = document, approve = false) {
  const result = { dirty: false, busy: false };
  for (const frame of root.querySelectorAll<HTMLIFrameElement>('iframe[data-page-presentation]')) {
    const state = { dirty: false, busy: false, approve };
    try {
      frame.contentWindow?.dispatchEvent(
        new CustomEvent('in-between-query-work', { detail: state }),
      );
    } catch {
      /* Nonlocal frames cannot report workspace work. */
    }
    result.dirty ||= state.dirty;
    result.busy ||= state.busy;
  }
  return result;
}
export function pendingEditorWork(root: ParentNode = document) {
  const state = embeddedWork(root);
  window.dispatchEvent(new CustomEvent('in-between-query-panel-work', { detail: state }));
  return state;
}
export function confirmEmbeddedLeave(root: ParentNode = document) {
  const state = pendingEditorWork(root);
  if (state.busy) {
    window.alert('Please wait for the current save or upload to finish.');
    return false;
  }
  if (state.dirty && !window.confirm('Discard unsaved changes in the open editor?')) return false;
  if (state.dirty) embeddedWork(root, true);
  return true;
}
