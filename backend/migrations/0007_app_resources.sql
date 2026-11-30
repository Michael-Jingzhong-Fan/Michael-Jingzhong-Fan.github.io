CREATE TABLE app_resources (
 id UUID PRIMARY KEY, site_id TEXT NOT NULL REFERENCES site_projects(id) ON DELETE CASCADE,
 definition JSONB NOT NULL, revision BIGINT NOT NULL DEFAULT 1,
 created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX app_resources_site ON app_resources(site_id);
CREATE TABLE app_records (
 id UUID PRIMARY KEY, resource_id UUID NOT NULL REFERENCES app_resources(id) ON DELETE CASCADE,
 document JSONB NOT NULL, revision BIGINT NOT NULL DEFAULT 1,
 principal TEXT NOT NULL, author TEXT NOT NULL, source_url TEXT, import_key TEXT,
 created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX app_records_page ON app_records(resource_id,updated_at DESC,id);
CREATE UNIQUE INDEX app_records_import ON app_records(resource_id,import_key) WHERE import_key IS NOT NULL;
CREATE TABLE source_inspections (
 id UUID PRIMARY KEY, source_url TEXT NOT NULL, status TEXT NOT NULL CHECK(status IN('running','succeeded','failed')),
 created_at TIMESTAMPTZ NOT NULL DEFAULT now(), result JSONB, error TEXT
);
CREATE INDEX source_inspections_recent ON source_inspections(created_at);
ALTER TABLE video_assets DROP CONSTRAINT video_assets_mime_check;
ALTER TABLE video_assets ADD CONSTRAINT video_assets_mime_check CHECK(mime IN('video/mp4','video/webm','audio/mpeg','audio/ogg','audio/wav','audio/mp4'));
