'use client';
import { useEffect, useState, useRef } from 'react';
import Link from 'next/link';
import { request } from '@/lib/api';
import { z } from 'zod';
const schema = z.object({
  visibility: z.enum(['restricted', 'public']),
  role: z.enum(['owner', 'editor', 'viewer']),
  members: z.array(
    z.object({ username: z.string(), name: z.string(), role: z.enum(['viewer', 'editor']) }),
  ),
});
export function DocumentSharing({
  id,
  onClose,
  onVisibility,
}: {
  id: string;
  onClose: () => void;
  onVisibility?: (value: 'public' | 'restricted') => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  const [state, setState] = useState<z.infer<typeof schema>>(),
    [username, setUsername] = useState(''),
    [role, setRole] = useState('viewer'),
    [busy, setBusy] = useState(false),
    [feedback, setFeedback] = useState(''),
    [error, setError] = useState('');
  useEffect(() => {
    const abort = new AbortController();
    request(`admin/sites/${id}/sharing`, { signal: abort.signal })
      .then((v) => setState(schema.parse(v)))
      .catch((e) => {
        if (!abort.signal.aborted) setError(e.message);
      });
    return () => abort.abort();
  }, [id]);
  async function change(
    value: { visibility: 'public' | 'restricted' } | { username: string; role: string },
  ) {
    if (busy) return;
    setFeedback('');
    setBusy(true);
    setError('');
    try {
      const updated = schema.parse(
        await request(`admin/sites/${id}/sharing`, {
          method: 'PUT',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(value),
        }),
      );
      setState(updated);
      onVisibility?.(updated.visibility);
      if ('username' in value && value.username === username.trim()) setUsername('');
      setFeedback('Access updated.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Sharing failed');
    } finally {
      setBusy(false);
    }
  }
  return (
    <dialog
      ref={dialog}
      aria-labelledby="sharing-title"
      className="sharing-dialog"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) onClose();
      }}
    >
      <header>
        <h2 id="sharing-title">Share document</h2>
        <button autoFocus disabled={busy} onClick={onClose} aria-label="Close sharing">
          ×
        </button>
      </header>
      <p>
        Changes save automatically. Access below controls who can open the saved document. Workspace
        owners retain administrator access.
      </p>
      {error && <p role="alert">{error}</p>}
      <p role="status">{busy ? 'Updating access…' : feedback}</p>
      {state && (
        <>
          <label>
            General access
            <select
              disabled={busy || state.role !== 'owner'}
              value={state.visibility}
              onChange={(e) => {
                if (
                  e.target.value === 'public' &&
                  !window.confirm(
                    'Allow anyone with the link to view this document and its latest saved changes?',
                  )
                )
                  return;
                void change({ visibility: e.target.value === 'public' ? 'public' : 'restricted' });
              }}
            >
              <option value="restricted">Restricted — invited people only</option>
              <option value="public">Anyone with the link — Viewer</option>
            </select>
          </label>
          {state.role === 'owner' && (
            <>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void change({ username: username.trim(), role });
                }}
              >
                <label>
                  Account username
                  <input
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    maxLength={40}
                    required
                  />
                </label>
                <label>
                  Permission
                  <select value={role} onChange={(e) => setRole(e.target.value)}>
                    <option value="viewer">Viewer</option>
                    <option value="editor">Editor</option>
                  </select>
                </label>
                <button className="button gold" disabled={busy || !username.trim()}>
                  Add person
                </button>
              </form>
              <p>
                People need an account.{' '}
                <Link href="/studio/account">Manage accounts and invitations</Link>.
              </p>
              <ul>
                {state.members.map((m) => (
                  <li key={m.username}>
                    <span>
                      {m.name} (@{m.username})
                    </span>
                    <select
                      aria-label={`Access for ${m.username}`}
                      value={m.role}
                      disabled={busy}
                      onChange={(e) => void change({ username: m.username, role: e.target.value })}
                    >
                      <option value="viewer">Viewer</option>
                      <option value="editor">Editor</option>
                      <option value="remove">Remove access</option>
                    </select>
                  </li>
                ))}
              </ul>
            </>
          )}
          <label>
            Document link
            <input
              readOnly
              value={typeof location === 'undefined' ? '' : location.origin + `/sites/${id}/`}
              onFocus={(e) => e.target.select()}
            />
          </label>
          <button
            className="button outline"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(location.origin + `/sites/${id}/`);
                setFeedback('Link copied.');
              } catch {
                setFeedback('Select and copy the link above.');
              }
            }}
          >
            Copy link
          </button>
        </>
      )}
    </dialog>
  );
}
