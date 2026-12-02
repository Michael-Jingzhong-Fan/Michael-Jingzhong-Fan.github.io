'use client';
import { useEffect, useState } from 'react';
import { z } from 'zod';
import { request } from '@/lib/api';
import Link from 'next/link';
import { PersonalNotifications, OwnerNotifications } from './notifications';
import { IntegrationInbox } from './integration-inbox';
const inbox = z.object({
  events: z.array(
    z.object({
      id: z.uuid(),
      title: z.string(),
      body: z.string(),
      read: z.boolean(),
      createdAt: z.string(),
    }),
  ),
});
const reminders = z.object({
  reminders: z.array(
    z.object({
      id: z.uuid(),
      title: z.string(),
      body: z.string(),
      dueAt: z.string(),
      delivered: z.boolean(),
    }),
  ),
});
export function PersonalInbox() {
  const [data, setData] = useState<z.infer<typeof inbox> | null>(null),
    [saved, setSaved] = useState<z.infer<typeof reminders> | null>(null),
    [title, setTitle] = useState(''),
    [body, setBody] = useState(''),
    [due, setDue] = useState(''),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false),
    [owner, setOwner] = useState(false),
    [toolsOpen, setToolsOpen] = useState(false),
    [epoch, setEpoch] = useState(0);
  useEffect(() => {
    const c = new AbortController();
    async function load() {
      try {
        const [a, b, me] = await Promise.all([
          request('personal/inbox', { signal: c.signal }),
          request('personal/reminders', { signal: c.signal }),
          request('accounts/me', { signal: c.signal }),
        ]);
        if (!c.signal.aborted) {
          setData(inbox.parse(a));
          setSaved(reminders.parse(b));
          setOwner(z.object({ role: z.string() }).parse(me).role === 'owner');
          setError('');
        }
      } catch (e) {
        if (!c.signal.aborted) {
          setError(e instanceof Error ? e.message : 'Inbox could not load');
          setOwner(false);
          setData(null);
          setSaved(null);
        }
      }
    }
    void load();
    const timer = setInterval(() => {
      if (!document.hidden) void load();
    }, 15000);
    return () => {
      c.abort();
      clearInterval(timer);
    };
  }, [epoch]);
  async function run(fn: () => Promise<unknown>) {
    setBusy(true);
    setError('');
    try {
      await fn();
      setEpoch((v) => v + 1);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save');
    } finally {
      setBusy(false);
    }
  }
  return (
    <section>
      <h2>My reminders & notifications</h2>
      <p>
        Reminders and watched-entry updates belong to your account. Due reminders arrive even while
        the page is closed. Enable personal background alerts below for delivery to this browser.
      </p>
      <Link href="/observatory">Browser notification settings ↗</Link>
      <PersonalNotifications />
      {owner && (
        <details onToggle={(e) => setToolsOpen(e.currentTarget.open)}>
          <summary>Connected tool notifications</summary>
          {toolsOpen && (
            <>
              <IntegrationInbox />
              <OwnerNotifications />
            </>
          )}
        </details>
      )}
      {error && <p role="alert">{error}</p>}
      <form
        className="panel form-grid"
        onSubmit={(e) => {
          e.preventDefault();
          void run(async () => {
            await request('personal/reminders', {
              method: 'POST',
              headers: { 'content-type': 'application/json' },
              body: JSON.stringify({ title, body, dueAt: new Date(due).toISOString() }),
            });
            setTitle('');
            setBody('');
            setDue('');
          });
        }}
      >
        <h3>Remind me</h3>
        <label>
          Reminder title
          <input
            required
            maxLength={180}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
        </label>
        <label>
          Notes
          <textarea maxLength={5000} value={body} onChange={(e) => setBody(e.target.value)} />
        </label>
        <label>
          When (your local time)
          <input
            type="datetime-local"
            required
            value={due}
            onChange={(e) => setDue(e.target.value)}
          />
        </label>
        <button disabled={busy}>Save reminder</button>
      </form>
      <h3>Inbox</h3>
      {data?.events.map((e) => (
        <article className="panel" key={e.id}>
          <small>
            {new Date(e.createdAt).toLocaleString()} · {e.read ? 'Read' : 'Unread'}
          </small>
          <h4>{e.title}</h4>
          <p className="record-writing">{e.body}</p>
          {!e.read && (
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                void run(() => request('personal/inbox/' + e.id + '/read', { method: 'POST' }))
              }
            >
              Mark read
            </button>
          )}
        </article>
      ))}
      {data && !data.events.length && <p>No notifications yet.</p>}
      <details>
        <summary>Scheduled and delivered reminders</summary>
        {saved?.reminders.map((r) => (
          <article key={r.id} className="panel">
            <strong>{r.title}</strong>
            <p>
              {new Date(r.dueAt).toLocaleString()} · {r.delivered ? 'Delivered' : 'Scheduled'}
            </p>
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                void run(() => request('personal/reminders/' + r.id, { method: 'DELETE' }))
              }
            >
              Remove reminder
            </button>
          </article>
        ))}
      </details>
    </section>
  );
}
export function EntryWatch({ path }: { path: string }) {
  const [watching, setWatching] = useState<boolean | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  useEffect(() => {
    const c = new AbortController();
    void request(path + '/watch', { signal: c.signal })
      .then((v) => {
        if (!c.signal.aborted) setWatching(z.object({ watching: z.boolean() }).parse(v).watching);
      })
      .catch(() => {});
    return () => c.abort();
  }, [path]);
  if (watching === null) return <Link href="/studio/account">Sign in to watch this entry</Link>;
  return (
    <>
      <label>
        <input
          type="checkbox"
          disabled={busy}
          checked={watching}
          onChange={(e) => {
            const next = e.target.checked;
            setBusy(true);
            void request(path + '/watch', {
              method: 'POST',
              headers: { 'content-type': 'application/json' },
              body: JSON.stringify({ enabled: next }),
            })
              .then(() => setWatching(next))
              .catch((e) => setError(e.message))
              .finally(() => setBusy(false));
          }}
        />
        Notify me about replies and publication changes
      </label>
      {error && <p role="alert">{error}</p>}
    </>
  );
}
