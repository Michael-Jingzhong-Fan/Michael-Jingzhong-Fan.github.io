CREATE TABLE workspace_library (
 principal TEXT NOT NULL,
 site_id TEXT NOT NULL REFERENCES site_projects(id) ON DELETE CASCADE,
 starred BOOLEAN NOT NULL DEFAULT false,
 folder TEXT NOT NULL DEFAULT '' CHECK (length(folder) <= 100),
 archived BOOLEAN NOT NULL DEFAULT false,
 opened_at TIMESTAMPTZ,
 page_id TEXT,
 mode TEXT NOT NULL DEFAULT 'content' CHECK (mode IN ('content','layout','pages','review','advanced')),
 PRIMARY KEY (principal, site_id)
);
CREATE INDEX workspace_library_recent ON workspace_library(principal, opened_at DESC);
