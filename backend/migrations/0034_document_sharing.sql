CREATE TABLE document_access (
 site_id TEXT PRIMARY KEY REFERENCES site_projects(id) ON DELETE CASCADE,
 owner_id UUID REFERENCES accounts(id),
 visibility TEXT NOT NULL DEFAULT 'restricted' CHECK(visibility IN ('restricted','public')),
 updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE document_members (
 site_id TEXT NOT NULL REFERENCES document_access(site_id) ON DELETE CASCADE,
 account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
 role TEXT NOT NULL CHECK(role IN ('viewer','editor')),
 PRIMARY KEY(site_id,account_id)
);
-- Preserve existing public links; existing private drafts remain private.
INSERT INTO document_access(site_id,visibility)
 SELECT id,CASE WHEN published IS NULL THEN 'restricted' ELSE 'public' END
 FROM site_projects WHERE id NOT IN ('main','studio-interface');
CREATE TABLE saved_themes (
 id UUID PRIMARY KEY,
 owner_id UUID REFERENCES accounts(id),
 name TEXT NOT NULL CHECK(length(name) BETWEEN 1 AND 100),
 theme JSONB NOT NULL,
 revision BIGINT NOT NULL DEFAULT 1,
 updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
