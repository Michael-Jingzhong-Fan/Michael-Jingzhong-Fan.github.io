-- Optional pagePalace snapshots require matching JSON-aware clients after saving.
COMMENT ON COLUMN site_projects.draft IS 'Website document v2 with optional pagePalace, formatLink and stable pageId destinations; use matching runtime and backup on rollback.';
