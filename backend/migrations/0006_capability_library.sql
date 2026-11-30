-- Document v1 remains readable. New writes may use v2, linked library versions,
-- typed presentation tokens and structured content. No saved content is rewritten.
COMMENT ON COLUMN site_projects.draft IS 'Site document v1/v2; capability registry, linked components and structured sections require capability-library-aware runtime';
