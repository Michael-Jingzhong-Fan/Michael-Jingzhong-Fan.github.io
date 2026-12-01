'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { request } from '@/lib/api';
import { gameSnapshot, type GameSnapshot, type GameAction, gameParts } from '@/lib/game';
import type { ModuleSettings } from '@/lib/site-modules';

export function GamePanel({
  siteId,
  resourceId,
  part = 'all',
  title,
}: {
  siteId: string;
  resourceId?: string;
  part?: (typeof gameParts)[number];
  title?: string;
}) {
  const path = `sites/${siteId}/resources/${resourceId}/game`;
  const [data, setData] = useState<GameSnapshot | null>(null),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false),
    [now, setNow] = useState(0),
    [category, setCategory] = useState('all'),
    [selected, setSelected] = useState('');
  useEffect(() => {
    if (!resourceId) return;
    const c = new AbortController();
    void request(path, { signal: c.signal })
      .then((v) => {
        const d = gameSnapshot.parse(v);
        setData(d);
        setNow(d.serverTime);
      })
      .catch((e) => {
        if (!c.signal.aborted) setError(e.message);
      });
    const update = (e: Event) => {
      const detail = (e as CustomEvent<{ path: string; data: GameSnapshot }>).detail;
      if (detail.path === path) {
        setData(detail.data);
        setNow(detail.data.serverTime);
      }
    };
    window.addEventListener('game-updated', update);
    return () => {
      c.abort();
      window.removeEventListener('game-updated', update);
    };
  }, [path, resourceId]);
  useEffect(() => {
    if (!data?.player?.pending) return;
    const started = Date.now(),
      time = data.serverTime;
    const tick = setInterval(() => setNow(time + Date.now() - started), 1000);
    return () => clearInterval(tick);
  }, [data]);
  async function play(operation: string, actionId?: string) {
    if (!data) return;
    setBusy(true);
    setError('');
    try {
      const next = gameSnapshot.parse(
        await request('admin/' + path, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            revision: data.player?.revision || 0,
            sourceRevision: data.sourceRevision,
            operation,
            actionId,
          }),
        }),
      );
      setData(next);
      setNow(next.serverTime);
      window.dispatchEvent(new CustomEvent('game-updated', { detail: { path, data: next } }));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not complete action');
    } finally {
      setBusy(false);
    }
  }
  async function reload() {
    try {
      const d = gameSnapshot.parse(await request(path));
      setData(d);
      setNow(d.serverTime);
      setError('');
    } catch (e) {
      setError((e as Error).message);
    }
  }
  if (!resourceId)
    return (
      <section className="container panel">
        <h2>{title || 'Game'}</h2>
        <p>Connect a game world in Configure.</p>
      </section>
    );
  if (!data)
    return (
      <section className="container panel">
        <h2>{title || 'Game'}</h2>
        <p>{error || 'Loading world…'}</p>
        <Link href="/studio/account">Sign in to play</Link>
      </section>
    );
  const d = data.definition,
    p = data.player;
  const name = (key: string) => d.resources.find((r) => r.id === key)?.name || key;
  const amounts = (v: Record<string, number>) =>
    Object.entries(v)
      .map(([k, n]) => `${n} ${name(k)}`)
      .join(' · ');
  const visible = (key: string) => part === 'all' || part === key;
  const actionCard = (a: GameAction) => {
    const count = p?.completed[a.id] || 0;
    const max = a.maxCompletions !== undefined && count >= a.maxCompletions;
    const affordable =
      p &&
      [a.costs, a.requires].every((m) =>
        Object.entries(m).every(([k, v]) => (p.balances[k] || 0) >= v),
      );
    return (
      <article className="game-action panel" key={a.id}>
        {a.imageUrl && <img src={a.imageUrl} alt="" loading="lazy" />}
        <h4>{a.name}</h4>
        <p>{a.description}</p>
        <small>
          {a.seconds ? `${a.seconds} seconds` : 'Instant'}
          {a.maxCompletions ? ` · Level ${count}/${a.maxCompletions}` : ''}
        </small>
        {Object.keys(a.costs).length > 0 && <p>Cost: {amounts(a.costs)}</p>}
        {Object.keys(a.requires).length > 0 && <p>Requires: {amounts(a.requires)}</p>}
        {Object.keys(a.rewards).length > 0 && <p>Rewards: {amounts(a.rewards)}</p>}
        {a.production && Object.keys(a.production).length > 0 && (
          <p>Production: +{amounts(a.production)} / hour per completion</p>
        )}
        <button
          disabled={busy || !data.canPlay || !p || !!p.pending || !affordable || max}
          onClick={() => void play('start', a.id)}
        >
          {max ? 'Fully upgraded' : a.name}
        </button>
      </article>
    );
  };
  return (
    <section className="container game-panel panel" aria-label={title || d.name} aria-busy={busy}>
      <header>
        <div className="eyebrow">Interactive world</div>
        <h2>{title || d.name}</h2>
        <p>{d.description}</p>
      </header>
      {error && (
        <p role="alert">
          {error} <button onClick={() => void reload()}>Reload game</button>
        </p>
      )}
      {!p && (
        <div className="actions">
          <p>Your account display name and saved score appear in this world’s leaderboard.</p>
          {data.canPlay ? (
            <button disabled={busy} onClick={() => void play('join')}>
              Start your adventure
            </button>
          ) : (
            <p>
              <Link href="/studio/account">Sign in with a participating account</Link> to start.
              Viewers can watch.
            </p>
          )}
        </div>
      )}
      {p && visible('status') && (
        <section aria-label="Player status">
          <h3>Your progress</h3>
          <dl className="game-stats">
            {d.resources
              .filter((r) => r.kind !== 'item')
              .map((r) => (
                <div key={r.id}>
                  <dt>{r.name}</dt>
                  <dd>
                    {p.balances[r.id] || 0} / {r.cap}
                  </dd>
                  <small>
                    {r.perHour +
                      d.actions.reduce(
                        (sum, a) => sum + (a.production?.[r.id] || 0) * (p.completed[a.id] || 0),
                        0,
                      )}{' '}
                    / hour
                  </small>
                </div>
              ))}
          </dl>
        </section>
      )}
      {p && (
        <div className="game-queue" role="status">
          {p.pending ? (
            <>
              <p>
                {d.actions.find((a) => a.id === p.pending!.actionId)?.name} ·{' '}
                {Math.max(0, Math.ceil((p.pending.endsAt - now) / 1000))} seconds remaining
              </p>
              {now >= p.pending.endsAt ? (
                <button disabled={busy || !data.canPlay} onClick={() => void play('sync')}>
                  Collect completion
                </button>
              ) : (
                <button
                  disabled={busy || !data.canPlay}
                  onClick={() => {
                    if (window.confirm('Cancel this action? Spent resources are not refunded.'))
                      void play('cancel');
                  }}
                >
                  Cancel action
                </button>
              )}
            </>
          ) : (
            <p>Ready for your next action.</p>
          )}
          <button disabled={busy || !data.canPlay} onClick={() => void play('sync')}>
            Refresh progress
          </button>
          <small>
            One timed action at a time. Production continues while away, up to storage capacity.
            Rewards above capacity are lost.
          </small>
        </div>
      )}
      {visible('map') && (
        <section aria-label="World map">
          <h3>Explore the map</h3>
          <div className="game-map">
            {d.actions
              .filter((a) => a.position)
              .map((a) => (
                <button
                  key={a.id}
                  style={{
                    gridColumn: `${a.position!.x + 1} / span ${Math.min(2, 10 - a.position!.x)}`,
                    gridRow: `${a.position!.y + 1} / span ${Math.min(2, 10 - a.position!.y)}`,
                  }}
                  onClick={() => setSelected(a.id)}
                  aria-pressed={selected === a.id}
                  title={a.name}
                  aria-label={'Inspect ' + a.name}
                >
                  {a.imageUrl ? (
                    <img src={a.imageUrl} alt="" loading="lazy" />
                  ) : (
                    <span aria-hidden="true">
                      {a.category === 'build' ? '♜' : a.category === 'train' ? '⚒' : '◇'}
                    </span>
                  )}
                  <small>{a.name}</small>
                </button>
              ))}
          </div>
          {selected && actionCard(d.actions.find((a) => a.id === selected)!)}
        </section>
      )}
      {visible('actions') && (
        <section aria-label="Available actions">
          <h3>Choose an action</h3>
          <label>
            Activity category
            <select value={category} onChange={(e) => setCategory(e.target.value)}>
              <option value="all">All activities</option>
              {[...new Set(d.actions.map((a) => a.category))].map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </label>
          <div className="game-actions">
            {d.actions.filter((a) => category === 'all' || a.category === category).map(actionCard)}
          </div>
        </section>
      )}
      {p && visible('inventory') && (
        <section aria-label="Inventory">
          <h3>Inventory</h3>
          <ul>
            {d.resources
              .filter((r) => r.kind === 'item')
              .map((r) => (
                <li key={r.id}>
                  {r.name}: {p.balances[r.id] || 0} / {r.cap}
                </li>
              ))}
          </ul>
        </section>
      )}
      {p && visible('journal') && (
        <details>
          <summary>Activity journal</summary>
          <ol>
            {p.journal.map((e, i) => (
              <li key={i}>
                <time dateTime={new Date(e.at).toISOString()}>
                  {new Date(e.at).toLocaleString()}
                </time>{' '}
                · {e.text}
              </li>
            ))}
          </ol>
        </details>
      )}
      {visible('leaderboard') && (
        <details>
          <summary>Leaderboard · saved {name(d.scoreResource)}</summary>
          <p>Your account display name and saved score are visible to readers of this world.</p>
          <ol>
            {data.leaderboard.map((v, i) => (
              <li key={i}>
                {v.name} · {v.score}
              </li>
            ))}
          </ol>
        </details>
      )}
    </section>
  );
}

export function GamePartPicker({
  value,
  onChange,
}: {
  value: ModuleSettings;
  onChange: (s: ModuleSettings) => void;
}) {
  return (
    <label>
      Game section
      <select
        value={value.gamePart || 'all'}
        onChange={(e) =>
          onChange({ ...value, gamePart: e.target.value as (typeof gameParts)[number] })
        }
      >
        {gameParts.map((p) => (
          <option key={p}>{p}</option>
        ))}
      </select>
    </label>
  );
}
