CREATE TABLE workspace_interface (
 singleton BOOLEAN PRIMARY KEY DEFAULT true CHECK (singleton),
 site_id TEXT NOT NULL UNIQUE REFERENCES site_projects(id) ON DELETE RESTRICT,
 active_revision BIGINT NOT NULL,
 previous_revision BIGINT,
 FOREIGN KEY (site_id,active_revision) REFERENCES site_versions(site_id,revision) ON DELETE RESTRICT,
 FOREIGN KEY (site_id,previous_revision) REFERENCES site_versions(site_id,revision) ON DELETE RESTRICT
);
