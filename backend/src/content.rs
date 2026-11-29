use crate::*;
use axum::{
    extract::Path,
    routing::{get, put},
};
use sqlx::Row;
const ENTRY: &[&str] = &[
    "slug", "title", "excerpt", "date", "category", "tags", "art", "featured", "sample",
    "imageUrl", "status", "body", "revision",
];
const MEMORY: &[&str] = &[
    "id", "title", "subtitle", "note", "mark", "room", "category", "art", "sample", "imageUrl",
    "status", "revision",
];
pub fn kind(value: &str) -> ApiResult<()> {
    if matches!(value, "entries" | "keepsakes") {
        Ok(())
    } else {
        Err(missing())
    }
}
pub fn address(s: &str) -> bool {
    !s.is_empty()
        && s.len() <= 100
        && s.split('-').all(|p| {
            !p.is_empty()
                && p.bytes()
                    .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit())
        })
}
fn text(v: &Value, key: &str, min: usize, max: usize) -> ApiResult<String> {
    let s = v[key]
        .as_str()
        .ok_or_else(|| bad(&format!("{key} must be text")))?;
    if s.trim().chars().count() < min || s.chars().count() > max || s.contains('\0') {
        return Err(bad(&format!(
            "{key} must contain {min}–{max} characters without NUL"
        )));
    }
    Ok(s.trim().into())
}
pub fn validate(k: &str, mut data: Value) -> ApiResult<(String, Value, Option<i64>)> {
    kind(k)?;
    let fields = if k == "entries" { ENTRY } else { MEMORY };
    let object = data.as_object().ok_or_else(|| bad("Expected an object"))?;
    if object.keys().any(|key| !fields.contains(&key.as_str())) {
        return Err(bad("Unknown content field"));
    }
    let id_key = if k == "entries" { "slug" } else { "id" };
    let id = text(&data, id_key, 1, 100)?;
    if !address(&id) {
        return Err(bad(
            "Use lowercase letters, numbers and single hyphens for the address",
        ));
    }
    data[id_key] = json!(&id);
    data["title"] = json!(text(&data, "title", 1, 180)?);
    if !matches!(data["status"].as_str(), Some("draft" | "published")) {
        return Err(bad("Invalid publication status"));
    }
    if !matches!(
        data["art"].as_str(),
        Some("architecture" | "orbit" | "landscape" | "window")
    ) {
        return Err(bad("Invalid artwork"));
    }
    for flag in if k == "entries" {
        vec!["sample", "featured"]
    } else {
        vec!["sample"]
    } {
        if data.get(flag).is_some_and(|v| !v.is_boolean()) {
            return Err(bad("Flags must be booleans"));
        }
        if data.get(flag).is_none() {
            data[flag] = json!(false);
        }
    }
    let categories = if k == "entries" {
        &["Thoughts", "Life & memory", "Making things"][..]
    } else {
        &["Objects", "Words", "Places"][..]
    };
    if !categories.contains(&data["category"].as_str().unwrap_or("")) {
        return Err(bad("Invalid category for this content type"));
    }
    if k == "entries" {
        let date = text(&data, "date", 10, 10)?;
        let parsed = chrono::NaiveDate::parse_from_str(&date, "%Y-%m-%d")
            .map_err(|_| bad("Invalid calendar date"))?;
        if parsed.to_string() != date {
            return Err(bad("Use YYYY-MM-DD"));
        }
        data["date"] = json!(date);
        data["excerpt"] = json!(text(&data, "excerpt", 1, 500)?);
        data["body"] = json!(text(&data, "body", 1, 100000)?);
        let tags = data["tags"]
            .as_array()
            .ok_or_else(|| bad("Tags must be a list"))?;
        if tags.len() > 12
            || tags.iter().any(|v| {
                v.as_str().is_none_or(|s| {
                    s.trim().is_empty() || s.chars().count() > 40 || s.contains('\0')
                })
            })
        {
            return Err(bad("Use at most 12 tags of 1–40 characters"));
        }
        let mut normalized = Vec::new();
        for tag in tags {
            let tag = tag.as_str().unwrap().trim();
            if !normalized.contains(&tag) {
                normalized.push(tag);
            }
        }
        data["tags"] = json!(normalized);
        data["minutes"] = json!(
            data["body"]
                .as_str()
                .unwrap()
                .split_whitespace()
                .count()
                .div_ceil(200)
                .max(1)
        );
    } else {
        data["subtitle"] = json!(text(&data, "subtitle", 1, 300)?);
        data["note"] = json!(text(&data, "note", 1, 20000)?);
        data["mark"] = json!(text(&data, "mark", 1, 12)?);
        if !data["room"].as_i64().is_some_and(|n| (0..=2).contains(&n)) {
            return Err(bad("Room must be 0, 1 or 2"));
        }
    }
    if let Some(image) = data.get("imageUrl").filter(|v| !v.is_null()) {
        let id = image
            .as_str()
            .and_then(|s| s.strip_prefix("/api/media/"))
            .and_then(|s| Uuid::parse_str(s).ok())
            .ok_or_else(|| bad("Use an uploaded media URL"))?;
        data["imageUrl"] = json!(format!("/api/media/{id}"));
    } else {
        data["imageUrl"] = Value::Null;
    }
    let revision = match data.get("revision") {
        None => None,
        Some(v) => Some(
            v.as_i64()
                .filter(|n| *n > 0)
                .ok_or_else(|| bad("Revision must be a positive integer"))?,
        ),
    };
    data.as_object_mut().unwrap().remove("revision");
    Ok((id, data, revision))
}
fn document(row: &sqlx::postgres::PgRow, summary: bool) -> Value {
    let mut data: Value = row.get("data");
    data["revision"] = json!(row.get::<i64, _>("revision"));
    data["updatedAt"] = json!(row.get::<chrono::DateTime<chrono::Utc>, _>("updated_at"));
    if summary {
        data.as_object_mut().unwrap().remove("body");
    }
    data
}
pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/api/admin/export", get(export))
        .route("/api/admin/import", post(import))
        .route("/api/admin/{kind}", get(admin_list).post(create))
        .route("/api/admin/{kind}/{id}", put(update).delete(delete))
        .route("/api/{kind}", get(list))
        .route("/api/{kind}/{id}", get(detail))
}
#[derive(Deserialize, Default)]
#[serde(deny_unknown_fields)]
struct Search {
    q: Option<String>,
    category: Option<String>,
    limit: Option<i64>,
    offset: Option<i64>,
}
async fn list(
    State(s): State<AppState>,
    Path(k): Path<String>,
    ApiQuery(q): ApiQuery<Search>,
) -> ApiResult<Json<Value>> {
    kind(&k)?;
    let limit = q.limit.unwrap_or(60);
    let offset = q.offset.unwrap_or(0);
    let query = q.q.unwrap_or_default();
    let category = q.category.unwrap_or_default();
    if !(1..=60).contains(&limit)
        || !(0..=100000).contains(&offset)
        || query.chars().count() > 120
        || query.contains('\0')
    {
        return Err(bad("Invalid search or pagination"));
    }
    let cats = if k == "entries" {
        &["Thoughts", "Life & memory", "Making things"][..]
    } else {
        &["Objects", "Words", "Places"][..]
    };
    if !category.is_empty() && !cats.contains(&category.as_str()) {
        return Err(bad("Invalid category"));
    }
    let mut tx = s.pool.begin().await?;
    sqlx::query("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY")
        .execute(&mut *tx)
        .await?;
    let filter = "kind=$1 AND data->>'status'='published' AND ($2='' OR to_tsvector('english',coalesce(data->>'title','')||' '||coalesce(data->>'excerpt','')||' '||coalesce(data->>'body','')||' '||coalesce(data->>'note','')) @@ websearch_to_tsquery('english',$2)) AND ($3='' OR data->>'category'=$3)";
    let total: i64 = sqlx::query_scalar(&format!("SELECT count(*) FROM documents WHERE {filter}"))
        .bind(&k)
        .bind(&query)
        .bind(&category)
        .fetch_one(&mut *tx)
        .await?;
    let rows=sqlx::query(&format!("SELECT data,revision,updated_at FROM documents WHERE {filter} ORDER BY data->>'date' DESC NULLS LAST,id LIMIT $4 OFFSET $5")).bind(&k).bind(&query).bind(&category).bind(limit).bind(offset).fetch_all(&mut *tx).await?;
    tx.commit().await?;
    Ok(Json(
        json!({k:rows.iter().map(|r|document(r,true)).collect::<Vec<_>>(),"total":total}),
    ))
}
async fn detail(
    State(s): State<AppState>,
    Path((k, id)): Path<(String, String)>,
) -> ApiResult<Json<Value>> {
    kind(&k)?;
    if !address(&id) {
        return Err(missing());
    }
    let row=sqlx::query("SELECT data,revision,updated_at FROM documents WHERE kind=$1 AND id=$2 AND data->>'status'='published'").bind(k).bind(id).fetch_optional(&s.pool).await?.ok_or_else(missing)?;
    Ok(Json(document(&row, false)))
}
async fn admin_list(
    State(s): State<AppState>,
    h: HeaderMap,
    Path(k): Path<String>,
) -> ApiResult<Json<Value>> {
    auth(&s, &h).await?;
    kind(&k)?;
    let rows=sqlx::query("SELECT data,revision,updated_at FROM documents WHERE kind=$1 ORDER BY updated_at DESC,id LIMIT 1000").bind(&k).fetch_all(&s.pool).await?;
    Ok(Json(
        json!({k:rows.iter().map(|r|document(r,false)).collect::<Vec<_>>()}),
    ))
}
async fn check_image(c: &mut sqlx::PgConnection, data: &Value) -> ApiResult<()> {
    if let Some(id) = data["imageUrl"].as_str() {
        let id = Uuid::parse_str(id.trim_start_matches("/api/media/"))
            .map_err(|_| bad("Invalid image"))?;
        let exists: bool = sqlx::query_scalar("SELECT EXISTS(SELECT 1 FROM media WHERE id=$1)")
            .bind(id)
            .fetch_one(c)
            .await?;
        if !exists {
            return Err(bad("Upload the image before attaching it"));
        }
    }
    Ok(())
}
async fn create(
    State(s): State<AppState>,
    h: HeaderMap,
    Path(k): Path<String>,
    ApiJson(data): ApiJson<Value>,
) -> ApiResult<Json<Value>> {
    origin(&s, &h)?;
    auth(&s, &h).await?;
    let (id, data, revision) = validate(&k, data)?;
    if revision.is_some() {
        return Err(bad("New items must not supply a revision"));
    }
    let mut tx = s.pool.begin().await?;
    check_image(&mut tx, &data).await?;
    let row = sqlx::query(
        "INSERT INTO documents(kind,id,data) VALUES($1,$2,$3) RETURNING data,revision,updated_at",
    )
    .bind(k)
    .bind(id)
    .bind(data)
    .fetch_one(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Json(document(&row, false)))
}
async fn update(
    State(s): State<AppState>,
    h: HeaderMap,
    Path((k, id)): Path<(String, String)>,
    ApiJson(data): ApiJson<Value>,
) -> ApiResult<Json<Value>> {
    origin(&s, &h)?;
    auth(&s, &h).await?;
    let (address, data, rev) = validate(&k, data)?;
    if address != id {
        return Err(bad("Addresses cannot change"));
    }
    let rev = rev.ok_or_else(|| bad("Supply the current revision"))?;
    let mut tx = s.pool.begin().await?;
    check_image(&mut tx, &data).await?;
    let row=sqlx::query("UPDATE documents SET data=$3,revision=revision+1,updated_at=clock_timestamp() WHERE kind=$1 AND id=$2 AND revision=$4 RETURNING data,revision,updated_at").bind(k).bind(id).bind(data).bind(rev).fetch_optional(&mut *tx).await?.ok_or_else(||ApiError(StatusCode::CONFLICT,"This item changed; reload before saving".into()))?;
    tx.commit().await?;
    Ok(Json(document(&row, false)))
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Revision {
    revision: i64,
}
async fn delete(
    State(s): State<AppState>,
    h: HeaderMap,
    Path((k, id)): Path<(String, String)>,
    ApiQuery(q): ApiQuery<Revision>,
) -> ApiResult<StatusCode> {
    origin(&s, &h)?;
    auth(&s, &h).await?;
    kind(&k)?;
    if q.revision < 1 {
        return Err(bad("Invalid revision"));
    }
    let result = sqlx::query("DELETE FROM documents WHERE kind=$1 AND id=$2 AND revision=$3")
        .bind(k)
        .bind(id)
        .bind(q.revision)
        .execute(&s.pool)
        .await?;
    if result.rows_affected() == 0 {
        return Err(ApiError(
            StatusCode::CONFLICT,
            "This item changed; reload first".into(),
        ));
    }
    Ok(StatusCode::NO_CONTENT)
}
async fn export(State(s): State<AppState>, h: HeaderMap) -> ApiResult<Json<Value>> {
    auth(&s, &h).await?;
    let rows = sqlx::query("SELECT kind,data FROM documents ORDER BY kind,id")
        .fetch_all(&s.pool)
        .await?;
    let mut data = json!({"version":1,"entries":[],"keepsakes":[]});
    for row in rows {
        data[row.get::<String, _>("kind")]
            .as_array_mut()
            .unwrap()
            .push({
                let mut value: Value = row.get("data");
                value.as_object_mut().unwrap().remove("minutes");
                value
            });
    }
    Ok(Json(data))
}
async fn import(
    State(s): State<AppState>,
    h: HeaderMap,
    ApiJson(data): ApiJson<Value>,
) -> ApiResult<Json<Value>> {
    origin(&s, &h)?;
    auth(&s, &h).await?;
    if data["version"] != 1 {
        return Err(bad("Unsupported export version"));
    }
    let mut items = vec![];
    for k in ["entries", "keepsakes"] {
        for item in data[k]
            .as_array()
            .ok_or_else(|| bad("Expected content lists"))?
        {
            let (id, value, _) = validate(k, item.clone())?;
            items.push((k, id, value));
        }
    }
    if items.len() > 1000 {
        return Err(bad("Import at most 1000 items"));
    }
    let mut tx = s.pool.begin().await?;
    for (k, id, data) in &items {
        check_image(&mut tx, data).await?;
        sqlx::query("INSERT INTO documents(kind,id,data) VALUES($1,$2,$3)")
            .bind(k)
            .bind(id)
            .bind(data)
            .execute(&mut *tx)
            .await?;
    }
    tx.commit().await?;
    Ok(Json(json!({"imported":items.len()})))
}
pub async fn seed(s: &AppState) -> ApiResult<()> {
    let mut tx = s.pool.begin().await?;
    sqlx::query("SELECT pg_advisory_xact_lock(783125)")
        .execute(&mut *tx)
        .await?;
    let exists: bool =
        sqlx::query_scalar("SELECT EXISTS(SELECT 1 FROM settings WHERE key='seed-v1')")
            .fetch_one(&mut *tx)
            .await?;
    if !exists {
        let seed: Value = serde_json::from_str(include_str!("../seed.json")).expect("seed JSON");
        for k in ["entries", "keepsakes"] {
            for item in seed[k].as_array().unwrap() {
                let (id, data, _) = validate(k, item.clone())?;
                sqlx::query(
                    "INSERT INTO documents(kind,id,data) VALUES($1,$2,$3) ON CONFLICT DO NOTHING",
                )
                .bind(k)
                .bind(id)
                .bind(data)
                .execute(&mut *tx)
                .await?;
            }
        }
        sqlx::query("INSERT INTO settings(key,value) VALUES('seed-v1','done')")
            .execute(&mut *tx)
            .await?;
    }
    tx.commit().await?;
    Ok(())
}
