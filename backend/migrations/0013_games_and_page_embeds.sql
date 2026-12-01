-- Additive source/document contract boundary for games and page presentation.
CREATE TABLE app_game_players (
 resource_id UUID NOT NULL REFERENCES app_resources(id) ON DELETE CASCADE,
 principal TEXT NOT NULL, name TEXT NOT NULL,
 revision BIGINT NOT NULL DEFAULT 1,
 state JSONB NOT NULL,
 updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 PRIMARY KEY(resource_id,principal)
);
