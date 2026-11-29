CREATE TABLE site_projects (
 id TEXT PRIMARY KEY,
 draft JSONB NOT NULL,
 published JSONB,
 revision BIGINT NOT NULL DEFAULT 1,
 published_revision BIGINT,
 updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 CHECK ((published IS NULL) = (published_revision IS NULL))
);
CREATE TABLE site_versions (
 site_id TEXT NOT NULL REFERENCES site_projects(id) ON DELETE CASCADE,
 revision BIGINT NOT NULL,
 definition JSONB NOT NULL,
 created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 PRIMARY KEY(site_id, revision)
);
