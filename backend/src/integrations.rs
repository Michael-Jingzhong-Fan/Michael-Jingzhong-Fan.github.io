use crate::*;
use axum::{extract::Path, routing::get};
use serde::Serialize;
use sqlx::Row;
#[derive(Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Event {
    pub source: String,
    pub external_id: String,
    pub title: String,
    pub body: String,
    pub url: Option<String>,
}
impl Event {
    fn validate(&mut self) -> ApiResult<()> {
        if self.source.is_empty()
            || self.source.len() > 60
            || !self
                .source
                .bytes()
                .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || matches!(c, b'-' | b'_'))
        {
            return Err(bad("Invalid event source"));
        }
        for (s, max) in [
            (&self.external_id, 200),
            (&self.title, 120),
            (&self.body, 4000),
        ] {
            if s.trim().is_empty() || s.contains('\0') || s.chars().count() > max {
                return Err(bad("Invalid or oversized event text"));
            }
        }
        if let Some(raw) = &self.url {
            let u = url::Url::parse(raw).map_err(|_| bad("Use an HTTPS source link"))?;
            if raw.len() > 2000
                || u.as_str().len() > 2000
                || raw.chars().any(|c| c.is_control())
                || u.scheme() != "https"
                || !u.username().is_empty()
                || u.password().is_some()
            {
                return Err(bad("Use an HTTPS source link without credentials"));
            }
            self.url = Some(u.to_string());
        }
        Ok(())
    }
}
pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/api/integrations/events", post(ingest))
        .route("/api/admin/integrations/events", get(list))
        .route("/api/admin/integrations/events/{id}/read", post(read))
        .route(
            "/api/admin/integrations/events/{id}",
            axum::routing::delete(delete),
        )
}
pub(crate) fn credential(s: &AppState, h: &HeaderMap) -> ApiResult<()> {
    let key = s.config.integration_key.as_deref().ok_or_else(|| {
        ApiError(
            StatusCode::SERVICE_UNAVAILABLE,
            "Integrations are not configured".into(),
        )
    })?;
    let supplied = h
        .get(header::AUTHORIZATION)
        .and_then(|v| v.to_str().ok())
        .and_then(|v| v.strip_prefix("Bearer "))
        .unwrap_or("");
    if supplied.len() > 512
        || hash(supplied)
            .as_bytes()
            .ct_eq(hash(key).as_bytes())
            .unwrap_u8()
            != 1
    {
        return Err(ApiError(
            StatusCode::UNAUTHORIZED,
            "Invalid integration credential".into(),
        ));
    }
    Ok(())
}
async fn ingest(
    State(s): State<AppState>,
    h: HeaderMap,
    ApiJson(mut input): ApiJson<Event>,
) -> ApiResult<(StatusCode, Json<Value>)> {
    credential(&s, &h)?;
    input.validate()?;
    let mut tx = s.pool.begin().await?;
    sqlx::query("SELECT pg_advisory_xact_lock(783129)")
        .execute(&mut *tx)
        .await?;
    let prior: Option<Uuid> =
        sqlx::query_scalar("SELECT id FROM integration_events WHERE source=$1 AND external_id=$2")
            .bind(&input.source)
            .bind(&input.external_id)
            .fetch_optional(&mut *tx)
            .await?;
    if let Some(id) = prior {
        return Ok((
            StatusCode::OK,
            Json(json!({"id":id,"duplicate":true,"notificationsQueued":0})),
        ));
    }
    let id = Uuid::new_v4();
    sqlx::query("INSERT INTO integration_events(id,source,external_id,title,body,url) VALUES($1,$2,$3,$4,$5,$6)").bind(id).bind(input.source).bind(input.external_id).bind(input.title).bind(input.body).bind(input.url).execute(&mut *tx).await?;
    let queued = if s.push.enabled() {
        notifications::queue_owner(&mut tx, &hash(&s.config.admin_key)).await?
    } else {
        0
    };
    sqlx::query("DELETE FROM integration_events WHERE id IN(SELECT id FROM integration_events ORDER BY created_at DESC,id DESC OFFSET 1000)").execute(&mut *tx).await?;
    tx.commit().await?;
    Ok((
        StatusCode::CREATED,
        Json(json!({"id":id,"duplicate":false,"notificationsQueued":queued})),
    ))
}
async fn list(State(s): State<AppState>, h: HeaderMap) -> ApiResult<Json<Value>> {
    auth(&s, &h).await?;
    let rows =
        sqlx::query("SELECT * FROM integration_events ORDER BY created_at DESC,id DESC LIMIT 100")
            .fetch_all(&s.pool)
            .await?;
    let events:Vec<Value>=rows.iter().map(|r|json!({"id":r.get::<Uuid,_>("id"),"source":r.get::<String,_>("source"),"externalId":r.get::<String,_>("external_id"),"title":r.get::<String,_>("title"),"body":r.get::<String,_>("body"),"url":r.get::<Option<String>,_>("url"),"createdAt":r.get::<chrono::DateTime<chrono::Utc>,_>("created_at"),"readAt":r.get::<Option<chrono::DateTime<chrono::Utc>>,_>("read_at")})).collect();
    Ok(Json(
        json!({"enabled":s.config.integration_key.is_some(),"events":events}),
    ))
}
async fn read(
    State(s): State<AppState>,
    h: HeaderMap,
    Path(id): Path<Uuid>,
) -> ApiResult<StatusCode> {
    origin(&s, &h)?;
    auth(&s, &h).await?;
    let result =
        sqlx::query("UPDATE integration_events SET read_at=coalesce(read_at,now()) WHERE id=$1")
            .bind(id)
            .execute(&s.pool)
            .await?;
    if result.rows_affected() == 0 {
        return Err(missing());
    }
    Ok(StatusCode::NO_CONTENT)
}
async fn delete(
    State(s): State<AppState>,
    h: HeaderMap,
    Path(id): Path<Uuid>,
) -> ApiResult<StatusCode> {
    origin(&s, &h)?;
    auth(&s, &h).await?;
    sqlx::query("DELETE FROM integration_events WHERE id=$1")
        .bind(id)
        .execute(&s.pool)
        .await?;
    Ok(StatusCode::NO_CONTENT)
}
