ALTER TABLE app_resources ADD COLUMN rank_revision BIGINT NOT NULL DEFAULT 1;
ALTER TABLE app_records ADD CONSTRAINT app_records_resource_identity UNIQUE(resource_id,id);
CREATE TABLE app_rankings (
 record_id UUID PRIMARY KEY, resource_id UUID NOT NULL REFERENCES app_resources(id) ON DELETE CASCADE,
 position NUMERIC NOT NULL, UNIQUE(resource_id,position),
 FOREIGN KEY(resource_id,record_id) REFERENCES app_records(resource_id,id) ON DELETE CASCADE
);
ALTER TABLE app_comments ADD COLUMN timestamp_ms INTEGER CHECK(timestamp_ms BETWEEN 0 AND 86400000);
CREATE VIEW app_rank_scores AS
 SELECT record_id,resource_id,CASE WHEN hi=lo THEN 2.5::float8 ELSE round((position-lo)*5/(hi-lo),3)::float8 END AS score
 FROM (SELECT record_id,resource_id,position,min(position) OVER(PARTITION BY resource_id) lo,max(position) OVER(PARTITION BY resource_id) hi FROM app_rankings) ranked;
