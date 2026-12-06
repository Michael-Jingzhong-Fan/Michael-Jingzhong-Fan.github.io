'use client';
import { useEffect, useState, useRef } from 'react';
import { localStore } from '@/lib/local-store';
import {
  workspaceSchema,
  emptyWorkspace,
  parseWorkspace,
  settleFocus,
  localDate,
  type Workspace,
  type Capture,
} from '@/lib/workspace';
import { download } from '@/lib/api';
import { showLocalNotification } from '@/lib/notifications';
const store = localStore('in-between-workspace-v1', workspaceSchema, emptyWorkspace);
export function Workshop() {
  const { value: s, warning, ready } = store.useStore();
  const [kind, setKind] = useState<Capture['kind']>('task');
  const [tab, setTab] = useState('task');
  const [text, setText] = useState('');
  const [date, setDate] = useState('');
  const [label, setLabel] = useState('A little uninterrupted time');
  const [minutes, setMinutes] = useState(25);
  const [clock, setClock] = useState(0);
  const [tool, setTool] = useState('');
  const [url, setUrl] = useState('');
  const [message, setMessage] = useState('');
  const [pending, setPending] = useState<Workspace | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const deadline = s.focus?.endsAt;
  useEffect(() => {
    const tick = () => {
      const now = new Date();
      setClock(now.getTime());
      if (deadline && Date.parse(deadline) <= now.getTime()) {
        let completed = false;
        store.update((value) => {
          const result = settleFocus(value, now);
          completed = result !== value;
          return result;
        });
        if (completed)
          void showLocalNotification('A little progress.', 'Your focus session is complete.');
      }
    };
    const first = setTimeout(tick, 0);
    const interval = setInterval(tick, deadline ? 1000 : 30000);
    return () => {
      clearTimeout(first);
      clearInterval(interval);
    };
  }, [deadline]);
  function change(fn: (s: Workspace) => Workspace, note: string) {
    try {
      store.update(fn);
      setMessage(note);
      return true;
    } catch {
      setMessage(
        'This change is invalid or your workspace is full. Export a copy, then remove older items.',
      );
      return false;
    }
  }
  const remaining = s.focus
    ? clock
      ? Math.max(0, Math.ceil((Date.parse(s.focus.endsAt) - clock) / 1000))
      : s.focus.minutes * 60
    : 0;
  const today = clock ? localDate(new Date(clock)) : '';
  return (
    <section aria-labelledby="workshop-heading">
      <div className="section-heading">
        <div className="eyebrow">A PLACE TO BEGIN AGAIN · PRIVATE TO THIS BROWSER</div>
        <h2 id="workshop-heading">
          Your little <em>workshop.</em>
        </h2>
      </div>
      <p>
        Catch a thought or leave something for your future self. These personal records stay in this
        browser; they do not sync to an account.
      </p>
      {warning && (
        <p className="error" role="alert">
          {warning}
        </p>
      )}
      <div className="two-columns">
        <section className="panel">
          <h3>Catch it before it goes.</h3>
          <form
            className="form-grid"
            onSubmit={(e) => {
              e.preventDefault();
              const item: Capture = {
                id: crypto.randomUUID(),
                kind,
                text: text.trim(),
                createdAt: new Date().toISOString(),
                completed: false,
                revealOn: kind === 'capsule' ? date : null,
              };
              if (
                change((s) => ({ ...s, captures: [item, ...s.captures] }), 'Kept in this browser.')
              ) {
                setText('');
                setTab(kind);
              }
            }}
          >
            <label>
              Keep as
              <select value={kind} onChange={(e) => setKind(e.target.value as Capture['kind'])}>
                <option value="task">A small task</option>
                <option value="note">A quick note</option>
                <option value="capsule">A time capsule</option>
              </select>
            </label>
            <label>
              Your thought
              <textarea
                required
                rows={3}
                maxLength={2000}
                value={text}
                onChange={(e) => setText(e.target.value)}
              />
            </label>
            {kind === 'capsule' && (
              <>
                <label>
                  Open on
                  <input
                    type="date"
                    required
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                  />
                </label>
                <p className="small">
                  Capsules hide text in this view until the opening day. They are not encrypted;
                  their text is included in exports.
                </p>
              </>
            )}
            <button className="button gold" disabled={!ready}>
              Keep this +
            </button>
          </form>
        </section>
        <section className="panel">
          <h3>One thing at a time.</h3>
          <p className="small">
            {s.sessions
              .filter((f) => localDate(new Date(f.completedAt)) === today)
              .reduce((n, f) => n + f.minutes, 0)}{' '}
            minutes completed today · {s.sessions.length} sessions kept
          </p>
          {s.focus ? (
            <>
              <p>{s.focus.label}</p>
              <div className="timer" role="timer" aria-label="Focus time remaining">
                {String(Math.floor(remaining / 60)).padStart(2, '0')}:
                {String(remaining % 60).padStart(2, '0')}
              </div>
              <button
                className="button outline"
                onClick={() =>
                  change((s) => ({ ...s, focus: null }), 'Session stopped; no focus time recorded.')
                }
              >
                Stop session
              </button>
            </>
          ) : (
            <form
              className="form-grid"
              onSubmit={(e) => {
                e.preventDefault();
                change(
                  (s) =>
                    s.focus
                      ? s
                      : {
                          ...s,
                          focus: {
                            id: crypto.randomUUID(),
                            label: label.trim(),
                            minutes,
                            endsAt: new Date(Date.now() + minutes * 60000).toISOString(),
                          },
                        },
                  'A little space for focus.',
                );
              }}
            >
              <label>
                Make space for
                <input
                  required
                  maxLength={120}
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                />
              </label>
              <label>
                Minutes
                <input
                  required
                  type="number"
                  min={1}
                  max={180}
                  value={minutes}
                  onChange={(e) => setMinutes(Number(e.target.value))}
                />
              </label>
              <button className="button gold" disabled={!ready}>
                Begin focus ↗
              </button>
            </form>
          )}
          <p className="small">
            The timer survives reloads. Completion is checked while this page is open or when you
            return; closing the site does not schedule a background timer.
          </p>
        </section>
      </div>
      <section className="panel">
        <div className="pills">
          {[
            ['task', 'Tasks'],
            ['note', 'Notes'],
            ['capsule', 'Time capsules'],
            ['inbox', `Inbox (${s.inbox.filter((i) => !i.read).length})`],
          ].map(([value, name]) => (
            <button key={value} aria-pressed={tab === value} onClick={() => setTab(value)}>
              {name}
            </button>
          ))}
        </div>
        <ul className="workspace-list">
          {tab === 'inbox'
            ? s.inbox.map((i) => (
                <li key={i.id}>
                  <div>
                    <p>{i.text}</p>
                    <button
                      className="text-button"
                      onClick={() =>
                        change(
                          (s) => ({
                            ...s,
                            inbox: s.inbox.map((x) => (x.id === i.id ? { ...x, read: true } : x)),
                          }),
                          'Marked read.',
                        )
                      }
                    >
                      {i.read ? 'Read' : 'Mark read'}
                    </button>
                  </div>
                  <button
                    className="icon-button"
                    aria-label={`Dismiss ${i.text}`}
                    onClick={() =>
                      change(
                        (s) => ({ ...s, inbox: s.inbox.filter((x) => x.id !== i.id) }),
                        'Dismissed.',
                      )
                    }
                  >
                    ×
                  </button>
                </li>
              ))
            : s.captures
                .filter((i) => i.kind === tab)
                .map((i) => {
                  const sealed = i.kind === 'capsule' && (!today || i.revealOn! > today);
                  return (
                    <li key={i.id}>
                      {i.kind === 'task' && (
                        <input
                          type="checkbox"
                          aria-label={`Complete task: ${i.text}`}
                          checked={i.completed}
                          onChange={() =>
                            change(
                              (s) => ({
                                ...s,
                                captures: s.captures.map((x) =>
                                  x.id === i.id ? { ...x, completed: !x.completed } : x,
                                ),
                              }),
                              'Task updated.',
                            )
                          }
                        />
                      )}
                      <div>
                        <p className={i.completed ? 'done' : ''}>
                          {sealed ? `A thought waiting for ${i.revealOn}` : i.text}
                        </p>
                        <small>
                          {sealed
                            ? 'Still sealed · come back on the opening day'
                            : i.kind === 'capsule'
                              ? `Opened for you · ${i.revealOn}`
                              : new Date(i.createdAt).toLocaleDateString()}
                        </small>
                      </div>
                      <button
                        className="icon-button"
                        aria-label={
                          sealed ? 'Delete sealed capsule' : `Delete ${i.kind}: ${i.text}`
                        }
                        onClick={() =>
                          change(
                            (s) => ({ ...s, captures: s.captures.filter((x) => x.id !== i.id) }),
                            'Item removed.',
                          )
                        }
                      >
                        ×
                      </button>
                    </li>
                  );
                })}
        </ul>
        {(tab === 'inbox' ? s.inbox.length === 0 : !s.captures.some((c) => c.kind === tab)) && (
          <p className="small">Room for something new.</p>
        )}
      </section>
      <section className="panel">
        <h3>The tools you come back to.</h3>
        <p className="small">
          Shortcuts, not connected accounts. Private tool events can be connected separately in
          Documents.
        </p>
        <div className="tool-links">
          {s.tools.map((t) => (
            <div key={t.id}>
              <a href={t.url} target="_blank" rel="noopener noreferrer">
                {t.label} ↗
              </a>
              <button
                className="icon-button"
                aria-label={`Remove ${t.label}`}
                onClick={() =>
                  change(
                    (s) => ({ ...s, tools: s.tools.filter((x) => x.id !== t.id) }),
                    'Shortcut removed.',
                  )
                }
              >
                ×
              </button>
            </div>
          ))}
        </div>
        <form
          className="filters"
          onSubmit={(e) => {
            e.preventDefault();
            if (
              change(
                (s) => ({
                  ...s,
                  tools: [...s.tools, { id: crypto.randomUUID(), label: tool.trim(), url }],
                }),
                'Shortcut added.',
              )
            ) {
              setTool('');
              setUrl('');
            }
          }}
        >
          <label>
            Tool name
            <input required maxLength={80} value={tool} onChange={(e) => setTool(e.target.value)} />
          </label>
          <label>
            Tool address
            <input
              required
              type="url"
              maxLength={2000}
              value={url}
              onChange={(e) => setUrl(e.target.value)}
            />
          </label>
          <button className="button outline" disabled={!ready}>
            Add shortcut +
          </button>
        </form>
      </section>
      <div className="actions">
        <button
          className="text-button"
          disabled={!ready}
          onClick={() => download('in-between-workspace.json', s)}
        >
          Export workspace ↓
        </button>
        <button className="text-button" disabled={!ready} onClick={() => file.current?.click()}>
          Import workspace ↑
        </button>
        <input
          ref={file}
          hidden
          type="file"
          accept="application/json,.json"
          aria-label="Import workspace JSON"
          onChange={async (e) => {
            const selected = e.target.files?.[0];
            e.target.value = '';
            if (!selected) return;
            try {
              if (selected.size > 8_000_000) throw new Error();
              setPending(parseWorkspace(await selected.text()));
              setMessage('Export checked; review before replacing your workspace.');
            } catch {
              setPending(null);
              setMessage('Invalid workspace export or file exceeds 8 MB. Nothing changed.');
            }
          }}
        />
      </div>
      {pending && (
        <div className="panel">
          <p>
            Replace this browser’s workspace with {pending.captures.length} captures? Export your
            current workspace first if you want to keep it.
          </p>
          <div className="actions">
            <button className="button outline" onClick={() => setPending(null)}>
              Cancel import
            </button>
            <button
              className="button gold"
              onClick={() => {
                if (change(() => pending, 'Workspace imported.')) setPending(null);
              }}
            >
              Replace workspace
            </button>
          </div>
        </div>
      )}
      <p role="status" className="notice">
        {message}
      </p>
    </section>
  );
}
