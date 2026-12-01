-- On-demand public metadata only. No crawler or polling worker is scheduled.
CREATE TABLE catalogue_cache(key TEXT PRIMARY KEY, data JSONB NOT NULL, expires_at TIMESTAMPTZ NOT NULL);
CREATE TABLE catalogue_candidates(id UUID PRIMARY KEY, data JSONB NOT NULL, expires_at TIMESTAMPTZ NOT NULL);
CREATE INDEX catalogue_candidate_expiry ON catalogue_candidates(expires_at);
CREATE TABLE catalogue_requests(id UUID PRIMARY KEY, principal TEXT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE INDEX catalogue_request_recent ON catalogue_requests(principal,created_at);
