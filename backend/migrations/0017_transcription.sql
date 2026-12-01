CREATE TABLE transcription_requests (
 id BIGSERIAL PRIMARY KEY, principal TEXT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX transcription_requests_principal ON transcription_requests(principal,created_at);
