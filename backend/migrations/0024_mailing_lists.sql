CREATE TABLE mailing_lists (
 id UUID PRIMARY KEY, site_id TEXT NOT NULL REFERENCES site_projects(id) ON DELETE CASCADE,
 name TEXT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE mailing_subscribers (
 id UUID PRIMARY KEY, list_id UUID NOT NULL REFERENCES mailing_lists(id) ON DELETE CASCADE,
 email TEXT NOT NULL, status TEXT NOT NULL CHECK(status IN ('pending','active','unsubscribed')),
 confirm_hash TEXT, confirm_until TIMESTAMPTZ, unsubscribe_hash TEXT NOT NULL,
 requested_at TIMESTAMPTZ NOT NULL DEFAULT now(), request_day DATE NOT NULL DEFAULT CURRENT_DATE,
 requests INTEGER NOT NULL DEFAULT 1, confirmed_at TIMESTAMPTZ, unsubscribed_at TIMESTAMPTZ,
 UNIQUE(list_id,email)
);
CREATE UNIQUE INDEX mailing_confirm_token ON mailing_subscribers(confirm_hash) WHERE confirm_hash IS NOT NULL;
CREATE UNIQUE INDEX mailing_unsubscribe_token ON mailing_subscribers(unsubscribe_hash);
CREATE TABLE mailing_campaigns (
 id UUID PRIMARY KEY, list_id UUID NOT NULL REFERENCES mailing_lists(id) ON DELETE CASCADE,
 subject TEXT NOT NULL, body TEXT NOT NULL, recipients INTEGER NOT NULL,
 created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE mailing_outbox (
 id UUID PRIMARY KEY, subscriber_id UUID NOT NULL REFERENCES mailing_subscribers(id) ON DELETE CASCADE,
 campaign_id UUID REFERENCES mailing_campaigns(id) ON DELETE CASCADE,
 kind TEXT NOT NULL CHECK(kind IN ('confirm','campaign')), subject TEXT NOT NULL, body TEXT NOT NULL,
 status TEXT NOT NULL DEFAULT 'queued' CHECK(status IN ('queued','sending','sent','failed','cancelled')),
 attempts INTEGER NOT NULL DEFAULT 0, next_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 created_at TIMESTAMPTZ NOT NULL DEFAULT now(), expires_at TIMESTAMPTZ NOT NULL DEFAULT now()+interval '12 hours',
 error TEXT, UNIQUE(campaign_id,subscriber_id)
);
CREATE INDEX mailing_delivery_queue ON mailing_outbox(next_at) WHERE status IN ('queued','sending');
CREATE TABLE mailing_unsubscribe_tokens (
 hash TEXT PRIMARY KEY, subscriber_id UUID NOT NULL REFERENCES mailing_subscribers(id) ON DELETE CASCADE
);
CREATE UNIQUE INDEX mailing_list_names ON mailing_lists(site_id,lower(name));
CREATE INDEX mailing_created_at ON mailing_outbox(created_at);
