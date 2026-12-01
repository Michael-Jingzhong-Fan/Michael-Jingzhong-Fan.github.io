-- Display scores may round to the same value; ordering still uses exact spacing.
CREATE OR REPLACE VIEW app_rank_scores AS
 SELECT record_id,resource_id,CASE WHEN hi=lo THEN 2.5::float8 ELSE round((position-lo)*5/(hi-lo),3)::float8 END AS score,position
 FROM (SELECT record_id,resource_id,position,min(position) OVER(PARTITION BY resource_id) lo,max(position) OVER(PARTITION BY resource_id) hi FROM app_rankings) ranked;
