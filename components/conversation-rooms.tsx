'use client';
import { useEffect, useRef, useState } from 'react';
import { z } from 'zod';
import { request } from '@/lib/api';
import type { Resource } from '@/lib/records';
import { useUnsavedChanges } from './workspace-context';
const roomList = z.object({
  rooms: z.array(
    z.object({ id: z.uuid(), title: z.string(), participants: z.number(), unread: z.number() }),
  ),
});
const roster = z.object({
  self: z.string(),
  people: z.array(z.object({ id: z.string(), name: z.string() })),
});
const messagePage = z.object({
  messages: z.array(
    z.object({
      id: z.uuid(),
      sequence: z.number(),
      author: z.string(),
      body: z.string(),
      removed: z.boolean(),
      mine: z.boolean(),
      createdAt: z.string(),
    }),
  ),
  more: z.boolean(),
  participants: z.array(z.object({ id: z.string(), name: z.string(), active: z.boolean() })),
});
type Messages = z.infer<typeof messagePage>;
export function ConversationRooms({
  resource,
  heading,
  allowCreate = true,
}: {
  resource: Resource;
  heading?: string;
  allowCreate?: boolean;
}) {
  const [rooms, setRooms] = useState<z.infer<typeof roomList>['rooms']>([]),
    [people, setPeople] = useState<z.infer<typeof roster> | null>(null),
    [active, setActive] = useState(''),
    [creating, setCreating] = useState(false),
    [participants, setParticipants] = useState<string[]>([]),
    [title, setTitle] = useState(''),
    [error, setError] = useState(''),
    [epoch, setEpoch] = useState(0),
    [busy, setBusy] = useState(false);
  const [composer, setComposer] = useState({ dirty: false, busy: false });
  useUnsavedChanges(creating && (!!title || !!participants.length), busy);
  function leaveRoom() {
    if (composer.busy) return false;
    return !composer.dirty || window.confirm('Discard the unsent message in this conversation?');
  }
  const path = `sites/${resource.siteId}/resources/${resource.id}/conversations`;
  useEffect(() => {
    const abort = new AbortController();
    async function load() {
      try {
        const [r, p] = await Promise.all([
          request(path, { signal: abort.signal }),
          request(path + '/people', { signal: abort.signal }),
        ]);
        if (!abort.signal.aborted) {
          setRooms(roomList.parse(r).rooms);
          setPeople(roster.parse(p));
        }
      } catch (e) {
        if (!abort.signal.aborted)
          setError(e instanceof Error ? e.message : 'Could not load rooms');
      }
    }
    void load();
    const timer = setInterval(() => {
      if (!document.hidden) void load();
    }, 5000);
    return () => {
      abort.abort();
      clearInterval(timer);
    };
  }, [path, epoch]);
  async function create() {
    setBusy(true);
    setError('');
    try {
      const room = z.object({ id: z.uuid() }).parse(
        await request(path, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ title, participants }),
        }),
      );
      setEpoch((e) => e + 1);
      setCreating(false);
      setTitle('');
      setParticipants([]);
      setActive(room.id);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not create room');
    } finally {
      setBusy(false);
    }
  }
  return (
    <section
      className="container panel conversation-workspace"
      aria-label={heading || resource.name}
    >
      <h2>{heading || resource.name}</h2>
      <p>
        Only selected participants can read a room. These messages are stored on this server; they
        are not end-to-end encrypted.
      </p>
      {error && <p role="alert">{error}</p>}
      <div className="conversation-layout">
        <aside aria-label="Conversation rooms">
          {allowCreate && (
            <button
              type="button"
              disabled={composer.busy}
              onClick={() => {
                if (leaveRoom()) {
                  setComposer({ dirty: false, busy: false });
                  setCreating((v) => !v);
                }
              }}
            >
              New conversation
            </button>
          )}
          {rooms.map((r) => (
            <button
              type="button"
              key={r.id}
              aria-pressed={active === r.id}
              disabled={composer.busy}
              onClick={() => {
                if (active !== r.id && !leaveRoom()) return;
                if (active !== r.id) setComposer({ dirty: false, busy: false });
                setActive(r.id);
                setCreating(false);
              }}
            >
              {r.title} · {r.participants} people{r.unread > 0 ? ` · ${r.unread} unread` : ''}
            </button>
          ))}
        </aside>
        <div>
          {creating ? (
            <form
              className="form-grid"
              onSubmit={(e) => {
                e.preventDefault();
                void create();
              }}
            >
              <label>
                Conversation name
                <input
                  value={title}
                  maxLength={100}
                  required
                  onChange={(e) => setTitle(e.target.value)}
                />
              </label>
              <fieldset disabled={busy}>
                <legend>Choose invited participants</legend>
                {people?.people
                  .filter((p) => p.id !== people.self)
                  .map((p) => (
                    <label key={p.id}>
                      <input
                        type="checkbox"
                        checked={participants.includes(p.id)}
                        onChange={(e) =>
                          setParticipants((old) =>
                            e.target.checked ? [...old, p.id] : old.filter((id) => id !== p.id),
                          )
                        }
                      />
                      {p.name}
                    </label>
                  ))}
              </fieldset>
              <small>
                You are included automatically. Membership is fixed for this room; create a new room
                for a different group.
              </small>
              <button disabled={busy || !participants.length}>Create private conversation</button>
            </form>
          ) : active ? (
            <Room
              key={active}
              path={path + '/' + active}
              title={rooms.find((r) => r.id === active)?.title || 'Conversation'}
              onRead={() => setEpoch((e) => e + 1)}
              onCompose={setComposer}
            />
          ) : (
            <p>Choose a conversation or start a new one.</p>
          )}
        </div>
      </div>
    </section>
  );
}
function Room({
  path,
  title,
  onRead,
  onCompose,
}: {
  path: string;
  title: string;
  onRead: () => void;
  onCompose: (state: { dirty: boolean; busy: boolean }) => void;
}) {
  const [page, setPage] = useState<Messages | null>(null),
    [body, setBody] = useState(''),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [before, setBefore] = useState<number | undefined>(),
    [epoch, setEpoch] = useState(0);
  useUnsavedChanges(!!body, busy);
  const nonce = useRef<string | null>(null),
    read = useRef(0),
    refreshRead = useRef(onRead);
  useEffect(() => {
    refreshRead.current = onRead;
  }, [onRead]);
  useEffect(() => {
    const controller = new AbortController();
    let inFlight = false;
    async function load() {
      if (inFlight) return;
      inFlight = true;
      try {
        const result = messagePage.parse(
          await request(path + (before ? '?before=' + before : ''), { signal: controller.signal }),
        );
        if (controller.signal.aborted) return;
        setPage(result);
        const last = result.messages.at(-1)?.sequence || 0;
        if (!document.hidden && !before && last > read.current) {
          await request(path + '/read', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ sequence: last }),
            signal: controller.signal,
          });
          read.current = last;
          refreshRead.current();
        }
      } catch (e) {
        if (!controller.signal.aborted)
          setError(e instanceof Error ? e.message : 'Could not refresh messages');
      } finally {
        inFlight = false;
      }
    }
    void load();
    const timer = setInterval(() => {
      if (!document.hidden) void load();
    }, 5000);
    return () => {
      controller.abort();
      clearInterval(timer);
    };
  }, [path, before, epoch]);
  async function send() {
    let sent = false;
    onCompose({ dirty: !!body, busy: true });
    setBusy(true);
    setError('');
    nonce.current ||= crypto.randomUUID();
    try {
      await request(path, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ id: nonce.current, body }),
      });
      setBody('');
      sent = true;
      nonce.current = null;
      setBefore(undefined);
      setEpoch((e) => e + 1);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Message failed');
    } finally {
      setBusy(false);
      onCompose({ dirty: !sent && !!body, busy: false });
    }
  }
  return (
    <section aria-label={title}>
      <h3>{title}</h3>
      {page && (
        <details>
          <summary>Who can read this conversation?</summary>
          <ul>
            {page.participants.map((p) => (
              <li key={p.id}>
                {p.name}
                {p.active ? '' : ' (access disabled)'}
              </li>
            ))}
          </ul>
          <small>
            Only these participants have application access. The server administrator controls
            stored data.
          </small>
        </details>
      )}
      {error && <p role="alert">{error}</p>}
      <div className="actions">
        <button
          type="button"
          disabled={!page?.more}
          onClick={() => setBefore(page?.messages[0]?.sequence)}
        >
          Older messages
        </button>
        {before && (
          <button type="button" onClick={() => setBefore(undefined)}>
            Latest messages
          </button>
        )}
      </div>
      <ol className="conversation-messages" aria-live="polite">
        {page?.messages.map((m) => (
          <li key={m.id} className="panel">
            <small>
              {m.author} ·{' '}
              <time dateTime={m.createdAt}>{new Date(m.createdAt).toLocaleString()}</time>
            </small>
            <p className="record-writing">{m.removed ? 'Message removed' : m.body}</p>
            {m.mine && !m.removed && (
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  if (!window.confirm('Remove this message?')) return;
                  setBusy(true);
                  void request(path + '/' + m.id, { method: 'DELETE' })
                    .then(() => setEpoch((e) => e + 1))
                    .catch((e) => setError(e.message))
                    .finally(() => setBusy(false));
                }}
              >
                Remove message
              </button>
            )}
          </li>
        ))}
      </ol>
      <form
        className="form-grid"
        onSubmit={(e) => {
          e.preventDefault();
          void send();
        }}
      >
        <label>
          Message
          <textarea
            value={body}
            maxLength={5000}
            rows={3}
            disabled={busy}
            onChange={(e) => {
              setBody(e.target.value);
              onCompose({ dirty: !!e.target.value, busy: false });
              nonce.current = null;
            }}
            required
          />
        </label>
        <button disabled={busy || !body.trim()}>{busy ? 'Sending…' : 'Send message'}</button>
      </form>
    </section>
  );
}
