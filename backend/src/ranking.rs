//! Relative order and spacing are authoritative; scores are derived, never client-written.
use crate::*;
use axum::extract::Path;
use records::{authorize, conflict, require};
use sqlx::Row;
pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/api/sites/{site}/resources/{resource}/ranking", get(read))
        .route(
            "/api/admin/sites/{site}/resources/{resource}/ranking",
            axum::routing::put(place),
        )
}
async fn read(
    State(s): State<AppState>,
    h: HeaderMap,
    Path((site, resource)): Path<(String, Uuid)>,
) -> ApiResult<Json<Value>> {
    let (mut tx, d, actor, revision) =
        records::locked_source(&s, &h, &site, resource, false).await?;
    require(
        d.features
            .as_ref()
            .is_some_and(|f| f.iter().any(|f| f == "ranking")),
        "Relative ranking is disabled",
    )?;
    let rows=sqlx::query("SELECT a.id,a.document->>'title' AS title,rs.score FROM app_records a LEFT JOIN app_rankings r ON r.record_id=a.id LEFT JOIN app_rank_scores rs ON rs.record_id=a.id AND rs.resource_id=a.resource_id WHERE a.resource_id=$1 ORDER BY r.position DESC NULLS LAST,lower(a.document->>'title'),a.id LIMIT 20000").bind(resource).fetch_all(&mut *tx).await?;
    let mut ranked = vec![];
    let mut unranked = vec![];
    for row in rows {
        let score: Option<f64> = row.get("score");
        let value = json!({"id":row.get::<Uuid,_>("id"),"title":row.get::<String,_>("title"),"score":score});
        if score.is_some() {
            ranked.push(value);
        } else {
            unranked.push(value);
        }
    }
    tx.commit().await?;
    Ok(Json(
        json!({"revision":revision,"ranked":ranked,"unranked":unranked,"canRank":actor.is_some_and(|a|a.role=="owner"||a.role=="editor")}),
    ))
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Placement {
    revision: i64,
    record: Uuid,
    above: Option<Uuid>,
    below: Option<Uuid>,
    closeness: i32,
}
async fn place(
    State(s): State<AppState>,
    h: HeaderMap,
    Path((site, resource)): Path<(String, Uuid)>,
    ApiJson(input): ApiJson<Placement>,
) -> ApiResult<Json<Value>> {
    require(
        (1..=99).contains(&input.closeness),
        "Choose spacing between 1 and 99 percent",
    )?;
    let (mut tx, d, actor, revision) =
        records::locked_source(&s, &h, &site, resource, true).await?;
    authorize(actor.is_some_and(|a| a.role == "owner" || a.role == "editor"))?;
    require(
        d.features
            .as_ref()
            .is_some_and(|f| f.iter().any(|f| f == "ranking")),
        "Relative ranking is disabled",
    )?;
    conflict(revision, input.revision)?;
    let exists: bool = sqlx::query_scalar(
        "SELECT EXISTS(SELECT 1 FROM app_records WHERE id=$1 AND resource_id=$2)",
    )
    .bind(input.record)
    .bind(resource)
    .fetch_one(&mut *tx)
    .await?;
    require(exists, "Choose an entry from this source")?;
    let ordered:Vec<Uuid>=sqlx::query_scalar("SELECT record_id FROM app_rankings WHERE resource_id=$1 AND record_id<>$2 ORDER BY position DESC").bind(resource).bind(input.record).fetch_all(&mut *tx).await?;
    let slot = input
        .above
        .and_then(|id| ordered.iter().position(|v| *v == id).map(|v| v + 1))
        .unwrap_or(0);
    require(
        input.above == slot.checked_sub(1).and_then(|i| ordered.get(i)).copied()
            && input.below == ordered.get(slot).copied()
            && input.above != Some(input.record)
            && input.below != Some(input.record),
        "Choose adjacent entries from the current index",
    )?;
    sqlx::query("DELETE FROM app_rankings WHERE record_id=$1")
        .bind(input.record)
        .execute(&mut *tx)
        .await?;
    // NUMERIC arithmetic retains fine spacing without binary float collisions.
    sqlx::query("INSERT INTO app_rankings(record_id,resource_id,position) SELECT $1,$2,CASE WHEN $3::uuid IS NOT NULL AND $4::uuid IS NOT NULL THEN (SELECT position FROM app_rankings WHERE record_id=$3)+(SELECT b.position-a.position FROM app_rankings a,app_rankings b WHERE a.record_id=$3 AND b.record_id=$4)*($5::int)::numeric/100 WHEN $3::uuid IS NOT NULL THEN (SELECT position FROM app_rankings WHERE record_id=$3)-1 WHEN $4::uuid IS NOT NULL THEN (SELECT position FROM app_rankings WHERE record_id=$4)+1 ELSE 0 END").bind(input.record).bind(resource).bind(input.above).bind(input.below).bind(input.closeness).execute(&mut *tx).await?;
    sqlx::query("UPDATE app_resources SET rank_revision=rank_revision+1 WHERE id=$1")
        .bind(resource)
        .execute(&mut *tx)
        .await?;
    tx.commit().await?;
    Ok(Json(json!({"revision":revision+1})))
}
