'use client';
import { useEffect, useRef, useState } from 'react';
import { z } from 'zod';
import { request } from '@/lib/api';
import type { Resource } from '@/lib/records';
import { ImageCropper } from './image-cropper';
import { uploadImage } from '@/lib/media-upload';
import { ConversationRooms } from './conversation-rooms';
import { SiteCapability } from './site-capabilities';
import { newBlock } from '@/lib/site-builder';
const profile = z.object({
  name: z.string(),
  bio: z.string(),
  imageUrl: z.string().nullable().optional(),
  discoverable: z.boolean(),
  matching: z.boolean(),
  revision: z.number(),
});
const response = z.object({
  self: z.string(),
  profile: profile.nullable(),
  people: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      bio: z.string(),
      imageUrl: z.string().nullable().optional(),
      matching: z.boolean(),
      following: z.boolean(),
      liked: z.boolean(),
      passed: z.boolean(),
    }),
  ),
  matches: z.array(z.uuid()),
});
export function PeopleDirectory({ resource }: { resource: Resource }) {
  const [data, setData] = useState<z.infer<typeof response> | null>(null),
    [draft, setDraft] = useState<z.infer<typeof profile>>({
      name: '',
      bio: '',
      discoverable: false,
      matching: false,
      revision: 0,
    }),
    [editing, setEditing] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [notice, setNotice] = useState(''),
    [epoch, setEpoch] = useState(0),
    [pairing, setPairing] = useState(false),
    [room, setRoom] = useState(''),
    [followingOnly, setFollowingOnly] = useState(false),
    [deck, setDeck] = useState(false),
    [index, setIndex] = useState(0);
  const [crop, setCrop] = useState('');
  const current = useRef(false);
  const path = `sites/${resource.siteId}/resources/${resource.id}/people`;
  useEffect(() => {
    const c = new AbortController();
    void request(path, { signal: c.signal })
      .then((v) => {
        if (c.signal.aborted) return;
        const parsed = response.parse(v);
        setData(parsed);
        if (!current.current)
          setDraft(
            parsed.profile || {
              name: '',
              bio: '',
              discoverable: false,
              matching: false,
              revision: 0,
            },
          );
      })
      .catch((e) => {
        if (!c.signal.aborted) setError(e.message);
      });
    return () => c.abort();
  }, [path, epoch]);
  async function run(suffix: string, input: unknown, method = 'POST') {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const value = await request(path + suffix, {
        method,
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(input),
      });
      setEpoch((v) => v + 1);
      return value ?? { saved: true };
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save');
      return null;
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    if (!pairing) return;
    const c = new AbortController();
    let waiting = false;
    async function tick() {
      if (document.hidden || waiting) return;
      waiting = true;
      try {
        const result = z.object({ room: z.uuid().nullable(), queued: z.boolean() }).parse(
          await request(path + '/pair', {
            method: 'POST',
            signal: c.signal,
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ enabled: true }),
          }),
        );
        if (!c.signal.aborted && result.room) {
          setRoom(result.room);
          setPairing(false);
          setNotice(
            'A partner is ready. Open your private conversations or explicitly join the call below.',
          );
          setEpoch((v) => v + 1);
        }
      } catch (e) {
        if (!c.signal.aborted) {
          setError(e instanceof Error ? e.message : 'Pairing failed');
          setPairing(false);
        }
      } finally {
        waiting = false;
      }
    }
    void tick();
    const timer = setInterval(() => void tick(), 5000);
    return () => {
      c.abort();
      clearInterval(timer);
    };
  }, [path, pairing]);
  const all = (data?.people || []).filter(
      (p) => (!followingOnly || p.following) && (!deck || !p.passed),
    ),
    visible = deck
      ? all.slice(
          Math.min(index, Math.max(0, all.length - 1)),
          Math.min(index, Math.max(0, all.length - 1)) + 1,
        )
      : all;
  return (
    <section className="container people-directory" aria-busy={(!data && !error) || busy}>
      <h2>{resource.name}</h2>
      <p>
        A private directory for invited workspace members. Profiles are hidden until you choose to
        share them. Matching and pairing require a separate opt-in.
      </p>
      {error && <p role="alert">{error}</p>}
      {!data && !error && <p role="status">Loading profiles…</p>}
      {!data && error && (
        <button
          type="button"
          onClick={() => {
            setError('');
            setEpoch((value) => value + 1);
          }}
        >
          Retry loading profiles
        </button>
      )}
      {notice && <p role="status">{notice}</p>}
      <div className="actions">
        <button
          type="button"
          disabled={busy || !data}
          onClick={() => {
            if (editing && current.current && !window.confirm('Discard unsaved profile changes?'))
              return;
            setEditing((v) => !v);
            current.current = false;
            setDraft(
              data?.profile || {
                name: '',
                bio: '',
                discoverable: false,
                matching: false,
                revision: 0,
              },
            );
          }}
        >
          My profile
        </button>
        <label>
          <input
            type="checkbox"
            checked={followingOnly}
            onChange={(e) => {
              setFollowingOnly(e.target.checked);
              setIndex(0);
            }}
          />
          Following only
        </label>
        <label>
          <input type="checkbox" checked={deck} onChange={(e) => setDeck(e.target.checked)} />
          Browse one person at a time
        </label>
      </div>
      {editing && (
        <form
          className="panel form-grid"
          onSubmit={(e) => {
            e.preventDefault();
            void run('', draft, 'PUT').then((v) => {
              if (v !== null) {
                current.current = false;
                // Reopening must wait for the authoritative saved revision, including on a slow link.
                setData(null);
                setEditing(false);
              }
            });
          }}
        >
          <label>
            Display name
            <input
              required
              value={draft.name}
              maxLength={80}
              onChange={(e) => {
                current.current = true;
                setDraft({ ...draft, name: e.target.value });
              }}
            />
          </label>
          <label>
            Profile photo
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              disabled={busy}
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (!f) return;
                setBusy(true);
                void uploadImage(f, resource.siteId, resource.id)
                  .then(setCrop)
                  .catch((e) => setError(e.message))
                  .finally(() => setBusy(false));
              }}
            />
          </label>
          {draft.imageUrl && (
            <>
              <img className="upload-preview" src={draft.imageUrl} alt="My profile" />
              <button
                type="button"
                onClick={() => {
                  current.current = true;
                  setDraft({ ...draft, imageUrl: null });
                }}
              >
                Remove profile photo
              </button>
            </>
          )}
          <label>
            About me
            <textarea
              maxLength={2000}
              value={draft.bio}
              onChange={(e) => {
                current.current = true;
                setDraft({ ...draft, bio: e.target.value });
              }}
            />
          </label>
          <label>
            <input
              type="checkbox"
              checked={draft.discoverable}
              onChange={(e) => {
                current.current = true;
                setDraft({
                  ...draft,
                  discoverable: e.target.checked,
                  matching: e.target.checked && draft.matching,
                });
              }}
            />
            Show my profile to this community
          </label>
          <label>
            <input
              type="checkbox"
              checked={draft.matching}
              disabled={!draft.discoverable}
              onChange={(e) => {
                current.current = true;
                setDraft({ ...draft, matching: e.target.checked });
              }}
            />
            Allow mutual matching and opt-in pairing
          </label>
          <button disabled={busy}>Save my profile</button>
        </form>
      )}
      <div className="catalogue-results">
        {visible.map((p) => (
          <article className="panel" key={p.id}>
            {p.imageUrl && (
              <img className="upload-preview" src={p.imageUrl} alt={p.name} loading="lazy" />
            )}
            <h3>{p.name}</h3>
            <p className="record-writing">{p.bio}</p>
            <div className="actions">
              <button
                type="button"
                disabled={busy}
                aria-pressed={p.following}
                onClick={() =>
                  void run('/decision', {
                    target: p.id,
                    choice: p.following ? 'unfollow' : 'follow',
                  })
                }
              >
                {p.following ? 'Unfollow' : 'Follow'}
              </button>
              {p.matching && data?.profile?.matching && (
                <>
                  <button
                    type="button"
                    disabled={busy}
                    aria-pressed={p.liked}
                    onClick={() =>
                      void run('/decision', { target: p.id, choice: 'like' }).then((v) => {
                        if (v && z.object({ matched: z.uuid().nullable() }).parse(v).matched)
                          setNotice(
                            'Mutual connection. A participant-private room is ready below.',
                          );
                      })
                    }
                  >
                    {p.liked ? 'Liked' : 'Like profile'}
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      void run('/decision', { target: p.id, choice: 'pass' });
                      setIndex((i) => Math.min(i, Math.max(0, all.length - 2)));
                    }}
                  >
                    Pass
                  </button>
                </>
              )}
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  if (
                    window.confirm(
                      'Hide this person and stop matching-room messages in this community?',
                    )
                  )
                    void run('/decision', { target: p.id, choice: 'block' });
                }}
              >
                Hide & stop contact
              </button>
            </div>
          </article>
        ))}
      </div>
      {deck && (
        <div className="actions">
          <button type="button" disabled={!index} onClick={() => setIndex((v) => v - 1)}>
            Previous profile
          </button>
          <button
            type="button"
            disabled={index >= all.length - 1}
            onClick={() => setIndex((v) => v + 1)}
          >
            Next profile
          </button>
        </div>
      )}
      <details>
        <summary>Discovery preferences</summary>
        <button
          type="button"
          disabled={busy}
          onClick={() => void run('/decision', { target: 'self', choice: 'reset-passes' })}
        >
          Show passed profiles again
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            if (window.confirm('Clear the people you hid in this community?'))
              void run('/decision', { target: 'self', choice: 'reset-blocks' });
          }}
        >
          Reset hidden people
        </button>
      </details>
      <details>
        <summary>Meet an available person</summary>
        <p>
          Both people must explicitly opt in. No camera or microphone connects automatically.
          Leaving this page expires your waiting request within two minutes.
        </p>
        <button
          type="button"
          disabled={!data?.profile?.matching || pairing}
          onClick={() => {
            setRoom('');
            setPairing(true);
          }}
        >
          Find an available partner
        </button>
        {pairing && (
          <>
            <p role="status">Waiting for another opted-in member…</p>
            <button
              type="button"
              onClick={() => {
                setPairing(false);
                void run('/pair', { enabled: false });
              }}
            >
              Stop waiting
            </button>
          </>
        )}
        {room && (
          <SiteCapability
            block={{
              ...newBlock('call'),
              title: 'Optional partner call',
              settings: { callRoom: 'match-' + room },
            }}
            editing={false}
          />
        )}
      </details>
      {crop && (
        <ImageCropper
          url={crop}
          format="square"
          onCancel={() => setCrop('')}
          onApply={async (file) => {
            const url = await uploadImage(file, resource.siteId, resource.id);
            current.current = true;
            setDraft((d) => ({ ...d, imageUrl: url }));
            setCrop('');
          }}
        />
      )}
      <ConversationRooms resource={resource} heading="My private connections" allowCreate={false} />
    </section>
  );
}
