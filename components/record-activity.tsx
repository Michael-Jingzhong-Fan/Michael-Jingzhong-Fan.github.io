'use client';
import { useRevealEditor } from './use-reveal-editor';
import { AnnotatedWriting } from './annotated-writing';
import { resolveAnchor, type TextAnchor } from '@/lib/text-anchors';
import { timestampLabel } from './review-player';
import { RecordPlayback } from './record-playback';
import { selectRecordPlayback } from '@/lib/record-playback';
import type { RecordDesign } from '@/lib/record-design';
import { geniusLink } from '@/lib/structured-records';
import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import { request } from '@/lib/api';
import type { Resource, AppRecord } from '@/lib/records';
import { activitySchema, personalState, type Activity } from '@/lib/record-activity';
import { useUnsavedChanges } from './workspace-context';
export function RecordActivity({
  resource,
  record,
  design,
}: {
  resource: Resource;
  record: AppRecord;
  design?: RecordDesign;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Details & activity
      </button>
      {open && (
        <ActivityDialog
          key={record.id}
          resource={resource}
          record={record}
          design={design}
          close={() => setOpen(false)}
        />
      )}
    </>
  );
}
function ActivityDialog({
  resource,
  record,
  design,
  close,
}: {
  resource: Resource;
  record: AppRecord;
  design?: RecordDesign;
  close: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [data, setData] = useState<Activity | null>(null),
    [draft, setDraft] = useState<Activity['personal'] | null>(null),
    [body, setBody] = useState(''),
    [quote, setQuote] = useState(''),
    [anchor, setAnchor] = useState<TextAnchor | null>(null),
    [stamp, setStamp] = useState<number | null>(null),
    [seek, setSeek] = useState<{ ms: number; nonce: number } | null>(null),
    [reply, setReply] = useState<string | null>(null),
    [offset, setOffset] = useState(0),
    [epoch, setEpoch] = useState(0),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [notice, setNotice] = useState('');
  const commentEditor = useRevealEditor(anchor);
  const playback = useRef(0);
  const audio = selectRecordPlayback(resource, record, design)?.url;
  const lyrics = typeof record.values.lyrics === 'string' ? record.values.lyrics : '';
  const linkedPassages = useMemo(
    () =>
      new Set(
        data?.comments
          .filter(
            (c) =>
              c.anchor &&
              resolveAnchor(c.anchor.source === 'lyrics' ? lyrics : record.body, c.anchor),
          )
          .map((c) => c.id),
      ),
    [data?.comments, lyrics, record.body],
  );
  const genius = geniusLink(record.values.genius);
  const personalDirty = useRef(false);
  useUnsavedChanges(
    !!body ||
      !!quote ||
      stamp !== null ||
      !!(data && draft && JSON.stringify(data.personal) !== JSON.stringify(draft)),
    busy,
  );
  const generation = useRef(0);
  function updateDraft(value: Activity['personal']) {
    personalDirty.current = true;
    setDraft(value);
  }
  function safeClose() {
    if (busy) return;
    if (
      (body || quote || stamp !== null || personalDirty.current) &&
      !window.confirm('Discard unsaved entry activity?')
    )
      return;
    ref.current?.close();
    close();
  }
  const path = `admin/sites/${resource.siteId}/resources/${resource.id}/records/${record.id}`;
  useEffect(() => {
    const node = ref.current;
    node?.showModal();
    return () => node?.close();
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    const version = ++generation.current;
    void request(
      `sites/${resource.siteId}/resources/${resource.id}/records/${record.id}/activity?offset=${offset}`,
      { signal: controller.signal },
    )
      .then((v) => {
        if (!controller.signal.aborted && generation.current === version) {
          const d = activitySchema.parse(v);
          setData(d);
          setError('');
          if (!personalDirty.current) setDraft(d.personal);
        }
      })
      .catch((e) => {
        if (!controller.signal.aborted) setError(e.message);
      });
    return () => controller.abort();
  }, [resource.siteId, resource.id, record.id, offset, epoch]);
  async function mutate(suffix: string, input: unknown, method = 'PUT') {
    generation.current++;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await request(path + suffix, {
        method,
        headers: { 'content-type': 'application/json' },
        ...(input === undefined ? {} : { body: JSON.stringify(input) }),
      });
      if (suffix === '/state') {
        personalDirty.current = false;
        setDraft((old) => (old ? { ...old, revision: old.revision + 1 } : null));
      }
      setEpoch((v) => v + 1);
      setNotice('Saved');
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save');
      return false;
    } finally {
      setBusy(false);
    }
  }
  const has = (feature: Activity['features'][number]) => data?.features.includes(feature);
  return (
    <dialog
      ref={ref}
      className="activity-dialog"
      aria-label={'Entry: ' + record.title}
      onCancel={(e) => {
        e.preventDefault();
        safeClose();
      }}
      onClose={close}
    >
      <header className="dialog-toolbar">
        <h2>{record.title}</h2>
        <button type="button" disabled={busy} onClick={safeClose}>
          Close entry
        </button>
      </header>
      <AnnotatedWriting
        text={record.body}
        source="body"
        annotations={data?.comments || []}
        select={
          data?.canParticipate && !data.closed && data.features.includes('annotations')
            ? (a) => {
                setAnchor(a);
                setQuote(a.exact);
              }
            : undefined
        }
      />
      {audio && (
        <RecordPlayback
          resource={resource}
          record={record}
          design={design}
          preload="metadata"
          seek={seek}
          onTime={(ms) => {
            playback.current = ms;
          }}
        />
      )}
      {lyrics && (
        <details>
          <summary>Song lyrics</summary>
          <AnnotatedWriting
            text={lyrics}
            source="lyrics"
            annotations={data?.comments || []}
            select={
              data?.canParticipate && !data.closed && data.features.includes('annotations')
                ? (a) => {
                    setAnchor(a);
                    setQuote(a.exact);
                  }
                : undefined
            }
          />
          <small>Select a lyric passage to attach it to your comment.</small>
          {record.catalog?.lyricsSource && (
            <a href={record.catalog.lyricsSource} target="_blank" rel="noreferrer">
              Lyrics source ↗
            </a>
          )}
        </details>
      )}
      {genius && (
        <a href={genius} target="_blank" rel="noreferrer">
          Open Genius lyrics and annotations ↗
        </a>
      )}
      {error && <p role="alert">{error}</p>}
      {notice && (
        <p role="status" aria-label="Activity operation">
          {notice}
        </p>
      )}
      {!data && <p role="status">Loading activity…</p>}
      {data && (
        <>
          <div className="actions">
            {has('voting') && <span>Score: {data.votes}</span>}
            {has('rsvp') && <span>Going: {data.attendees}</span>}
            {has('tracking') && (
              <span>
                {data.averageRating === null
                  ? 'No community ratings'
                  : `Community rating: ${data.averageRating.toFixed(1)}/10 (${data.ratingCount})`}
              </span>
            )}
          </div>
          {!data.canParticipate && (
            <p>
              Sign in with an invited account to participate.{' '}
              <Link href="/studio/account">Sign in</Link>
            </p>
          )}
          {data.canParticipate && draft && (has('tracking') || has('voting') || has('rsvp')) && (
            <form
              className="form-grid panel"
              aria-label="Your activity"
              onSubmit={(e) => {
                e.preventDefault();
                void mutate('/state', personalState.parse(draft));
              }}
            >
              <fieldset disabled={busy}>
                <h3>Your activity</h3>
                {has('tracking') && (
                  <>
                    <label>
                      <input
                        type="checkbox"
                        checked={draft.saved}
                        onChange={(e) => updateDraft({ ...draft, saved: e.target.checked })}
                      />
                      Save to my list
                    </label>
                    <label>
                      My status
                      <select
                        value={draft.status}
                        onChange={(e) =>
                          updateDraft({ ...draft, status: e.target.value as typeof draft.status })
                        }
                      >
                        {[
                          ['', 'No status'],
                          ['planned', 'Planned'],
                          ['in-progress', 'In progress'],
                          ['completed', 'Completed'],
                          ['on-hold', 'On hold'],
                          ['dropped', 'Dropped'],
                        ].map(([v, n]) => (
                          <option value={v} key={v}>
                            {n}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      My progress
                      <input
                        type="number"
                        min={0}
                        max={1000000}
                        step={1}
                        value={draft.progress}
                        onChange={(e) =>
                          updateDraft({ ...draft, progress: Number(e.target.value) })
                        }
                      />
                    </label>
                    <label>
                      My rating out of ten
                      <input
                        type="number"
                        min={0}
                        max={10}
                        step="0.5"
                        value={draft.rating ?? ''}
                        onChange={(e) =>
                          updateDraft({
                            ...draft,
                            rating: e.target.value === '' ? null : Number(e.target.value),
                          })
                        }
                      />
                    </label>
                    <label>
                      My private notes
                      <textarea
                        maxLength={2000}
                        value={draft.notes}
                        onChange={(e) => updateDraft({ ...draft, notes: e.target.value })}
                      />
                    </label>
                    <small>
                      Lists and progress are personal. Your rating contributes to the shared
                      average.
                    </small>
                  </>
                )}
                {has('voting') && (
                  <label>
                    My vote
                    <select
                      value={draft.vote}
                      onChange={(e) => updateDraft({ ...draft, vote: Number(e.target.value) })}
                    >
                      <option value={0}>No vote</option>
                      <option value={1}>Upvote</option>
                      <option value={-1}>Downvote</option>
                    </select>
                  </label>
                )}
                {has('rsvp') && (
                  <>
                    <label>
                      <input
                        type="checkbox"
                        checked={draft.rsvp}
                        onChange={(e) => updateDraft({ ...draft, rsvp: e.target.checked })}
                      />
                      I am going
                    </label>
                    <small>This records interest; it does not reserve or purchase a ticket.</small>
                  </>
                )}
                <button type="submit">Save my activity</button>
                <button
                  type="button"
                  onClick={() => {
                    if (
                      personalDirty.current &&
                      !window.confirm('Reload your saved activity and discard these edits?')
                    )
                      return;
                    personalDirty.current = false;
                    setEpoch((v) => v + 1);
                  }}
                >
                  Reload my activity
                </button>
              </fieldset>
            </form>
          )}
          {has('discussion') && (
            <section aria-label="Discussion">
              <small>
                {resource.read === 'public'
                  ? 'Discussion follows this source’s public visibility.'
                  : 'Discussion is visible to invited members allowed to read this entry.'}
              </small>
              <h3>{has('answers') ? 'Answers & discussion' : 'Discussion'}</h3>
              {data.closed && <p>This discussion is closed.</p>}
              {data.canManage && (
                <button
                  disabled={busy}
                  onClick={() =>
                    void mutate('/discussion', {
                      revision: data.revision,
                      closed: !data.closed,
                      acceptedCommentId: data.acceptedCommentId,
                    })
                  }
                >
                  {data.closed ? 'Reopen discussion' : 'Close discussion'}
                </button>
              )}
              {data.comments.map((c) => (
                <article
                  key={c.id}
                  id={'comment-' + c.id}
                  className="activity-comment"
                  style={{ marginInlineStart: Math.min(c.depth, 2) * 12 }}
                  aria-label={'Comment by ' + c.author}
                >
                  <header>
                    <strong>{c.author}</strong>{' '}
                    <time dateTime={c.createdAt}>{new Date(c.createdAt).toLocaleString()}</time>
                    {data.acceptedCommentId === c.id && <strong> · Accepted answer</strong>}
                  </header>
                  {c.parentId && (
                    <small>
                      {data.comments.some((p) => p.id === c.parentId) ? (
                        <a href={'#comment-' + c.parentId}>In reply to an earlier comment</a>
                      ) : (
                        'Reply to a comment on an earlier page'
                      )}
                    </small>
                  )}
                  {c.quote && (
                    <blockquote>
                      <small>
                        {c.anchor
                          ? linkedPassages.has(c.id)
                            ? 'Linked passage · highlighted above'
                            : 'Passage changed or is ambiguous · original quote preserved'
                          : 'Quoted passage (original wording)'}
                      </small>
                      <p>{c.quote}</p>
                    </blockquote>
                  )}
                  {c.timestampMs !== null && c.timestampMs !== undefined && !c.deleted && (
                    <button
                      type="button"
                      disabled={!audio}
                      onClick={() => setSeek({ ms: c.timestampMs!, nonce: Date.now() })}
                    >
                      At {timestampLabel(c.timestampMs)}
                    </button>
                  )}
                  <p className="activity-writing">{c.deleted ? 'Comment removed' : c.body}</p>
                  {!c.deleted && (
                    <div className="actions">
                      {has('voting') && (
                        <>
                          <span>Score: {c.votes}</span>
                          {data.canParticipate && (
                            <>
                              <button
                                disabled={busy}
                                aria-pressed={c.ownVote === 1}
                                onClick={() =>
                                  void mutate('/comments/' + c.id + '/vote', {
                                    vote: c.ownVote === 1 ? 0 : 1,
                                  })
                                }
                              >
                                Upvote comment
                              </button>
                              <button
                                disabled={busy}
                                aria-pressed={c.ownVote === -1}
                                onClick={() =>
                                  void mutate('/comments/' + c.id + '/vote', {
                                    vote: c.ownVote === -1 ? 0 : -1,
                                  })
                                }
                              >
                                Downvote comment
                              </button>
                            </>
                          )}
                        </>
                      )}
                      {data.canParticipate && !data.closed && c.depth < 4 && (
                        <button
                          disabled={busy}
                          onClick={() => {
                            setReply(c.id);
                            ref.current
                              ?.querySelector<HTMLTextAreaElement>('[aria-label="Comment"]')
                              ?.focus();
                          }}
                        >
                          Reply
                        </button>
                      )}
                      {has('answers') && data.canManage && !c.parentId && (
                        <button
                          disabled={busy}
                          onClick={() =>
                            void mutate('/discussion', {
                              revision: data.revision,
                              closed: data.closed,
                              acceptedCommentId: data.acceptedCommentId === c.id ? null : c.id,
                            })
                          }
                        >
                          {data.acceptedCommentId === c.id ? 'Unaccept answer' : 'Accept answer'}
                        </button>
                      )}
                      {c.canDelete && (
                        <button
                          disabled={busy}
                          onClick={() => {
                            if (window.confirm('Remove this comment? Replies remain as a thread.'))
                              void mutate(
                                '/comments/' + c.id + '?revision=' + c.revision,
                                undefined,
                                'DELETE',
                              );
                          }}
                        >
                          Remove comment
                        </button>
                      )}
                    </div>
                  )}
                </article>
              ))}
              <div className="actions">
                <span>{data.total} comments</span>
                <button
                  disabled={busy || offset === 0}
                  onClick={() => setOffset((v) => Math.max(0, v - 100))}
                >
                  Previous comments
                </button>
                <button
                  disabled={busy || offset + data.comments.length >= data.total}
                  onClick={() => setOffset((v) => v + 100)}
                >
                  Next comments
                </button>
                <button disabled={busy} onClick={() => setEpoch((v) => v + 1)}>
                  Refresh discussion
                </button>
              </div>
              {data.canParticipate && !data.closed && (
                <form
                  className="form-grid panel"
                  ref={commentEditor as React.RefObject<HTMLFormElement>}
                  aria-label="Add comment"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void mutate(
                      '/comments',
                      {
                        body,
                        parentId: reply,
                        quote: quote || null,
                        anchor: anchor?.exact === quote ? anchor : null,
                        timestampMs: stamp,
                      },
                      'POST',
                    ).then((ok) => {
                      if (ok) {
                        setBody('');
                        setQuote('');
                        setAnchor(null);
                        setStamp(null);
                        setReply(null);
                        setOffset(0);
                      }
                    });
                  }}
                >
                  <fieldset disabled={busy}>
                    {reply && (
                      <p>
                        Replying to a comment{' '}
                        <button type="button" onClick={() => setReply(null)}>
                          Cancel reply
                        </button>
                      </p>
                    )}
                    <label>
                      Comment
                      <textarea
                        aria-label="Comment"
                        required
                        maxLength={5000}
                        value={body}
                        onChange={(e) => setBody(e.target.value)}
                      />
                    </label>
                    {has('timestamps') && (
                      <label>
                        Comment time in seconds
                        <input
                          type="number"
                          min={0}
                          max={86400}
                          aria-label="Comment time in seconds"
                          step={0.001}
                          value={stamp === null ? '' : stamp / 1000}
                          onChange={(e) =>
                            setStamp(
                              e.target.value === ''
                                ? null
                                : Math.round(Number(e.target.value) * 1000),
                            )
                          }
                        />
                        {audio && (
                          <button type="button" onClick={() => setStamp(playback.current)}>
                            Use current playback time
                          </button>
                        )}
                      </label>
                    )}
                    {has('annotations') && (
                      <details>
                        <summary>Annotate a passage</summary>
                        <label>
                          Quote from this entry
                          <textarea
                            value={quote}
                            maxLength={2000}
                            onChange={(e) => setQuote(e.target.value)}
                          />
                        </label>
                        <small>
                          Paste an exact passage from the writing above. The quote preserves its
                          original wording if the entry changes.
                        </small>
                      </details>
                    )}
                    <button type="submit">Post comment</button>
                  </fieldset>
                </form>
              )}
            </section>
          )}
        </>
      )}
    </dialog>
  );
}
