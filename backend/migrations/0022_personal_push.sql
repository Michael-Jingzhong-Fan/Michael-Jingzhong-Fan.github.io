ALTER TABLE push_subscriptions ADD COLUMN personal_principal TEXT;
ALTER TABLE push_subscriptions ADD COLUMN personal_digest TEXT;
ALTER TABLE push_outbox DROP CONSTRAINT push_outbox_audience_check;
ALTER TABLE push_outbox ADD CONSTRAINT push_outbox_audience_check CHECK(audience IN('public','owner','personal'));
ALTER TABLE push_outbox ADD COLUMN recipient TEXT;
CREATE INDEX personal_push_devices ON push_subscriptions(personal_principal) WHERE personal_principal IS NOT NULL;
