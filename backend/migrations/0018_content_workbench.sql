CREATE TABLE content_drafts (
 id UUID PRIMARY KEY,resource_id UUID NOT NULL REFERENCES app_resources(id) ON DELETE CASCADE,
 document JSONB NOT NULL,principal TEXT NOT NULL,author TEXT NOT NULL,
 base_revision BIGINT NOT NULL DEFAULT 0,revision BIGINT NOT NULL DEFAULT 1,
 publisher TEXT,publish_at TIMESTAMPTZ,last_error TEXT,updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX content_drafts_source ON content_drafts(resource_id);
CREATE INDEX content_drafts_schedule ON content_drafts(publish_at) WHERE publish_at IS NOT NULL;
CREATE TABLE record_history (
 record_id UUID NOT NULL REFERENCES app_records(id) ON DELETE CASCADE,revision BIGINT NOT NULL,
 document JSONB NOT NULL,created_at TIMESTAMPTZ NOT NULL DEFAULT now(),PRIMARY KEY(record_id,revision)
);
CREATE FUNCTION keep_record_history() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 INSERT INTO record_history(record_id,revision,document) VALUES(NEW.id,NEW.revision,NEW.document) ON CONFLICT DO NOTHING;
 DELETE FROM record_history WHERE record_id=NEW.id AND revision NOT IN(SELECT revision FROM record_history WHERE record_id=NEW.id ORDER BY revision DESC LIMIT 30);
 RETURN NEW;
END $$;
CREATE TRIGGER record_history_after_write AFTER INSERT OR UPDATE OF document ON app_records FOR EACH ROW EXECUTE FUNCTION keep_record_history();
INSERT INTO record_history(record_id,revision,document) SELECT id,revision,document FROM app_records;
CREATE TABLE record_links (
 id UUID PRIMARY KEY,from_record UUID NOT NULL REFERENCES app_records(id) ON DELETE CASCADE,
 to_record UUID NOT NULL REFERENCES app_records(id) ON DELETE CASCADE,
 label TEXT NOT NULL CHECK(length(label) BETWEEN 1 AND 60),created_by TEXT NOT NULL,
 created_at TIMESTAMPTZ NOT NULL DEFAULT now(),UNIQUE(from_record,to_record,label),CHECK(from_record<>to_record)
);
CREATE INDEX record_links_target ON record_links(to_record);
ALTER TABLE media ADD COLUMN label TEXT NOT NULL DEFAULT '';
