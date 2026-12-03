-- Additive JSON contract boundary; older runtimes reject composition/regions.
COMMENT ON COLUMN site_projects.draft IS 'Website v2 including optional entry composition and regions; restore a matching runtime and snapshot on rollback.';
