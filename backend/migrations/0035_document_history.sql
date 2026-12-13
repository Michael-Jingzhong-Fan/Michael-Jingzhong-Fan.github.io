-- User-visible versions are independent of the short optimistic-edit revision log.
CREATE TABLE document_history (
 site_id TEXT NOT NULL REFERENCES site_projects(id) ON DELETE CASCADE,
 revision BIGINT NOT NULL,
 last_revision BIGINT NOT NULL,
 definition JSONB NOT NULL,
 author_id UUID REFERENCES accounts(id),
 scope TEXT NOT NULL DEFAULT '',
 kind TEXT NOT NULL DEFAULT 'saved',
 label TEXT NOT NULL DEFAULT 'Saved version',
 created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 PRIMARY KEY(site_id,revision)
);
ALTER TABLE site_projects ADD COLUMN history_revision BIGINT;
ALTER TABLE site_projects ADD COLUMN history_restored BOOLEAN NOT NULL DEFAULT false;
INSERT INTO document_history(site_id,revision,last_revision,definition,author_id,created_at,updated_at)
 SELECT v.site_id,v.revision,v.revision,v.definition,v.author_id,v.created_at,v.created_at
 FROM site_versions v WHERE site_id NOT IN ('main','studio-interface');
INSERT INTO document_history(site_id,revision,last_revision,definition,kind,label)
 SELECT id,revision,revision,draft,'created','Initial version' FROM site_projects
 WHERE id NOT IN ('main','studio-interface')
 ON CONFLICT DO NOTHING;
UPDATE site_projects SET history_revision=revision WHERE id NOT IN ('main','studio-interface');
