ALTER TABLE app_comments ADD COLUMN anchor jsonb;
ALTER TABLE app_comments ADD CONSTRAINT app_comments_anchor_object CHECK (anchor IS NULL OR jsonb_typeof(anchor) = 'object');
