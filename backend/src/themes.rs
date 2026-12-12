use crate::*;
use axum::extract::Path;
use sqlx::Row;
pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/api/themes", get(index))
        .route("/api/admin/themes", post(save))
        .route("/api/admin/themes/{id}", axum::routing::delete(remove))
}
async fn index(State(s): State<AppState>, h: HeaderMap) -> ApiResult<Json<Value>> {
    let a = accounts::actor(&s, &h).await?;
    let rows = sqlx::query(
        "SELECT id,name,theme,revision FROM saved_themes WHERE $1 ORDER BY updated_at DESC",
    )
    .bind(a.role == "owner")
    .fetch_all(&s.pool)
    .await?;
    Ok(Json(
        json!({"themes":rows.iter().map(|r|json!({"id":r.get::<Uuid,_>("id"),"name":r.get::<String,_>("name"),"theme":r.get::<Value,_>("theme"),"revision":r.get::<i64,_>("revision")})).collect::<Vec<_>>()}),
    ))
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Input {
    id: Uuid,
    name: String,
    theme: site_builder::Theme,
    revision: i64,
}
async fn save(
    State(s): State<AppState>,
    h: HeaderMap,
    ApiJson(q): ApiJson<Input>,
) -> ApiResult<Json<Value>> {
    origin(&s, &h)?;
    let a = accounts::owner(&s, &h).await?;
    if q.name.trim().is_empty() || q.name.chars().count() > 100 || q.revision < 0 {
        return Err(bad("Invalid theme name or revision"));
    }
    q.theme.validate()?;
    for url in q.theme.images() {
        let id = Uuid::parse_str(url.rsplit('/').next().unwrap_or_default())
            .map_err(|_| bad("Invalid theme image"))?;
        let valid: bool = sqlx::query_scalar(
            "SELECT EXISTS(SELECT 1 FROM media WHERE id=$1 AND app_resource_id IS NULL)",
        )
        .bind(id)
        .fetch_one(&s.pool)
        .await?;
        if !valid {
            return Err(bad("Choose an uploaded theme image"));
        }
    }
    let theme = serde_json::to_value(q.theme).map_err(|_| bad("Invalid theme"))?;
    let result = if q.revision == 0 {
        sqlx::query("INSERT INTO saved_themes(id,owner_id,name,theme) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING").bind(q.id).bind(a.account_id).bind(q.name.trim()).bind(theme).execute(&s.pool).await?
    } else {
        sqlx::query("UPDATE saved_themes SET name=$3,theme=$4,revision=revision+1,updated_at=now() WHERE id=$1 AND revision=$2").bind(q.id).bind(q.revision).bind(q.name.trim()).bind(theme).execute(&s.pool).await?
    };
    if result.rows_affected() == 0 {
        return Err(ApiError(
            StatusCode::CONFLICT,
            "Theme changed; reload before saving".into(),
        ));
    }
    Ok(Json(json!({"id":q.id,"revision":q.revision+1})))
}
async fn remove(
    State(s): State<AppState>,
    h: HeaderMap,
    Path(id): Path<Uuid>,
) -> ApiResult<Json<Value>> {
    origin(&s, &h)?;
    accounts::owner(&s, &h).await?;
    sqlx::query("DELETE FROM saved_themes WHERE id=$1")
        .bind(id)
        .execute(&s.pool)
        .await?;
    Ok(Json(json!({"ok":true})))
}
