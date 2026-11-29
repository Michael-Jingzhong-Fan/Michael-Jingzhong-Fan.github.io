# Browser notifications

The implementation uses standard Service Workers, Push API, VAPID and encrypted `aes128gcm` payloads. Chrome and Firefox are primary targets; current provider endpoints also allow Apple and Windows/Edge. HTTPS is required outside localhost. A site visit never automatically opens a permission prompt.

1. On the server, run `npm run push:keys -- mailto:YOUR_REAL_CONTACT_EMAIL`. It writes private `.env.push` with owner-only file permissions and refuses to overwrite it. Keep that signing key stable and back it up privately.
2. Restart with both environment files:

```sh
docker compose --env-file .env.deploy --env-file .env.push --profile https up -d --wait
```

3. In Observatory, choose “Enable browser notifications” explicitly and approve the browser prompt. Send a test. In Studio, compose and review a public announcement before sending it to subscribers.
4. For private tool updates, enable notifications on your own browser in Observatory first, sign into Studio, then explicitly enable owner inbox alerts for that device. Private events queue a generic “An update is waiting in your Studio” message, never event title/body/source/link. Public subscribers do not receive private alerts.

“Enable focus reminders only” needs no VAPID configuration and creates no server subscription. It can show a local notification when the open workshop settles a completed session. It does not schedule work after closing the page. Permission denial leaves the site usable; permission changes/revocation are controlled in the browser. iOS support generally requires an installed home-screen web app; this project does not provide an installation/offline shell. Private browsing, enterprise policy, OS do-not-disturb and provider reachability can prevent notifications.

The server’s public key is exposed in `GET /api/notifications/config`. Registration returns `{id,token}`; keep this browser capability in localStorage. Refresh, test, deletion and owner preferences require that capability. Private preferences additionally require owner authentication and an exact Origin. If a key or browser subscription becomes stale, disable/re-enable. Do not delete localStorage before unsubscribing unless you are prepared to recover through browser site settings.

| Endpoint                                           | Contract                                                                                                                 |
| -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `POST /api/notifications/subscriptions`            | `{subscription, token?}`; standard browser endpoint, expirationTime and keys. Existing endpoint requires its capability. |
| `DELETE /api/notifications/subscriptions/:id`      | `{token}`; idempotent if absent.                                                                                         |
| `POST /api/notifications/subscriptions/:id/test`   | `{token}`; one test/minute/device.                                                                                       |
| `POST /api/admin/notifications`                    | Owner only: `{title,body,url}` with bounded text and internal path; returns queued count.                                |
| `POST /api/admin/notifications/devices/:id/status` | Owner + `{token}`; returns ownerEnabled.                                                                                 |
| `PUT /api/admin/notifications/devices/:id`         | Owner + `{token,enabled}`; at most 10 opted-in owner devices.                                                            |

Limits: 500 subscriptions, 20 new registrations/minute globally, 180-day maximum subscription lifetime and 2000 pending outbox jobs. Announcements reserve capacity for the entire recipient batch in one transaction. Event insertion plus owner jobs is atomic. Workers claim up to eight jobs using row locks and 60-second leases. Retry transient failures up to five attempts with exponential delay; 404/410 removes expired subscriptions. Old sessions/subscriptions/jobs are cleaned even when VAPID is disabled. Pending jobs older than one day fail; retained jobs expire after seven days. A crash after a successful external send can deliver twice.

Endpoint validation restricts providers, HTTPS/443, paths and key shapes. Delivery resolves DNS with a deadline, selects a public address, pins that address for the request, rejects redirects, bypasses arbitrary proxy settings and bounds HTTP duration. Owner consent is checked again at delivery; opting out cancels pending private jobs. A request already in flight can still complete. Worker output avoids private content and credentials. The service worker contains no fetch handler and does not cache pages, drafts, inbox data or images.

Offline tests verify real VAPID message construction, encryption/decryption and tamper rejection, capability/privacy rules, capacity rollback, lease exclusivity and disabled-worker cleanup. Browser UI/worker tests are separate from a real provider round trip. After deployment, test one real Chrome and Firefox subscription on HTTPS and your target mobile devices; no external notification was sent during reconstruction.
