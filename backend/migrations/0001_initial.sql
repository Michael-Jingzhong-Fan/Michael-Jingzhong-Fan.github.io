CREATE TABLE documents(kind TEXT NOT NULL CHECK(kind IN('entries','keepsakes')),id TEXT NOT NULL,data JSONB NOT NULL,revision BIGINT NOT NULL DEFAULT 1,updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),PRIMARY KEY(kind,id));
CREATE INDEX documents_search ON documents USING gin(to_tsvector('english',coalesce(data->>'title','')||' '||coalesce(data->>'excerpt','')||' '||coalesce(data->>'body','')||' '||coalesce(data->>'note','')));
CREATE TABLE settings(key TEXT PRIMARY KEY,value TEXT NOT NULL);
CREATE TABLE sessions(token_hash TEXT PRIMARY KEY,expires_at TIMESTAMPTZ NOT NULL);
CREATE TABLE media(id UUID PRIMARY KEY,created_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE push_subscriptions(id UUID PRIMARY KEY,endpoint TEXT UNIQUE NOT NULL,subscription JSONB NOT NULL,token_hash TEXT NOT NULL,expires_at TIMESTAMPTZ NOT NULL,last_test_at TIMESTAMPTZ,owner_digest TEXT,created_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE push_outbox(id UUID PRIMARY KEY,subscription_id UUID NOT NULL REFERENCES push_subscriptions(id) ON DELETE CASCADE,payload JSONB NOT NULL,audience TEXT NOT NULL DEFAULT 'public' CHECK(audience IN('public','owner')),attempts INTEGER NOT NULL DEFAULT 0,available_at TIMESTAMPTZ NOT NULL DEFAULT now(),created_at TIMESTAMPTZ NOT NULL DEFAULT now(),finished_at TIMESTAMPTZ,outcome TEXT);
CREATE INDEX push_pending ON push_outbox(available_at) WHERE finished_at IS NULL;
CREATE TABLE integration_events(id UUID PRIMARY KEY,source TEXT NOT NULL,external_id TEXT NOT NULL,title TEXT NOT NULL,body TEXT NOT NULL,url TEXT,created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),read_at TIMESTAMPTZ,UNIQUE(source,external_id));
