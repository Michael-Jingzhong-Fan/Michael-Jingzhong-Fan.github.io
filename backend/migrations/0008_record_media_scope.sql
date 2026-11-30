ALTER TABLE media ADD COLUMN app_resource_id UUID REFERENCES app_resources(id) ON DELETE SET NULL, ADD COLUMN app_principal TEXT;
ALTER TABLE video_assets ADD COLUMN app_resource_id UUID REFERENCES app_resources(id) ON DELETE SET NULL, ADD COLUMN app_principal TEXT;
