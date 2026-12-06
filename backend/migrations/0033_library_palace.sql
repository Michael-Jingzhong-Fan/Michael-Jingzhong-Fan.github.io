-- A document gets a permanent spatial address, independent of list order,
-- personal folders, filters, title changes and deletion of neighbouring documents.
-- Metadata only: no authored website definition or publication revision changes.
ALTER TABLE site_projects ADD COLUMN library_position BIGINT GENERATED ALWAYS AS IDENTITY (START WITH 0 MINVALUE 0);
CREATE UNIQUE INDEX site_projects_library_position ON site_projects(library_position);
