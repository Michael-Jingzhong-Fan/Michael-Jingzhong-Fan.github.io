CREATE TABLE personal_reminders(id UUID PRIMARY KEY,principal TEXT NOT NULL,title TEXT NOT NULL,body TEXT NOT NULL,due_at TIMESTAMPTZ NOT NULL,delivered_at TIMESTAMPTZ,created_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE INDEX personal_reminders_due ON personal_reminders(due_at) WHERE delivered_at IS NULL;
CREATE TABLE entry_watches(record_id UUID NOT NULL REFERENCES app_records(id) ON DELETE CASCADE,principal TEXT NOT NULL,PRIMARY KEY(record_id,principal));
CREATE TABLE personal_inbox(id UUID PRIMARY KEY,principal TEXT NOT NULL,title TEXT NOT NULL,body TEXT NOT NULL,record_id UUID REFERENCES app_records(id) ON DELETE CASCADE,created_at TIMESTAMPTZ NOT NULL DEFAULT now(),read_at TIMESTAMPTZ);
CREATE INDEX personal_inbox_owner ON personal_inbox(principal,created_at DESC);
