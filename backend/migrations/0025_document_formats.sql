-- A format-aware document can contain optional formatLink/pageId contracts which older
-- strict clients cannot edit. Mark this boundary for reviewed release/rollback handling.
COMMENT ON COLUMN site_projects.draft IS 'Website document v2: optional page formatLink graphs and stable component pageId destinations; requires a format-aware application image after these fields are saved.';
