'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { z } from 'zod';
import { request } from '@/lib/api';
import { accountProfile } from '@/lib/collaboration';
const teamSchema = z.object({
  accounts: z.array(
    z.object({
      id: z.string().uuid(),
      username: z.string(),
      name: z.string(),
      role: z.enum(['owner', 'editor', 'viewer']),
      active: z.boolean(),
    }),
  ),
});
export function TeamAccount() {
  const [oldPassword, setOldPassword] = useState(''),
    [newPassword, setNewPassword] = useState('');
  const [profile, setProfile] = useState<z.infer<typeof accountProfile> | null>(null),
    [checked, setChecked] = useState(false),
    [accounts, setAccounts] = useState<z.infer<typeof teamSchema>['accounts']>([]);
  const params = useSearchParams();
  const [invite, setInvite] = useState(params.get('invite') || ''),
    [inviteRole, setInviteRole] = useState('editor'),
    [url, setUrl] = useState(''),
    [username, setUsername] = useState(''),
    [displayName, setDisplayName] = useState(''),
    [password, setPassword] = useState(''),
    [remember, setRemember] = useState(true),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [notice, setNotice] = useState('');
  useEffect(() => {
    request('accounts/me')
      .then((v) => setProfile(accountProfile.parse(v)))
      .catch(() => {})
      .finally(() => setChecked(true));
  }, []);
  useEffect(() => {
    if (profile?.role === 'owner')
      request('admin/team')
        .then((v) => setAccounts(teamSchema.parse(v).accounts))
        .catch((e) => setError(e.message));
  }, [profile]);
  async function run(fn: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Operation failed');
    } finally {
      setBusy(false);
    }
  }
  async function refresh() {
    const p = accountProfile.parse(await request('accounts/me'));
    setProfile(p);
    if (p.role === 'owner') setAccounts(teamSchema.parse(await request('admin/team')).accounts);
  }
  if (!checked) return <div className="container inner-page">Checking account…</div>;
  return (
    <div className="container inner-page">
      <div className="page-heading">
        <div className="eyebrow">YOUR WORKSPACE COMMUNITY</div>
        <h1>Make things, together.</h1>
        <p>
          Document owners control sharing. Viewers can read; editors can make changes that save
          automatically. Deployment and the private integration inbox remain owner-controlled.
        </p>
        <Link href="/studio">Open Documents ↗</Link>
      </div>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="notice">
          {notice}
        </p>
      )}
      {profile ? (
        <section className="panel form-grid">
          <h2>{profile.name}</h2>
          <p>
            Signed in as {profile.role}
            {profile.id ? '' : ' using the owner publishing key'}.
          </p>
          {profile.id && (
            <details>
              <summary>Change account password</summary>
              <form
                className="form-grid"
                onSubmit={(e) => {
                  e.preventDefault();
                  void run(async () => {
                    await request('accounts/password', {
                      method: 'POST',
                      headers: { 'content-type': 'application/json' },
                      body: JSON.stringify({ oldPassword, newPassword }),
                    });
                    setOldPassword('');
                    setNewPassword('');
                    setNotice(
                      'Password changed. Other sessions and private notification consent were revoked; this session stays signed in.',
                    );
                  });
                }}
              >
                <label>
                  Current account password
                  <input
                    type="password"
                    autoComplete="current-password"
                    value={oldPassword}
                    onChange={(e) => setOldPassword(e.target.value)}
                    required
                  />
                </label>
                <label>
                  New account password
                  <input
                    type="password"
                    autoComplete="new-password"
                    minLength={8}
                    maxLength={512}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    required
                  />
                </label>
                <button className="button outline" disabled={busy}>
                  Change my password
                </button>
              </form>
            </details>
          )}
          <button
            className="button outline"
            disabled={busy}
            onClick={() =>
              void run(async () => {
                await request('accounts/logout', {
                  method: 'POST',
                  headers: { 'content-type': 'application/json' },
                  body: '{}',
                });
                setProfile(null);
                setAccounts([]);
                setNotice('Signed out.');
              })
            }
          >
            Sign out of account
          </button>
        </section>
      ) : (
        <section className="panel">
          <h2>{invite ? 'Accept your invitation' : 'Sign into your account'}</h2>
          <form
            className="form-grid"
            onSubmit={(e) => {
              e.preventDefault();
              void run(async () => {
                await request(invite ? 'accounts/join' : 'accounts/login', {
                  method: 'POST',
                  headers: { 'content-type': 'application/json' },
                  body: JSON.stringify(
                    invite
                      ? { username, displayName, password, invite }
                      : { username, password, remember },
                  ),
                });
                setPassword('');
                setInvite('');
                window.history.replaceState(null, '', '/studio/account');
                await refresh();
                setNotice('Signed in. Open Documents to choose your work.');
              });
            }}
          >
            <label>
              Username
              <input
                autoComplete="username"
                value={username}
                onChange={(e) => setUsername(e.target.value.toLowerCase())}
                required
                minLength={3}
                maxLength={40}
                pattern="[a-z0-9]+(-[a-z0-9]+)*"
              />
            </label>
            {invite && (
              <label>
                Display name
                <input
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  required
                  maxLength={80}
                />
              </label>
            )}
            <label>
              Password
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                minLength={8}
                maxLength={512}
                autoComplete={invite ? 'new-password' : 'current-password'}
              />
            </label>
            {!invite && (
              <label className="inline">
                <input
                  type="checkbox"
                  checked={remember}
                  onChange={(e) => setRemember(e.target.checked)}
                />
                Remember this browser for 30 days
              </label>
            )}
            <button className="button gold" disabled={busy}>
              {invite ? 'Create invited account' : 'Sign in with account'}
            </button>
          </form>
          <p>
            The existing owner key still works in <Link href="/studio">Documents</Link>. New
            accounts require an invitation.
          </p>
        </section>
      )}
      {profile?.role === 'owner' && (
        <>
          <section className="panel form-grid">
            <h2>Invite a collaborator</h2>
            <label>
              Invitation role
              <select value={inviteRole} onChange={(e) => setInviteRole(e.target.value)}>
                <option value="editor">Editor: shared drafts and uploads</option>
                <option value="viewer">Viewer: access to shared documents</option>
              </select>
            </label>
            <button
              className="button gold"
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  const result = z.object({ url: z.string() }).parse(
                    await request('admin/team/invites', {
                      method: 'POST',
                      headers: { 'content-type': 'application/json' },
                      body: JSON.stringify({ role: inviteRole }),
                    }),
                  );
                  setUrl(result.url);
                  setNotice(
                    'Invitation created. It expires in seven days and can be used once. Share it yourself; no message was sent.',
                  );
                })
              }
            >
              Create invitation link
            </button>
            {url && (
              <label>
                One-use invitation URL
                <input readOnly value={url} onFocus={(e) => e.target.select()} />
              </label>
            )}
          </section>
          <section className="panel form-grid">
            <h2>Named owner account</h2>
            <p>Optional: create a personal owner sign-in without changing the deployment key.</p>
            <form
              className="form-grid"
              onSubmit={(e) => {
                e.preventDefault();
                void run(async () => {
                  await request('accounts/owner', {
                    method: 'POST',
                    headers: { 'content-type': 'application/json' },
                    body: JSON.stringify({ username, displayName, password }),
                  });
                  setPassword('');
                  await refresh();
                  setNotice('Owner account created. Your existing deployment key is unchanged.');
                });
              }}
            >
              <label>
                Owner username
                <input
                  required
                  value={username}
                  minLength={3}
                  maxLength={40}
                  onChange={(e) => setUsername(e.target.value.toLowerCase())}
                />
              </label>
              <label>
                Owner display name
                <input
                  required
                  value={displayName}
                  maxLength={80}
                  onChange={(e) => setDisplayName(e.target.value)}
                />
              </label>
              <label>
                New account password
                <input
                  required
                  type="password"
                  value={password}
                  minLength={8}
                  maxLength={512}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete="new-password"
                />
              </label>
              <button className="button outline" disabled={busy}>
                Create named owner account
              </button>
            </form>
          </section>
          <section className="panel">
            <h2>Workspace members</h2>
            <div className="form-grid">
              {accounts.map((a) => (
                <div className="builder-row" key={a.id}>
                  <strong>
                    {a.name} · {a.username}
                  </strong>
                  <span>
                    {a.role} · {a.active ? 'active' : 'disabled'}
                  </span>
                  <button
                    className="button outline"
                    disabled={busy || a.id === profile.id}
                    onClick={() => {
                      if (
                        !window.confirm(
                          `${a.active ? 'Disable' : 'Enable'} ${a.name}? Existing sessions will be revoked.`,
                        )
                      )
                        return;
                      void run(async () => {
                        await request('admin/team/' + a.id, {
                          method: 'POST',
                          headers: { 'content-type': 'application/json' },
                          body: JSON.stringify({ role: a.role, active: !a.active }),
                        });
                        await refresh();
                      });
                    }}
                  >
                    {a.active ? 'Disable account' : 'Enable account'}
                  </button>
                  <button
                    className="text-button"
                    disabled={busy || a.id === profile.id}
                    onClick={() => {
                      const role = a.role === 'editor' ? 'viewer' : 'editor';
                      if (
                        !window.confirm(
                          `Change ${a.name} to ${role}? Existing sessions will be revoked.`,
                        )
                      )
                        return;
                      void run(async () => {
                        await request('admin/team/' + a.id, {
                          method: 'POST',
                          headers: { 'content-type': 'application/json' },
                          body: JSON.stringify({ role, active: a.active }),
                        });
                        await refresh();
                      });
                    }}
                  >
                    Switch editor / viewer
                  </button>
                </div>
              ))}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
