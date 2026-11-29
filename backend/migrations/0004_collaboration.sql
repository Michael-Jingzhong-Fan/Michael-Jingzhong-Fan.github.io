CREATE TABLE accounts (
 id UUID PRIMARY KEY,username TEXT UNIQUE NOT NULL,display_name TEXT NOT NULL,password_hash TEXT NOT NULL,
 role TEXT NOT NULL CHECK(role IN('owner','editor','viewer')),active BOOLEAN NOT NULL DEFAULT true,created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE sessions ADD COLUMN created_at TIMESTAMPTZ NOT NULL DEFAULT now();
ALTER TABLE sessions ADD COLUMN account_id UUID REFERENCES accounts(id) ON DELETE CASCADE;
CREATE TABLE account_invites(token_hash TEXT PRIMARY KEY,role TEXT NOT NULL CHECK(role IN('editor','viewer')),expires_at TIMESTAMPTZ NOT NULL,created_at TIMESTAMPTZ NOT NULL DEFAULT now());
ALTER TABLE media ADD COLUMN site_id TEXT REFERENCES site_projects(id) ON DELETE SET NULL;
ALTER TABLE video_assets ADD COLUMN site_id TEXT REFERENCES site_projects(id) ON DELETE SET NULL;
ALTER TABLE site_versions ADD COLUMN author_id UUID REFERENCES accounts(id) ON DELETE SET NULL;
CREATE TABLE site_presence(site_id TEXT NOT NULL REFERENCES site_projects(id) ON DELETE CASCADE,session_hash TEXT NOT NULL REFERENCES sessions(token_hash) ON DELETE CASCADE,label TEXT NOT NULL,seen_at TIMESTAMPTZ NOT NULL DEFAULT now(),PRIMARY KEY(site_id,session_hash));

ALTER TABLE push_subscriptions ADD COLUMN owner_account_id UUID REFERENCES accounts(id) ON DELETE CASCADE;
