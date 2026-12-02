# Mailing lists

Add **Mailing list** from the visual builder’s component dock. In **Configure**, choose a list or expand **Create a mailing list**. Save and publish the page to open signup. A list is reusable across pages of the same site; subscriber addresses are separate from page content and shared application records.

Owners manage lists at **Studio → Workspace tools → Mailing lists**, or through **Manage subscribers & updates** on the component. Other editors can connect an existing list without seeing addresses or sending mail. The owner can review subscriber status, remove an address, write a plain-text update, review the confirmed recipient count, then queue it. Each message includes an unsubscribe link. Sending is manual; publishing a post does not automatically email anyone.

## Enable delivery

Create a Resend account, verify a sender domain using the DNS records Resend supplies, and create an API key with email-sending permission. Add these to the server’s private `.env.deploy`:

```dotenv
RESEND_API_KEY=your-private-provider-key
MAIL_FROM=updates@your-verified-domain.dev
MAIL_DELIVERY_ENABLED=true
```

`MAIL_FROM` must be a plain email address. Set both provider settings or leave both empty. These are server secrets; never put the API key in builder fields, Git, or a `NEXT_PUBLIC_` variable. Resend is an external email service with its own quotas and pricing; no separate mail server is needed. Use a sender identity you control and include any contact/address information appropriate for your list in the message.

Recreate the API service after changing environment variables, using the same Compose files used by your installation. For the standard installation:

```sh
sudo docker compose --env-file .env.deploy up -d --force-recreate api
```

For private-release installations, use the existing release tooling to apply environment changes and preserve the selected release images; follow [Private releases](PRIVATE-RELEASES.md). A Git push does not configure the provider or publish the new code. This feature adds migration `0024`; use the normal reviewed publication workflow with a database backup.

## Consent and delivery

Signup requires an explicit checkbox and email confirmation before campaign eligibility. Confirmation links expire after 48 hours and require an explicit button press; simply fetching a link does not change consent. Tokens travel in URL fragments, are removed from the browser address bar, and only hashes persist in subscription records. Queued message bodies temporarily contain the action links so the worker can send them; bodies are cleared when sent, failed or cancelled.

Unsubscribe links from earlier campaigns keep working. Unsubscribing cancels queued work; an email already handed to the provider cannot be recalled. Removing a subscriber deletes their subscription and associated queue/token records. Rejoining requires fresh confirmation. On the password-protected site, email recipients still need the outer site password to reach these pages.

The PostgreSQL outbox survives restarts, uses leases and stable provider idempotency keys, and retries transient failures up to six attempts. Delivery expires after 12 hours, including confirmation email delivery; the confirmation link itself remains valid for 48 hours from signup. Reports distinguish queued, failed, skipped/cancelled and provider-accepted messages. **Accepted does not mean delivered to the inbox.** Bounce/complaint webhook processing, rich HTML campaigns, automatic post broadcasts, and mail-client one-click unsubscribe headers are not implemented.

Limits: 10 lists per site, 2,000 subscribers per list, 5,000 pending messages when queuing a campaign, and 100 confirmation requests queued per hour across the installation. Pending addresses have a ten-minute confirmation resend cooldown and at most three requests per day. Signup replies do not reveal whether an address is already subscribed. Review counts are checked again atomically before queuing, and retrying the same send identifier does not duplicate a campaign.

## Preview isolation and reusable designs

New private previews omit email provider credentials, explicitly pause mail delivery, and remove cloned subscribers, campaigns and queued email from their isolated database. Preview list definitions remain so layouts can be tested. Updating the host release tooling is necessary for this cloning cleanup to take effect. Content packages and reusable library packs disconnect mailing-list bindings so copying a design cannot silently reuse another audience. Subscriber data is never exported through those design formats.

`MAIL_DELIVERY_ENABLED=false` pauses the worker while allowing local queue inspection and consent testing with dummy provider settings. Do not enable delivery for a copied production database. Campaigns remain queued while paused and expire rather than sending stale messages after the delivery deadline.

## Verification

Rust tests cover consent, publication checks, address privacy, campaign count review/idempotency, old unsubscribe links, cancellation, provider retries and stable idempotency keys. Provider calls in delivery tests use a local fake HTTP server.

`tests/mailing.spec.ts` exercises the canvas configuration, public signup, confirmation, owner review/send, unsubscribe, and mobile manager against the real API. It requires a disposable local database in `in-between-db-1` (override with `E2E_DB_CONTAINER`), dummy `RESEND_API_KEY`/`MAIL_FROM`, and **`MAIL_DELIVERY_ENABLED=false`**. It skips when the provider is unconfigured and fails before signup if delivery is enabled. It reads only its own fixture’s local outbox to retrieve links; no application endpoint exposes those tokens. Never run browser fixtures against production.
