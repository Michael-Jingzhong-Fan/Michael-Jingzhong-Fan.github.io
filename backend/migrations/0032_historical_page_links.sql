-- JSON contract boundary: active pages, templates and reusable defaults validate
-- page destinations through their pinned dependencies. Unused immutable historical
-- component versions may retain destinations that have since been removed.
-- Earlier runtimes reject these drafts; the release system fingerprints migrations
-- so rollback requires a matching runtime/data snapshot rather than a code-only swap.
COMMENT ON COLUMN site_projects.draft IS 'Website v2 with entry regions and immutable historical component snapshots; only active page-link graphs require existing destinations. Restore a matching runtime and snapshot on rollback.';
