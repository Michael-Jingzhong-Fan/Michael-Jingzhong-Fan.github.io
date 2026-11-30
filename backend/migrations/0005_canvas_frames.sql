-- Records the additive JSON contract change for reviewed release compatibility.
-- Old API readers reject page.frame and navigation dock settings. No content is rewritten.
COMMENT ON COLUMN site_projects.draft IS 'Site document v1 with page frames and navigation docks; requires canvas-frame-aware runtime';
