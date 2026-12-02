use crate::*;
use axum::extract::Path;
use records::{principal, require};
use sqlx::Row;
pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/api/personal/reminders", get(reminders).post(create))
        .route(
            "/api/personal/reminders/{id}",
            axum::routing::delete(cancel),
        )
        .route("/api/personal/inbox", get(inbox))
        .route("/api/personal/inbox/{id}/read", post(read))
        .route(
            "/api/sites/{site}/resources/{resource}/records/{record}/watch",
            get(watching).post(watch),
        )
}
async fn reminders(State(s): State<AppState>, h: HeaderMap) -> ApiResult<Json<Value>> {
    let a = accounts::actor(&s, &h).await?;
    let rows = sqlx::query(
        "SELECT * FROM personal_reminders WHERE principal=$1 ORDER BY due_at DESC LIMIT 100",
    )
    .bind(principal(&a))
    .fetch_all(&s.pool)
    .await?;
    Ok(Json(
        json!({"reminders":rows.iter().map(|r|json!({"id":r.get::<Uuid,_>("id"),"title":r.get::<String,_>("title"),"body":r.get::<String,_>("body"),"dueAt":r.get::<chrono::DateTime<chrono::Utc>,_>("due_at"),"delivered":r.get::<Option<chrono::DateTime<chrono::Utc>>,_>("delivered_at").is_some()})).collect::<Vec<_>>()}),
    ))
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
struct Reminder {
    title: String,
    body: String,
    due_at: chrono::DateTime<chrono::Utc>,
}
async fn create(
    State(s): State<AppState>,
    h: HeaderMap,
    ApiJson(input): ApiJson<Reminder>,
) -> ApiResult<Json<Value>> {
    origin(&s, &h)?;
    let a = accounts::actor(&s, &h).await?;
    require(
        !input.title.trim().is_empty()
            && input.title.chars().count() <= 180
            && input.body.chars().count() <= 5000
            && !input.title.contains('\0')
            && !input.body.contains('\0')
            && input.due_at > chrono::Utc::now()
            && input.due_at < chrono::Utc::now() + chrono::Duration::days(3660),
        "Choose a title, notes up to 5,000 characters and a future date within ten years",
    )?;
    let mut tx = s.pool.begin().await?;
    sqlx::query("SELECT pg_advisory_xact_lock(hashtextextended($1,783160))")
        .bind(principal(&a))
        .execute(&mut *tx)
        .await?;
    let count: i64 = sqlx::query_scalar(
        "SELECT count(*) FROM personal_reminders WHERE principal=$1 AND delivered_at IS NULL",
    )
    .bind(principal(&a))
    .fetch_one(&mut *tx)
    .await?;
    require(count < 100, "At most 100 pending reminders")?;
    let id = Uuid::new_v4();
    sqlx::query(
        "INSERT INTO personal_reminders(id,principal,title,body,due_at) VALUES($1,$2,$3,$4,$5)",
    )
    .bind(id)
    .bind(principal(&a))
    .bind(input.title)
    .bind(input.body)
    .bind(input.due_at)
    .execute(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Json(json!({"id":id})))
}
async fn cancel(
    State(s): State<AppState>,
    h: HeaderMap,
    Path(id): Path<Uuid>,
) -> ApiResult<StatusCode> {
    origin(&s, &h)?;
    let a = accounts::actor(&s, &h).await?;
    let result = sqlx::query("DELETE FROM personal_reminders WHERE id=$1 AND principal=$2")
        .bind(id)
        .bind(principal(&a))
        .execute(&s.pool)
        .await?;
    if result.rows_affected() == 0 {
        return Err(missing());
    }
    Ok(StatusCode::NO_CONTENT)
}
async fn inbox(State(s): State<AppState>, h: HeaderMap) -> ApiResult<Json<Value>> {
    let a = accounts::actor(&s, &h).await?;
    let rows=sqlx::query("SELECT i.*,a.resource_id,r.site_id FROM personal_inbox i LEFT JOIN app_records a ON a.id=i.record_id LEFT JOIN app_resources r ON r.id=a.resource_id WHERE i.principal=$1 ORDER BY i.created_at DESC LIMIT 100").bind(principal(&a)).fetch_all(&s.pool).await?;
    let mut events = Vec::new();
    for r in rows {
        let id: Option<Uuid> = r.get("record_id");
        if let Some(record) = id
            && crate::workbench::visible(
                &s,
                &h,
                &r.get::<String, _>("site_id"),
                r.get("resource_id"),
                record,
            )
            .await
            .is_err()
        {
            continue;
        }
        events.push(json!({"id":r.get::<Uuid,_>("id"),"title":r.get::<String,_>("title"),"body":r.get::<String,_>("body"),"read":r.get::<Option<chrono::DateTime<chrono::Utc>>,_>("read_at").is_some(),"createdAt":r.get::<chrono::DateTime<chrono::Utc>,_>("created_at")}));
    }
    Ok(Json(json!({"events":events})))
}
async fn read(
    State(s): State<AppState>,
    h: HeaderMap,
    Path(id): Path<Uuid>,
) -> ApiResult<StatusCode> {
    origin(&s, &h)?;
    let a = accounts::actor(&s, &h).await?;
    let n = sqlx::query(
        "UPDATE personal_inbox SET read_at=COALESCE(read_at,now()) WHERE id=$1 AND principal=$2",
    )
    .bind(id)
    .bind(principal(&a))
    .execute(&s.pool)
    .await?;
    if n.rows_affected() == 0 {
        return Err(missing());
    }
    Ok(StatusCode::NO_CONTENT)
}
async fn watching(
    State(s): State<AppState>,
    h: HeaderMap,
    Path((site, resource, id)): Path<(String, Uuid, Uuid)>,
) -> ApiResult<Json<Value>> {
    let a = accounts::actor(&s, &h).await?;
    crate::workbench::visible(&s, &h, &site, resource, id).await?;
    let yes: bool = sqlx::query_scalar(
        "SELECT EXISTS(SELECT 1 FROM entry_watches WHERE record_id=$1 AND principal=$2)",
    )
    .bind(id)
    .bind(principal(&a))
    .fetch_one(&s.pool)
    .await?;
    Ok(Json(json!({"watching":yes})))
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Watch {
    enabled: bool,
}
async fn watch(
    State(s): State<AppState>,
    h: HeaderMap,
    Path((site, resource, id)): Path<(String, Uuid, Uuid)>,
    ApiJson(input): ApiJson<Watch>,
) -> ApiResult<StatusCode> {
    origin(&s, &h)?;
    let a = accounts::actor(&s, &h).await?;
    crate::workbench::visible(&s, &h, &site, resource, id).await?;
    if input.enabled {
        let mut tx = s.pool.begin().await?;
        sqlx::query("SELECT pg_advisory_xact_lock(hashtextextended($1,783160))")
            .bind(principal(&a))
            .execute(&mut *tx)
            .await?;
        let count: i64 =
            sqlx::query_scalar("SELECT count(*) FROM entry_watches WHERE principal=$1")
                .bind(principal(&a))
                .fetch_one(&mut *tx)
                .await?;
        require(count < 500, "At most 500 watched entries")?;
        sqlx::query(
            "INSERT INTO entry_watches(record_id,principal) VALUES($1,$2) ON CONFLICT DO NOTHING",
        )
        .bind(id)
        .bind(principal(&a))
        .execute(&mut *tx)
        .await?;
        tx.commit().await?;
    } else {
        sqlx::query("DELETE FROM entry_watches WHERE record_id=$1 AND principal=$2")
            .bind(id)
            .bind(principal(&a))
            .execute(&s.pool)
            .await?;
    }
    Ok(StatusCode::NO_CONTENT)
}
pub(crate) async fn changed(
    s: &AppState,
    tx: &mut sqlx::Transaction<'_, sqlx::Postgres>,
    record: Uuid,
    actor: &str,
) -> ApiResult<()> {
    let recipients:Vec<String>=sqlx::query_scalar("INSERT INTO personal_inbox(id,principal,title,body,record_id) SELECT gen_random_uuid(),principal,'Entry activity','An entry you watch has new activity. Find it through the collection search.',record_id FROM entry_watches WHERE record_id=$1 AND principal<>$2 RETURNING principal").bind(record).bind(actor).fetch_all(&mut **tx).await?;
    if s.push.enabled() {
        for who in recipients {
            notifications::queue_personal(tx, &who, &hash(&s.config.admin_key)).await?;
        }
    }
    sqlx::query("DELETE FROM personal_inbox WHERE id NOT IN(SELECT id FROM (SELECT id,row_number() OVER(PARTITION BY principal ORDER BY created_at DESC,id) n FROM personal_inbox) bounded WHERE n<=500)").execute(&mut **tx).await?;
    Ok(())
}
pub async fn settle(s: &AppState) -> ApiResult<()> {
    let mut tx = s.pool.begin().await?;
    let rows=sqlx::query("SELECT * FROM personal_reminders WHERE due_at<=now() AND delivered_at IS NULL ORDER BY due_at LIMIT 20 FOR UPDATE SKIP LOCKED").fetch_all(&mut *tx).await?;
    for r in &rows {
        let id: Uuid = r.get("id");
        sqlx::query("INSERT INTO personal_inbox(id,principal,title,body) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING").bind(id).bind(r.get::<String,_>("principal")).bind(r.get::<String,_>("title")).bind(r.get::<String,_>("body")).execute(&mut *tx).await?;
        sqlx::query("UPDATE personal_reminders SET delivered_at=now() WHERE id=$1")
            .bind(id)
            .execute(&mut *tx)
            .await?;
        if s.push.enabled() {
            notifications::queue_personal(
                &mut tx,
                &r.get::<String, _>("principal"),
                &hash(&s.config.admin_key),
            )
            .await?;
        }
    }
    sqlx::query("DELETE FROM personal_reminders WHERE delivered_at<now()-interval '90 days'")
        .execute(&mut *tx)
        .await?;
    sqlx::query("DELETE FROM personal_inbox WHERE created_at<now()-interval '90 days' OR id NOT IN(SELECT id FROM (SELECT id,row_number() OVER(PARTITION BY principal ORDER BY created_at DESC,id) n FROM personal_inbox) bounded WHERE n<=500)").execute(&mut *tx).await?;
    tx.commit().await?;
    Ok(())
}
