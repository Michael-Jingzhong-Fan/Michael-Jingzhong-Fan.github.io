CREATE TABLE conversation_rooms (
 id UUID PRIMARY KEY, resource_id UUID NOT NULL REFERENCES app_resources(id) ON DELETE CASCADE,
 title TEXT NOT NULL CHECK(length(title) BETWEEN 1 AND 100), creator TEXT NOT NULL,
 created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX conversation_rooms_source ON conversation_rooms(resource_id);
CREATE TABLE conversation_members (
 room_id UUID NOT NULL REFERENCES conversation_rooms(id) ON DELETE CASCADE,
 principal TEXT NOT NULL, seen BIGINT NOT NULL DEFAULT 0,
 PRIMARY KEY(room_id,principal)
);
CREATE TABLE conversation_messages (
 id UUID PRIMARY KEY, sequence BIGSERIAL UNIQUE NOT NULL,
 room_id UUID NOT NULL REFERENCES conversation_rooms(id) ON DELETE CASCADE,
 principal TEXT NOT NULL, author TEXT NOT NULL, body TEXT NOT NULL CHECK(length(body)<=5000),
 removed BOOLEAN NOT NULL DEFAULT false, created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX conversation_messages_room ON conversation_messages(room_id,sequence);
CREATE INDEX conversation_messages_rate ON conversation_messages(principal,created_at);
