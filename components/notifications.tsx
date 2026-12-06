'use client';
import Link from 'next/link';
import { useEffect, useId, useState } from 'react';
import { z } from 'zod';
import { request, mutate, ApiError } from '@/lib/api';
import {
  DEVICE_KEY,
  LOCAL_KEY,
  deviceSchema,
  configSchema,
  queuedSchema,
  ownerSchema,
  serverKey,
  notificationSupport,
  notificationPath,
} from '@/lib/notifications';
type Device = z.infer<typeof deviceSchema>;
type Config = z.infer<typeof configSchema>;
function reason(e: unknown) {
  return e instanceof Error ? e.message : 'The operation could not be completed';
}
export function NotificationSettings() {
  const [config, setConfig] = useState<Config | null>(null);
  const [device, setDevice] = useState<Device | null>(null);
  const [active, setActive] = useState(false);
  const [local, setLocal] = useState(false);
  const [support, setSupport] = useState('Checking browser support…');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    const abort = new AbortController();
    async function load() {
      setSupport(notificationSupport() || '');
      try {
        const c = configSchema.parse(
          await request('notifications/config', { signal: abort.signal }),
        );
        if (abort.signal.aborted) return;
        setConfig(c);
        try {
          const d = deviceSchema.safeParse(JSON.parse(localStorage.getItem(DEVICE_KEY) || 'null'));
          if (d.success) setDevice(d.data);
          setLocal(localStorage.getItem(LOCAL_KEY) === 'enabled');
          if (!notificationSupport()) {
            const r = await navigator.serviceWorker.getRegistration('/');
            const sub = await r?.pushManager.getSubscription();
            if (!abort.signal.aborted) setActive(!!sub);
          }
        } catch {}
      } catch (e) {
        if (!abort.signal.aborted) setError(reason(e));
      }
    }
    void load();
    return () => abort.abort();
  }, []);
  async function perform(fn: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await fn();
    } catch (e) {
      setError(reason(e));
    } finally {
      setBusy(false);
    }
  }
  async function enable(push: boolean) {
    const permission = await Notification.requestPermission();
    if (permission !== 'granted') {
      setMessage('Notifications were not enabled. You can change permission in browser settings.');
      return;
    }
    localStorage.setItem('in-between.storage-check', '1');
    localStorage.removeItem('in-between.storage-check');
    const registration = await navigator.serviceWorker.register('/sw.js', {
      scope: '/',
      updateViaCache: 'none',
    });
    await navigator.serviceWorker.ready;
    if (push) {
      if (!config?.enabled) return;
      let sub = await registration.pushManager.getSubscription();
      const key = serverKey(config.publicKey);
      if (sub?.options.applicationServerKey) {
        const old = new Uint8Array(sub.options.applicationServerKey);
        if (old.length !== key.length || old.some((b, i) => b !== key[i]))
          throw new Error('The signing key changed. Disable notifications and enable again.');
      }
      const created = !sub;
      if (!sub)
        sub = await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: key,
        });
      let registered: Device | undefined;
      try {
        registered = await mutate('notifications/subscriptions', deviceSchema, {
          subscription: sub.toJSON(),
          ...(device ? { token: device.token } : {}),
        });
        localStorage.setItem(DEVICE_KEY, JSON.stringify(registered));
        setDevice(registered);
        setActive(true);
      } catch (e) {
        if (created) {
          await sub.unsubscribe();
          if (registered)
            await mutate(
              `notifications/subscriptions/${registered.id}`,
              z.null(),
              { token: registered.token },
              'DELETE',
            ).catch(() => null);
        }
        throw e;
      }
    }
    localStorage.setItem(LOCAL_KEY, 'enabled');
    setLocal(true);
    setMessage(
      push
        ? 'This browser is subscribed. Send a test to check background delivery.'
        : 'Focus reminders are enabled while the workspace is open. No background subscription was created.',
    );
  }
  async function disable() {
    localStorage.removeItem(LOCAL_KEY);
    setLocal(false);
    let removed = !device;
    if (device)
      try {
        await mutate(
          `notifications/subscriptions/${device.id}`,
          z.null(),
          { token: device.token },
          'DELETE',
        );
        removed = true;
      } catch (e) {
        if (e instanceof ApiError && e.status === 404) removed = true;
        else setError('Server removal failed; retry to finish removing this device.');
      }
    const r = await navigator.serviceWorker.getRegistration('/');
    const sub = await r?.pushManager.getSubscription();
    await sub?.unsubscribe();
    setActive(false);
    if (removed) {
      setDevice(null);
      localStorage.removeItem(DEVICE_KEY);
    }
    setMessage(
      'Notifications disabled in this browser. Browser permission can be revoked in site settings.',
    );
  }
  return (
    <section className="panel" aria-labelledby="notification-heading">
      <h2 id="notification-heading">A gentle nudge</h2>
      <p>
        Receive occasional updates from this space, even when this tab is closed. Notification text
        may appear on your lock screen.
      </p>
      <p className="notice">
        {support ||
          (!config
            ? 'Loading settings…'
            : !config.enabled
              ? 'Background notifications are not configured by the site owner yet.'
              : active && device
                ? 'Subscribed on this browser'
                : 'Notifications are off')}
      </p>
      <div className="notification-actions">
        {!local && (
          <button
            className="button outline"
            disabled={!!support || busy || !config}
            onClick={() => void perform(() => enable(false))}
          >
            Enable focus reminders only
          </button>
        )}
        {(!active || !device) && (
          <button
            className="button gold"
            disabled={!!support || busy || !config?.enabled}
            onClick={() => void perform(() => enable(true))}
          >
            Enable browser notifications
          </button>
        )}
        {active && device && (
          <>
            <button
              className="button outline"
              disabled={busy}
              onClick={() =>
                void perform(async () => {
                  await mutate(`notifications/subscriptions/${device.id}/test`, queuedSchema, {
                    token: device.token,
                  });
                  setMessage(
                    'Test queued. Actual display depends on the push service, browser and OS.',
                  );
                })
              }
            >
              Send a test notification
            </button>
            <button
              className="text-button"
              disabled={busy || !config?.enabled}
              onClick={() => void perform(() => enable(true))}
            >
              Refresh subscription
            </button>
          </>
        )}
        {(active || device || local) && (
          <button className="text-button" disabled={busy} onClick={() => void perform(disable)}>
            Disable notifications
          </button>
        )}
      </div>
      {local && (
        <p className="small">
          Focus reminders are on for this browser; they require the workspace to be open.
        </p>
      )}
      <p className="small">
        No permission prompt is shown automatically. You can unsubscribe here or in your browser.
        Mobile and private-browser support depends on the platform.
      </p>
      {message && (
        <p role="status" className="notice">
          {message}
        </p>
      )}
      {error && (
        <p role="alert" className="error">
          {error} If a subscription expired, disable it and enable again.
        </p>
      )}
    </section>
  );
}
export function OwnerNotifications() {
  const heading = useId();
  const [d, setD] = useState<Device | null>(null);
  const [enabled, setEnabled] = useState(false);
  const [configured, setConfigured] = useState(false);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const config = configSchema.parse(await request('notifications/config'));
        if (!active) return;
        setConfigured(config.enabled);
        const parsed = deviceSchema.safeParse(
          JSON.parse(localStorage.getItem(DEVICE_KEY) || 'null'),
        );
        if (!parsed.success) return;
        const state = await mutate(
          `admin/notifications/devices/${parsed.data.id}/status`,
          ownerSchema,
          { token: parsed.data.token },
        );
        if (active) {
          setD(parsed.data);
          setEnabled(state.ownerEnabled);
        }
      } catch (e) {
        if (active) setMessage(reason(e));
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, []);
  return (
    <section className="panel" aria-labelledby={heading}>
      <h2 id={heading}>Your inbox, wherever you are</h2>
      <p>
        Generic background alerts for new private tool events. Event titles, sources, details and
        links stay inside your workspace rather than on your lock screen.
      </p>
      {d ? (
        <>
          <p>
            {enabled
              ? 'Private inbox alerts are on for this browser.'
              : 'Private inbox alerts are off for this browser.'}
          </p>
          <button
            className="button outline"
            disabled={busy || (!configured && !enabled)}
            onClick={async () => {
              setBusy(true);
              try {
                const result = await mutate(
                  `admin/notifications/devices/${d.id}`,
                  ownerSchema,
                  { token: d.token, enabled: !enabled },
                  'PUT',
                );
                setEnabled(result.ownerEnabled);
                setMessage('Private alert preference saved.');
              } catch (e) {
                setMessage(reason(e));
              } finally {
                setBusy(false);
              }
            }}
          >
            {enabled ? 'Disable private inbox alerts' : 'Enable private inbox alerts'}
          </button>
        </>
      ) : (
        <p>
          <Link className="text-button" href="/observatory">
            Enable browser notifications in the Observatory
          </Link>
          , then return here to opt in separately.
        </p>
      )}
      <p className="small">
        Rotating the publishing key revokes owner consent and pending owner jobs. Signing out alone
        does not revoke this device opt-in. Sent notifications cannot be recalled.
      </p>
      {message && (
        <p role="status" className="notice">
          {message}
        </p>
      )}
    </section>
  );
}
export function AnnouncementComposer() {
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [url, setUrl] = useState('/journal');
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  return (
    <section className="panel">
      <h2>Send a little signal</h2>
      <p>Public subscriber announcement. Keep private information out of lock-screen messages.</p>
      <form
        className="form-grid"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!confirm) {
            setConfirm(true);
            return;
          }
          setBusy(true);
          try {
            const result = await mutate('admin/notifications', queuedSchema, { title, body, url });
            setMessage(
              `Queued for ${result.queued} browsers; this is not confirmation of OS delivery.`,
            );
            setConfirm(false);
          } catch (e) {
            setMessage(reason(e));
          } finally {
            setBusy(false);
          }
        }}
      >
        {[
          ['Notification title', title, setTitle, 100],
          ['Message', body, setBody, 300],
          ['Open this site path', url, setUrl, 500],
        ].map(([label, value, set, max]) => (
          <label key={String(label)}>
            {String(label)}
            <input
              required
              maxLength={Number(max)}
              value={String(value)}
              onChange={(e) => {
                (set as (s: string) => void)(e.target.value);
                setConfirm(false);
              }}
            />
          </label>
        ))}
        {confirm && <p role="status">Ready to send this announcement to all public subscribers?</p>}
        <div className="actions">
          <button
            className="button gold"
            disabled={busy || !title.trim() || notificationPath(url) !== url}
          >
            {confirm ? 'Send to all subscribers' : 'Review notification'}
          </button>
          {confirm && (
            <button type="button" className="text-button" onClick={() => setConfirm(false)}>
              Cancel
            </button>
          )}
        </div>
      </form>
      {message && (
        <p role="status" className="notice">
          {message}
        </p>
      )}
    </section>
  );
}

/** The device capability and the signed-in account are both required to connect an inbox. */
export function PersonalNotifications() {
  const [device, setDevice] = useState<Device | null>(null),
    [enabled, setEnabled] = useState(false),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState('');
  useEffect(() => {
    let active = true;
    try {
      const parsed = deviceSchema.safeParse(JSON.parse(localStorage.getItem(DEVICE_KEY) || 'null'));
      if (parsed.success) {
        const d = parsed.data;
        void mutate(
          `notifications/devices/${d.id}/personal/status`,
          z.object({ enabled: z.boolean() }),
          { token: d.token },
        )
          .then((v) => {
            if (active) {
              setDevice(d);
              setEnabled(v.enabled);
            }
          })
          .catch((e) => {
            if (active) setMessage(reason(e));
          });
      }
    } catch {
      /* Browser storage may be unavailable. */
    }
    return () => {
      active = false;
    };
  }, []);
  return (
    <section className="panel">
      <h3>Personal background alerts</h3>
      <p>
        Connect this browser to your reminders and watched entries. Alerts contain a generic
        message; private notes stay inside the website. A shared browser can be connected to one
        account at a time.
      </p>
      {device ? (
        <button
          type="button"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            try {
              const result = await mutate(
                `notifications/devices/${device.id}/personal`,
                z.object({ enabled: z.boolean() }),
                { token: device.token, enabled: !enabled },
                'PUT',
              );
              setEnabled(result.enabled);
              setMessage(
                result.enabled
                  ? 'This browser is connected to your personal inbox.'
                  : 'Personal background alerts disabled.',
              );
            } catch (e) {
              setMessage(reason(e));
            } finally {
              setBusy(false);
            }
          }}
        >
          {enabled ? 'Disable personal background alerts' : 'Enable personal background alerts'}
        </button>
      ) : (
        <Link href="/observatory">Enable browser notifications first, then return here ↗</Link>
      )}
      <p className="small">
        Signing out keeps this device’s consent. Disable alerts here before sharing a browser;
        changing your account password revokes consent.
      </p>
      {message && <p role="status">{message}</p>}
    </section>
  );
}
