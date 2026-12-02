//! Editorial drafts never replace live data until an explicit, revision-checked publication.
use crate::*;
use axum::extract::Path;
use records::{authorize, conflict, principal, require};
use sqlx::Row;
pub fn routes() -> Router<AppState> {
    Router::new()
        .route(
            "/api/admin/sites/{site}/resources/{resource}/drafts",
            get(list).post(create),
        )
        .route(
            "/api/admin/sites/{site}/resources/{resource}/drafts/{id}",
            axum::routing::put(update).delete(remove),
        )
        .route(
            "/api/admin/sites/{site}/resources/{resource}/drafts/{id}/publish",
            post(publish),
        )
        .route(
            "/api/admin/sites/{site}/resources/{resource}/records/{id}/history",
            get(history),
        )
        .route(
            "/api/admin/sites/{site}/resources/{resource}/records/{id}/restore",
            post(restore),
        )
}
type Scope = (String, Uuid, Uuid);
async fn access(
    s: &AppState,
    h: &HeaderMap,
    site: &str,
    resource: Uuid,
) -> ApiResult<(
    sqlx::Transaction<'static, sqlx::Postgres>,
    records::Definition,
    accounts::Actor,
)> {
    let (tx, d, actor, _) = records::locked_source(s, h, site, resource, false).await?;
    let a = actor.ok_or_else(missing)?;
    authorize(records::writable(&d, &a))?;
    require(
        !d.project.unwrap_or(false)
            && d.game.is_none()
            && !d.conversations.unwrap_or(false)
            && !d.people.unwrap_or(false),
        "This source uses live application state, not editorial drafts",
    )?;
    // All callers take the source lock before a draft/record lock.
    Ok((tx, d, a))
}
fn view(r: &sqlx::postgres::PgRow) -> Value {
    json!({"id":r.get::<Uuid,_>("id"),"record":r.get::<Value,_>("document"),"revision":r.get::<i64,_>("revision"),"baseRevision":r.get::<i64,_>("base_revision"),"publishAt":r.get::<Option<chrono::DateTime<chrono::Utc>>,_>("publish_at"),"error":r.get::<Option<String>,_>("last_error"),"updatedAt":r.get::<chrono::DateTime<chrono::Utc>,_>("updated_at")})
}
async fn list(
    State(s): State<AppState>,
    h: HeaderMap,
    Path((site, resource)): Path<(String, Uuid)>,
) -> ApiResult<Json<Value>> {
    let (mut tx, d, a) = access(&s, &h, &site, resource).await?;
    let rows = sqlx::query(
        "SELECT * FROM content_drafts WHERE resource_id=$1 ORDER BY updated_at DESC,id LIMIT 200",
    )
    .bind(resource)
    .fetch_all(&mut *tx)
    .await?;
    Ok(Json(
        json!({"drafts":rows.iter().filter(|r|records::editable(&d,&a,&r.get::<String,_>("principal"))).map(view).collect::<Vec<_>>()}),
    ))
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
struct Create {
    record_id: Option<Uuid>,
    base_revision: Option<i64>,
    record: records::Input,
}
async fn create(
    State(s): State<AppState>,
    h: HeaderMap,
    Path((site, resource)): Path<(String, Uuid)>,
    ApiJson(input): ApiJson<Create>,
) -> ApiResult<Json<Value>> {
    origin(&s, &h)?;
    let (mut tx, d, a) = access(&s, &h, &site, resource).await?;
    records::validate(&d, &input.record)?;
    records::media(&mut tx, &site, &d, &input.record, &a).await?;
    let id = input.record_id.unwrap_or_else(Uuid::new_v4);
    let (owner, author, base) = if input.record_id.is_some() {
        let row=sqlx::query("SELECT principal,author,revision FROM app_records WHERE id=$1 AND resource_id=$2 FOR UPDATE").bind(id).bind(resource).fetch_optional(&mut *tx).await?.ok_or_else(missing)?;
        authorize(records::editable(
            &d,
            &a,
            &row.get::<String, _>("principal"),
        ))?;
        let revision = row.get("revision");
        conflict(revision, input.base_revision.unwrap_or(-1))?;
        (
            row.get::<String, _>("principal"),
            row.get::<String, _>("author"),
            revision,
        )
    } else {
        (principal(&a), a.name.clone(), 0)
    };
    let exists: bool =
        sqlx::query_scalar("SELECT EXISTS(SELECT 1 FROM content_drafts WHERE id=$1)")
            .bind(id)
            .fetch_one(&mut *tx)
            .await?;
    if exists {
        return Err(ApiError(StatusCode::CONFLICT,"This entry already has a draft. Open it from Drafts & publishing to preserve existing edits.".into()));
    }
    let count: i64 = sqlx::query_scalar("SELECT count(*) FROM content_drafts WHERE resource_id=$1")
        .bind(resource)
        .fetch_one(&mut *tx)
        .await?;
    require(count < 200, "At most 200 drafts per source")?;
    let row=sqlx::query("INSERT INTO content_drafts(id,resource_id,document,principal,author,base_revision) VALUES($1,$2,$3,$4,$5,$6) RETURNING *").bind(id).bind(resource).bind(serde_json::to_value(input.record).unwrap()).bind(owner).bind(author).bind(base).fetch_one(&mut *tx).await?;
    tx.commit().await?;
    Ok(Json(view(&row)))
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Edit {
    revision: i64,
    record: records::Input,
}
async fn update(
    State(s): State<AppState>,
    h: HeaderMap,
    Path((site, resource, id)): Path<Scope>,
    ApiJson(input): ApiJson<Edit>,
) -> ApiResult<Json<Value>> {
    origin(&s, &h)?;
    let (mut tx, d, a) = access(&s, &h, &site, resource).await?;
    let row = draft(&mut tx, resource, id).await?;
    authorize(records::editable(
        &d,
        &a,
        &row.get::<String, _>("principal"),
    ))?;
    conflict(row.get("revision"), input.revision)?;
    records::validate(&d, &input.record)?;
    records::media(&mut tx, &site, &d, &input.record, &a).await?;
    let row=sqlx::query("UPDATE content_drafts SET document=$2,revision=revision+1,publish_at=NULL,last_error=NULL,updated_at=now() WHERE id=$1 RETURNING *").bind(id).bind(serde_json::to_value(input.record).unwrap()).fetch_one(&mut *tx).await?;
    tx.commit().await?;
    Ok(Json(view(&row)))
}
async fn draft(
    tx: &mut sqlx::Transaction<'_, sqlx::Postgres>,
    resource: Uuid,
    id: Uuid,
) -> ApiResult<sqlx::postgres::PgRow> {
    sqlx::query("SELECT * FROM content_drafts WHERE id=$1 AND resource_id=$2 FOR UPDATE")
        .bind(id)
        .bind(resource)
        .fetch_optional(&mut **tx)
        .await?
        .ok_or_else(missing)
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Revision {
    revision: i64,
}
async fn remove(
    State(s): State<AppState>,
    h: HeaderMap,
    Path((site, resource, id)): Path<Scope>,
    ApiQuery(input): ApiQuery<Revision>,
) -> ApiResult<StatusCode> {
    origin(&s, &h)?;
    let (mut tx, d, a) = access(&s, &h, &site, resource).await?;
    let row = draft(&mut tx, resource, id).await?;
    authorize(records::editable(
        &d,
        &a,
        &row.get::<String, _>("principal"),
    ))?;
    conflict(row.get("revision"), input.revision)?;
    sqlx::query("DELETE FROM content_drafts WHERE id=$1")
        .bind(id)
        .execute(&mut *tx)
        .await?;
    tx.commit().await?;
    Ok(StatusCode::NO_CONTENT)
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Publication {
    revision: i64,
    at: Option<chrono::DateTime<chrono::Utc>>,
}
async fn publish(
    State(s): State<AppState>,
    h: HeaderMap,
    Path((site, resource, id)): Path<Scope>,
    ApiJson(input): ApiJson<Publication>,
) -> ApiResult<Json<Value>> {
    origin(&s, &h)?;
    let (mut tx, d, a) = access(&s, &h, &site, resource).await?;
    let row = draft(&mut tx, resource, id).await?;
    authorize(records::editable(
        &d,
        &a,
        &row.get::<String, _>("principal"),
    ))?;
    conflict(row.get("revision"), input.revision)?;
    if let Some(at) = input.at {
        require(
            at > chrono::Utc::now() && at < chrono::Utc::now() + chrono::Duration::days(366),
            "Choose a future time within one year",
        )?;
        let row=sqlx::query("UPDATE content_drafts SET publish_at=$2,publisher=$3,revision=revision+1,last_error=NULL WHERE id=$1 RETURNING *").bind(id).bind(at).bind(principal(&a)).fetch_one(&mut *tx).await?;
        tx.commit().await?;
        return Ok(Json(view(&row)));
    }
    publish_row(&s, &mut tx, &site, resource, &d, &a, &row).await?;
    tx.commit().await?;
    Ok(Json(json!({"published":true,"id":id})))
}
async fn publish_row(
    s: &AppState,
    tx: &mut sqlx::Transaction<'_, sqlx::Postgres>,
    site: &str,
    resource: Uuid,
    d: &records::Definition,
    a: &accounts::Actor,
    row: &sqlx::postgres::PgRow,
) -> ApiResult<()> {
    let id: Uuid = row.get("id");
    let document: Value = row.get("document");
    let input: records::Input =
        serde_json::from_value(document.clone()).map_err(|_| bad("Invalid draft"))?;
    records::validate(d, &input)?;
    records::media(tx, site, d, &input, a).await?;
    let live = sqlx::query(
        "SELECT revision,principal FROM app_records WHERE id=$1 AND resource_id=$2 FOR UPDATE",
    )
    .bind(id)
    .bind(resource)
    .fetch_optional(&mut **tx)
    .await?;
    let base: i64 = row.get("base_revision");
    if let Some(live) = live {
        authorize(records::editable(d, a, &live.get::<String, _>("principal")))?;
        conflict(live.get("revision"), base)?;
        sqlx::query("UPDATE app_records SET document=$2,source_url=$3,revision=revision+1,updated_at=now() WHERE id=$1").bind(id).bind(document).bind(&input.source_url).execute(&mut **tx).await?;
    } else {
        conflict(0, base)?;
        records::capacity(tx, resource, 1).await?;
        sqlx::query("INSERT INTO app_records(id,resource_id,document,principal,author,source_url) VALUES($1,$2,$3,$4,$5,$6)").bind(id).bind(resource).bind(document).bind(row.get::<String,_>("principal")).bind(row.get::<String,_>("author")).bind(&input.source_url).execute(&mut **tx).await?;
    }
    crate::personal_events::changed(s, tx, id, &principal(a)).await?;
    sqlx::query("DELETE FROM content_drafts WHERE id=$1")
        .bind(id)
        .execute(&mut **tx)
        .await?;
    sqlx::query("UPDATE app_resources SET rank_revision=rank_revision+1 WHERE id=$1")
        .bind(resource)
        .execute(&mut **tx)
        .await?;
    Ok(())
}
async fn history(
    State(s): State<AppState>,
    h: HeaderMap,
    Path((site, resource, id)): Path<Scope>,
) -> ApiResult<Json<Value>> {
    let (mut tx, d, a) = access(&s, &h, &site, resource).await?;
    let owner: String =
        sqlx::query_scalar("SELECT principal FROM app_records WHERE id=$1 AND resource_id=$2")
            .bind(id)
            .bind(resource)
            .fetch_optional(&mut *tx)
            .await?
            .ok_or_else(missing)?;
    authorize(records::editable(&d, &a, &owner))?;
    let rows=sqlx::query("SELECT revision,document,created_at FROM record_history WHERE record_id=$1 ORDER BY revision DESC LIMIT 30").bind(id).fetch_all(&mut *tx).await?;
    Ok(Json(
        json!({"versions":rows.iter().map(|r|json!({"revision":r.get::<i64,_>("revision"),"record":r.get::<Value,_>("document"),"createdAt":r.get::<chrono::DateTime<chrono::Utc>,_>("created_at")})).collect::<Vec<_>>()}),
    ))
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
struct Restore {
    revision: i64,
    from_revision: i64,
}
async fn restore(
    State(s): State<AppState>,
    h: HeaderMap,
    Path((site, resource, id)): Path<Scope>,
    ApiJson(input): ApiJson<Restore>,
) -> ApiResult<Json<Value>> {
    // Restore goes into a new editorial draft; it never overwrites live content.
    origin(&s, &h)?;
    let (mut tx, d, a) = access(&s, &h, &site, resource).await?;
    let row =
        sqlx::query("SELECT principal,revision FROM app_records WHERE id=$1 AND resource_id=$2")
            .bind(id)
            .bind(resource)
            .fetch_optional(&mut *tx)
            .await?
            .ok_or_else(missing)?;
    authorize(records::editable(
        &d,
        &a,
        &row.get::<String, _>("principal"),
    ))?;
    conflict(row.get("revision"), input.revision)?;
    let document: Value = sqlx::query_scalar(
        "SELECT document FROM record_history WHERE record_id=$1 AND revision=$2",
    )
    .bind(id)
    .bind(input.from_revision)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or_else(missing)?;
    tx.commit().await?;
    create(
        State(s),
        h,
        Path((site, resource)),
        ApiJson(Create {
            record_id: Some(id),
            base_revision: Some(input.revision),
            record: serde_json::from_value(document).map_err(|_| bad("Invalid history"))?,
        }),
    )
    .await
}
pub fn spawn_worker(s: AppState) -> tokio::task::JoinHandle<()> {
    tokio::spawn(async move {
        let mut timer = tokio::time::interval(Duration::from_secs(15));
        loop {
            timer.tick().await;
            if crate::personal_events::settle(&s).await.is_err() {
                tracing::warn!("Reminder delivery could not run");
            }
            if settle(&s).await.is_err() {
                tracing::warn!("Scheduled publication could not run");
            }
        }
    })
}
pub async fn settle(s: &AppState) -> ApiResult<()> {
    let rows=sqlx::query("SELECT d.id,d.resource_id,r.site_id FROM content_drafts d JOIN app_resources r ON r.id=d.resource_id WHERE publish_at<=now() ORDER BY publish_at LIMIT 10").fetch_all(&s.pool).await?;
    for candidate in rows {
        let id: Uuid = candidate.get("id");
        let resource: Uuid = candidate.get("resource_id");
        let site: String = candidate.get("site_id");
        let mut tx = s.pool.begin().await?;
        let (d, _) = records::load(&mut tx, &site, resource).await?;
        let Ok(row) = draft(&mut tx, resource, id).await else {
            continue;
        };
        if row
            .get::<Option<chrono::DateTime<chrono::Utc>>, _>("publish_at")
            .is_none_or(|at| at > chrono::Utc::now())
        {
            continue;
        }
        let p: String = row.get("principal");
        let publisher = row
            .get::<Option<String>, _>("publisher")
            .unwrap_or_else(|| p.clone());
        let actor = if publisher == "legacy-owner" {
            Some(accounts::Actor {
                digest: String::new(),
                account_id: None,
                name: "Owner".into(),
                role: "owner".into(),
            })
        } else {
            let account = sqlx::query(
                "SELECT id,display_name,role FROM accounts WHERE id::text=$1 AND active",
            )
            .bind(&publisher)
            .fetch_optional(&mut *tx)
            .await?;
            account.map(|r| accounts::Actor {
                digest: String::new(),
                account_id: Some(r.get("id")),
                name: r.get("display_name"),
                role: r.get("role"),
            })
        };
        // Roll back any failed publication before recording its error in a new transaction.
        let result = if let Some(actor) = actor {
            if records::editable(&d, &actor, &p) {
                publish_row(s, &mut tx, &site, resource, &d, &actor, &row).await
            } else {
                Err(bad("Publication access was revoked"))
            }
        } else {
            Err(bad("Author account is disabled"))
        };
        if let Err(error) = result {
            tx.rollback().await?;
            sqlx::query("UPDATE content_drafts SET publish_at=NULL,last_error=$2,revision=revision+1 WHERE id=$1 AND revision=$3").bind(id).bind(error.1).bind(row.get::<i64,_>("revision")).execute(&s.pool).await?;
        } else {
            tx.commit().await?;
        }
    }
    Ok(())
}
