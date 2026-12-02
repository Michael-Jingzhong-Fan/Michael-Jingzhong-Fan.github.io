'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { z } from 'zod';
import { request } from '@/lib/api';
import {
  mailingLists,
  mailingInfo,
  mailingReport,
  emailCampaign,
  mailingManagerHref,
} from '@/lib/mailing';
import { useUnsavedChanges, useWorkspace } from './workspace-context';
import { siteRecord } from '@/lib/site-builder';

export function MailingList({
  siteId,
  id,
  title,
  description,
  editing = false,
}: {
  siteId: string;
  id?: string;
  title: string;
  description: string;
  editing?: boolean;
}) {
  const [info, setInfo] = useState<z.infer<typeof mailingInfo> | null>(null),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false),
    [done, setDone] = useState(false);
  useEffect(() => {
    if (!id || editing) return;
    const c = new AbortController();
    void request(`sites/${siteId}/mailing-lists/${id}`, { signal: c.signal })
      .then((v) => {
        if (!c.signal.aborted) setInfo(mailingInfo.parse(v));
      })
      .catch((e) => {
        if (!c.signal.aborted) setError(e.message);
      });
    return () => c.abort();
  }, [siteId, id, editing]);
  return (
    <section className="container panel mailing-signup" aria-label={title || 'Mailing list'}>
      <h2>{title || 'Keep in touch'}</h2>
      <p>{description}</p>
      {editing || !id ? (
        <p>Connect a mailing list in Configure. Signup runs in the saved website.</p>
      ) : (
        <>
          {error && <p role="alert">{error}</p>}
          {info && !info.accepting && (
            <p>
              {info.configured
                ? 'Signup opens when a page containing this list is published.'
                : 'Email signup is not configured yet.'}
            </p>
          )}
          {done ? (
            <p role="status">
              If this address needs confirmation, an email is on its way. Check your inbox and spam
              folder. You will only receive updates after confirming.
            </p>
          ) : (
            <form
              className="form-grid"
              onSubmit={(e) => {
                e.preventDefault();
                const f = new FormData(e.currentTarget);
                setBusy(true);
                setError('');
                void request(`sites/${siteId}/mailing-lists/${id}`, {
                  method: 'POST',
                  headers: { 'content-type': 'application/json' },
                  body: JSON.stringify({
                    email: String(f.get('email') || ''),
                    consent: f.get('consent') === 'on',
                    company: String(f.get('company') || ''),
                  }),
                })
                  .then(() => setDone(true))
                  .catch((e) => setError(e.message))
                  .finally(() => setBusy(false));
              }}
            >
              <label>
                Email address
                <input
                  type="email"
                  name="email"
                  autoComplete="email"
                  maxLength={254}
                  required
                  disabled={busy}
                />
              </label>
              <div className="mailing-honeypot" aria-hidden="true">
                <label>
                  Company
                  <input name="company" tabIndex={-1} autoComplete="off" />
                </label>
              </div>
              <label className="inline">
                <input type="checkbox" name="consent" required disabled={busy} />I agree to receive
                this mailing list. I can unsubscribe at any time.
              </label>
              <button type="submit" className="button gold" disabled={busy || !info?.accepting}>
                {busy ? 'Requesting confirmation…' : 'Subscribe'}
              </button>
              <small>
                We send a confirmation link first. Your address is only visible to the list owner.
              </small>
            </form>
          )}
          {info?.canManage && (
            <details>
              <summary>Mailing list tools</summary>
              <Link href={mailingManagerHref(siteId, id)}>Manage subscribers & updates ↗</Link>
            </details>
          )}
        </>
      )}
    </section>
  );
}
export function MailingListSetup({
  siteId,
  value,
  onChange,
}: {
  siteId: string;
  value: string;
  onChange: (id: string) => void;
}) {
  const [data, setData] = useState<z.infer<typeof mailingLists> | null>(null),
    [name, setName] = useState(''),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false),
    [tick, setTick] = useState(0);
  useEffect(() => {
    const c = new AbortController();
    void request(`admin/sites/${siteId}/mailing-lists`, { signal: c.signal })
      .then((v) => {
        if (!c.signal.aborted) setData(mailingLists.parse(v));
      })
      .catch((e) => {
        if (!c.signal.aborted) setError(e.message);
      });
    return () => c.abort();
  }, [siteId, tick]);
  return (
    <div className="form-grid">
      <label>
        Mailing list
        <select value={value} onChange={(e) => onChange(e.target.value)}>
          <option value="">Choose a list</option>
          {data?.lists.map((l) => (
            <option key={l.id} value={l.id}>
              {l.name}
            </option>
          ))}
        </select>
      </label>
      {data && !data.configured && (
        <p>
          Create and connect a list now. Set RESEND_API_KEY and MAIL_FROM on the server to enable
          email delivery.
        </p>
      )}
      {data?.canManage && (
        <details>
          <summary>Create a mailing list</summary>
          <label>
            List name
            <input value={name} maxLength={100} onChange={(e) => setName(e.target.value)} />
          </label>
          <button
            type="button"
            disabled={busy || !name.trim()}
            onClick={() => {
              setBusy(true);
              setError('');
              void request(`admin/sites/${siteId}/mailing-lists`, {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify({ name }),
              })
                .then((v) => {
                  const l = z.object({ id: z.uuid() }).parse(v);
                  onChange(l.id);
                  setName('');
                  setTick((t) => t + 1);
                })
                .catch((e) => setError(e.message))
                .finally(() => setBusy(false));
            }}
          >
            Create and connect list
          </button>
        </details>
      )}
      {value && data?.canManage && (
        <Link href={mailingManagerHref(siteId, value)}>Manage subscribers & updates ↗</Link>
      )}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
export function MailingAction({ action }: { action: 'confirm' | 'unsubscribe' }) {
  const [token, setToken] = useState(''),
    [busy, setBusy] = useState(false),
    [done, setDone] = useState(false),
    [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      setToken(new URLSearchParams(window.location.hash.slice(1)).get('token') || '');
      window.history.replaceState(window.history.state, '', window.location.pathname);
    });
    return () => {
      active = false;
    };
  }, []);
  return (
    <div className="container inner-page mailing-action">
      <h1>
        {action === 'confirm' ? 'Confirm your subscription' : 'Unsubscribe from the mailing list'}
      </h1>
      {done ? (
        <p role="status">
          {action === 'confirm'
            ? 'Your subscription is confirmed. You can unsubscribe from any update.'
            : 'You have been unsubscribed. No more queued updates will be sent.'}
        </p>
      ) : (
        <>
          <p>
            {action === 'confirm'
              ? 'Choose Confirm subscription to agree to receive this mailing list.'
              : 'Choose Unsubscribe to stop receiving this mailing list.'}
          </p>
          <button
            className="button gold"
            disabled={busy || !/^[a-f0-9]{64}$/i.test(token)}
            onClick={() => {
              setBusy(true);
              setError('');
              void request('mailing/' + action, {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify({ token }),
              })
                .then(() => setDone(true))
                .catch((e) => setError(e.message))
                .finally(() => setBusy(false));
            }}
          >
            {action === 'confirm' ? 'Confirm subscription' : 'Unsubscribe'}
          </button>
          {!token && <p>Open the complete link from your email.</p>}
          {error && <p role="alert">{error}</p>}
        </>
      )}
      <p>
        <Link href="/">Return to website</Link>
      </p>
    </div>
  );
}
export function MailingManager({
  initialSiteId = 'main',
  initialListId = '',
}: {
  initialSiteId?: string;
  initialListId?: string;
}) {
  const [site, setSite] = useState(initialSiteId),
    [id, setId] = useState(initialListId),
    [sites, setSites] = useState<{ id: string; name: string }[]>([]),
    [report, setReport] = useState<z.infer<typeof mailingReport> | null>(null),
    [offset, setOffset] = useState(0),
    [subject, setSubject] = useState(''),
    [body, setBody] = useState(''),
    [review, setReview] = useState<number | null>(null),
    [sendId, setSendId] = useState(() => crypto.randomUUID()),
    [error, setError] = useState(''),
    [notice, setNotice] = useState(''),
    [busy, setBusy] = useState(false),
    [tick, setTick] = useState(0);
  const { setScope } = useWorkspace();
  useUnsavedChanges(!!subject || !!body, busy);
  useEffect(() => {
    const c = new AbortController();
    void request('admin/sites', { signal: c.signal })
      .then((v) => {
        if (!c.signal.aborted)
          setSites(
            z
              .object({ sites: z.array(siteRecord) })
              .parse(v)
              .sites.map((s) => ({ id: s.id, name: s.draft.name })),
          );
      })
      .catch((e) => {
        if (!c.signal.aborted) setError(e.message);
      });
    return () => c.abort();
  }, []);
  useEffect(() => {
    setScope({ siteId: site });
    if (window.location.pathname === '/studio/mailing') {
      const url = new URL(window.location.href);
      url.searchParams.set('site', site);
      if (id) url.searchParams.set('list', id);
      else url.searchParams.delete('list');
      window.history.replaceState(window.history.state, '', url);
    }
  }, [site, id, setScope]);
  useEffect(() => {
    if (!id) return;
    const c = new AbortController();
    void request(`admin/sites/${site}/mailing-lists/${id}?offset=${offset}`, { signal: c.signal })
      .then((v) => {
        if (!c.signal.aborted) {
          setReport(mailingReport.parse(v));
        }
      })
      .catch((e) => {
        if (!c.signal.aborted) {
          setReport(null);
          setError(e.message);
        }
      });
    return () => c.abort();
  }, [site, id, offset, tick]);
  function discard() {
    return (!subject && !body) || window.confirm('Discard this unsent mailing-list update?');
  }
  const path = `admin/sites/${site}/mailing-lists/${id}`;
  return (
    <div className="container inner-page authoring-workspace mailing-manager">
      <div className="page-heading">
        <span className="eyebrow">YOUR WORKSPACE</span>
        <h1>Mailing lists</h1>
        <p>
          People confirm their subscription before receiving updates. Only owners can view addresses
          or send emails.
        </p>
      </div>
      <label>
        Website
        <select
          value={site}
          disabled={busy}
          onChange={(e) => {
            if (!discard()) return;
            setSite(e.target.value);
            setId('');
            setReport(null);
            setSubject('');
            setBody('');
            setReview(null);
            setOffset(0);
          }}
        >
          {sites.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      </label>
      <MailingListSetup
        key={site}
        siteId={site}
        value={id}
        onChange={(next) => {
          if (!discard()) return;
          setId(next);
          setReport(null);
          setOffset(0);
          setSubject('');
          setBody('');
          setReview(null);
          setSendId(crypto.randomUUID());
        }}
      />
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      {report && (
        <>
          <section className="panel">
            <h2>Subscribers</h2>
            <p>
              {report.active} confirmed · {report.pending} awaiting confirmation · {report.total}{' '}
              total
            </p>
            <div className="sheet-scroll">
              <table className="mailing-subscribers">
                <thead>
                  <tr>
                    <th>Email</th>
                    <th>Status</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {report.subscribers.map((s) => (
                    <tr key={s.id}>
                      <td data-label="Email">{s.email}</td>
                      <td data-label="Status">{s.status}</td>
                      <td data-label="Actions">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => {
                            if (
                              !window.confirm(
                                'Permanently remove this subscriber and their queued emails?',
                              )
                            )
                              return;
                            setBusy(true);
                            void request(path + '/subscribers/' + s.id, { method: 'DELETE' })
                              .then(() => setTick((t) => t + 1))
                              .catch((e) => setError(e.message))
                              .finally(() => setBusy(false));
                          }}
                        >
                          Remove subscriber
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="actions">
              <button
                disabled={busy || offset === 0}
                onClick={() => setOffset((o) => Math.max(0, o - 100))}
              >
                Previous subscribers
              </button>
              <button
                disabled={busy || offset + 100 >= report.total}
                onClick={() => setOffset((o) => o + 100)}
              >
                Next subscribers
              </button>
              <button disabled={busy} onClick={() => setTick((t) => t + 1)}>
                Refresh mailing list
              </button>
            </div>
          </section>
          <section className="panel">
            <h2>Write an update</h2>
            {!report.configured && (
              <p>Email delivery requires RESEND_API_KEY and MAIL_FROM on the server.</p>
            )}
            {report.configured && !report.deliveryEnabled && (
              <p>Delivery is paused. Queued emails will wait until the server enables delivery.</p>
            )}
            <form
              className="form-grid"
              onSubmit={(e) => {
                e.preventDefault();
                setError('');
                try {
                  emailCampaign.parse({ id: sendId, subject, body, recipients: report.active });
                  setReview(report.active);
                } catch {
                  setError(
                    'Add a subject and message, and make sure there are confirmed subscribers.',
                  );
                }
              }}
            >
              <label>
                Subject
                <input
                  value={subject}
                  maxLength={180}
                  required
                  disabled={busy}
                  onChange={(e) => {
                    setSubject(e.target.value);
                    setReview(null);
                    setSendId(crypto.randomUUID());
                  }}
                />
              </label>
              <label>
                Email message
                <textarea
                  value={body}
                  rows={10}
                  maxLength={10000}
                  required
                  disabled={busy}
                  onChange={(e) => {
                    setBody(e.target.value);
                    setReview(null);
                    setSendId(crypto.randomUUID());
                  }}
                />
              </label>
              <small>Plain text. An unsubscribe link is added to every email.</small>
              <button type="submit" disabled={busy || !report.configured || report.active === 0}>
                Review email
              </button>
            </form>
            {review !== null && (
              <section className="panel" aria-label="Email review">
                <h3>{subject}</h3>
                <pre className="mailing-preview">{body}</pre>
                <p>
                  This email will be queued for {review} confirmed subscribers. People who
                  unsubscribe before delivery are skipped.
                </p>
                <div className="actions">
                  <button disabled={busy} onClick={() => setReview(null)}>
                    Back to editing
                  </button>
                  <button
                    className="button gold"
                    disabled={busy}
                    onClick={() => {
                      setBusy(true);
                      setError('');
                      void request(path + '/campaigns', {
                        method: 'POST',
                        headers: { 'content-type': 'application/json' },
                        body: JSON.stringify(
                          emailCampaign.parse({ id: sendId, subject, body, recipients: review }),
                        ),
                      })
                        .then(() => {
                          setNotice('Email queued. Delivery progress appears below.');
                          setSubject('');
                          setBody('');
                          setReview(null);
                          setSendId(crypto.randomUUID());
                          setTick((t) => t + 1);
                        })
                        .catch((e) => {
                          setError(e.message);
                          setReview(null);
                          setTick((t) => t + 1);
                        })
                        .finally(() => setBusy(false));
                    }}
                  >
                    Queue email
                  </button>
                </div>
              </section>
            )}
          </section>
          <section className="panel">
            <h2>Recent updates</h2>
            {report.campaigns.map((c) => (
              <article key={c.id}>
                <h3>{c.subject}</h3>
                <p>
                  {c.recipients} recipients · {c.sent} accepted by provider · {c.queued} queued ·{' '}
                  {c.failed} failed · {c.cancelled} skipped/cancelled
                </p>
              </article>
            ))}
            {!report.campaigns.length && <p>No updates have been queued.</p>}
          </section>
        </>
      )}
    </div>
  );
}
