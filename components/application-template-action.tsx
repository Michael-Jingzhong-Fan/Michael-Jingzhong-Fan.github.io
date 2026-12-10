'use client';
import { useState } from 'react';
import { useUnsavedChanges } from './workspace-context';
import Link from 'next/link';
import { createExampleDocument } from '@/lib/example-documents';
import { documentHref } from '@/lib/document-library';

/** Keep the current document open, including its unsaved writing, while copying a filled kit. */
export function ApplicationTemplateAction({ path }: { path: string }) {
  const [busy, setBusy] = useState(false),
    [message, setMessage] = useState(''),
    [error, setError] = useState(''),
    [href, setHref] = useState('');
  useUnsavedChanges(false, busy);
  async function create() {
    if (busy) return;
    // Open during the user gesture; asynchronous creation must not depend on popup exemptions.
    const tab = window.open('about:blank', '_blank');
    if (tab) {
      tab.opener = null;
      tab.document.title = 'Creating your template';
      tab.document.body.textContent = 'Creating your private template copy…';
    }
    setBusy(true);
    setError('');
    setHref('');
    try {
      const saved = await createExampleDocument('/' + path, setMessage);
      const address = documentHref({ id: saved.id, resume: { pagePath: '/', mode: 'content' } });
      setHref(address);
      setMessage('Your template copy is ready.');
      if (tab && !tab.closed) tab.location.replace(address);
    } catch (e) {
      tab?.close();
      setError(e instanceof Error ? e.message : 'The template could not be created.');
      setMessage('');
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="application-template-action">
      <button type="button" disabled={busy} onClick={() => void create()}>
        Use filled template ↗
      </button>
      {busy && <small role="status">{message}</small>}
      {href && (
        <Link href={href} target="_blank" rel="noreferrer">
          Open your template copy ↗
        </Link>
      )}
      {error && <small role="alert">{error}</small>}
    </div>
  );
}
