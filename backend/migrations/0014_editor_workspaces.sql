-- Additive project-source and editor/panel document-contract boundary.
CREATE INDEX app_records_file_paths ON app_records(resource_id, (document->'values'->>'path'));
