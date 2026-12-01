ALTER TABLE app_records ADD COLUMN discussion_closed BOOLEAN NOT NULL DEFAULT false, ADD COLUMN discussion_revision BIGINT NOT NULL DEFAULT 1;
CREATE TABLE app_comments (
 id UUID PRIMARY KEY, record_id UUID NOT NULL REFERENCES app_records(id) ON DELETE CASCADE,
 parent_id UUID REFERENCES app_comments(id) ON DELETE CASCADE,
 principal TEXT NOT NULL, author TEXT NOT NULL, body TEXT NOT NULL, quote TEXT,
 depth SMALLINT NOT NULL CHECK(depth BETWEEN 0 AND 4), deleted BOOLEAN NOT NULL DEFAULT false,
 revision BIGINT NOT NULL DEFAULT 1, created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX app_comments_page ON app_comments(record_id,created_at,id);
CREATE INDEX app_comments_author ON app_comments(principal,created_at);
CREATE TABLE app_record_states (
 record_id UUID NOT NULL REFERENCES app_records(id) ON DELETE CASCADE, principal TEXT NOT NULL,
 notes TEXT NOT NULL DEFAULT '', saved BOOLEAN NOT NULL, status TEXT NOT NULL CHECK(status IN('','planned','in-progress','completed','on-hold','dropped')),
 progress INTEGER NOT NULL CHECK(progress BETWEEN 0 AND 1000000), rating DOUBLE PRECISION CHECK(rating BETWEEN 0 AND 10),
 vote SMALLINT NOT NULL CHECK(vote BETWEEN -1 AND 1), rsvp BOOLEAN NOT NULL,
 revision BIGINT NOT NULL DEFAULT 1, PRIMARY KEY(record_id,principal)
);
CREATE INDEX app_record_states_personal ON app_record_states(principal,record_id);
CREATE TABLE app_comment_votes (
 comment_id UUID NOT NULL REFERENCES app_comments(id) ON DELETE CASCADE,
 principal TEXT NOT NULL, vote SMALLINT NOT NULL CHECK(vote IN(-1,1)), PRIMARY KEY(comment_id,principal)
);
CREATE TABLE app_record_answers (
 record_id UUID PRIMARY KEY REFERENCES app_records(id) ON DELETE CASCADE,
 comment_id UUID NOT NULL UNIQUE REFERENCES app_comments(id) ON DELETE CASCADE
);
