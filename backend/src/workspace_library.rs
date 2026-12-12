//! Personal organisation and resume locations. These never alter a published document.
use crate::*;
use axum::extract::Path;
use chrono::{DateTime, Utc};
use sqlx::Row;

pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/api/workspace/library", get(index))
        .route("/api/workspace/library/{id}/preferences", post(preferences))
        .route("/api/workspace/library/{id}/visit", post(visit))
}

async fn index(State(s): State<AppState>, h: HeaderMap) -> ApiResult<Json<Value>> {
    let actor = accounts::actor(&s, &h).await?;
    let grants = document_access::library_grants(&s, &actor).await?;
    let rows = sqlx::query("SELECT p.id,(SELECT visibility FROM document_access WHERE site_id=p.id) AS visibility,p.library_position,p.revision,p.published_revision,p.updated_at,p.draft->>'name' AS name,p.draft->>'description' AS description,jsonb_array_length(p.draft->'pages') AS page_count,COALESCE(w.starred,false) AS starred,COALESCE(w.folder,'') AS folder,COALESCE(w.archived,false) AS archived,w.opened_at,COALESCE((SELECT page->>'id' FROM jsonb_array_elements(p.draft->'pages') page WHERE page->>'id'=w.page_id LIMIT 1),(SELECT page->>'id' FROM jsonb_array_elements(p.draft->'pages') page WHERE page->>'path'='/' LIMIT 1)) AS resume_page_id,COALESCE(w.mode,'content') AS mode,COALESCE((SELECT page->>'path' FROM jsonb_array_elements(p.draft->'pages') page WHERE page->>'id'=w.page_id LIMIT 1),'/') AS page_path,(SELECT count(*) FROM app_resources r WHERE r.site_id=p.id) AS source_count FROM site_projects p LEFT JOIN workspace_library w ON w.site_id=p.id AND w.principal=$1 WHERE p.id=ANY($2) AND p.id NOT IN ('studio-interface','main') ORDER BY p.updated_at DESC,p.id")
        .bind(records::principal(&actor)).bind(grants.keys().collect::<Vec<_>>()).fetch_all(&s.pool).await?;
    Ok(Json(json!({"documents": rows.iter().map(|r| json!({
        "access":grants.get(r.get::<&str,_>("id")),
        "visibility":r.get::<Option<String>,_>("visibility"),"id":r.get::<String,_>("id"),"name":r.get::<String,_>("name"),
        "palacePosition":r.get::<i64,_>("library_position"),
        "description":r.get::<Option<String>,_>("description").unwrap_or_default(),
        "pageCount":r.get::<i32,_>("page_count"),"sourceCount":r.get::<i64,_>("source_count"),
        "revision":r.get::<i64,_>("revision"),"publishedRevision":r.get::<Option<i64>,_>("published_revision"),
        "updatedAt":r.get::<DateTime<Utc>,_>("updated_at"),"openedAt":r.get::<Option<DateTime<Utc>>,_>("opened_at"),
        "starred":r.get::<bool,_>("starred"),"folder":r.get::<String,_>("folder"),"archived":r.get::<bool,_>("archived"),
        "resume":{"pageId":r.get::<String,_>("resume_page_id"),"pagePath":r.get::<String,_>("page_path"),"mode":r.get::<String,_>("mode")}
    })).collect::<Vec<_>>()})))
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Preferences {
    starred: Option<bool>,
    folder: Option<String>,
    archived: Option<bool>,
}
async fn preferences(
    State(s): State<AppState>,
    h: HeaderMap,
    Path(id): Path<String>,
    ApiJson(input): ApiJson<Preferences>,
) -> ApiResult<Json<Value>> {
    origin(&s, &h)?;
    let actor = crate::document_access::require(&s, &h, &id, false).await?;
    let folder = input.folder.map(|v| v.trim().to_string());
    if folder
        .as_ref()
        .is_some_and(|v| v.chars().count() > 100 || v.chars().any(char::is_control))
    {
        return Err(bad("Folder names must contain at most 100 characters"));
    }
    let changed=sqlx::query("INSERT INTO workspace_library(principal,site_id,starred,folder,archived) SELECT $1,id,COALESCE($3,false),COALESCE($4,''),COALESCE($5,false) FROM site_projects WHERE id=$2 ON CONFLICT(principal,site_id) DO UPDATE SET starred=COALESCE($3,workspace_library.starred),folder=COALESCE($4,workspace_library.folder),archived=COALESCE($5,workspace_library.archived)")
        .bind(records::principal(&actor)).bind(id).bind(input.starred).bind(folder).bind(input.archived).execute(&s.pool).await?;
    if changed.rows_affected() == 0 {
        return Err(missing());
    }
    Ok(Json(json!({"ok":true})))
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
struct Visit {
    page_id: String,
    mode: String,
}
async fn visit(
    State(s): State<AppState>,
    h: HeaderMap,
    Path(id): Path<String>,
    ApiJson(input): ApiJson<Visit>,
) -> ApiResult<Json<Value>> {
    origin(&s, &h)?;
    let actor = crate::document_access::require(&s, &h, &id, false).await?;
    if !["content", "layout", "pages", "review", "advanced"].contains(&input.mode.as_str()) {
        return Err(bad("Unknown document view"));
    }
    let changed=sqlx::query("INSERT INTO workspace_library(principal,site_id,opened_at,page_id,mode) SELECT $1,id,now(),$3,$4 FROM site_projects WHERE id=$2 AND EXISTS(SELECT 1 FROM jsonb_array_elements(draft->'pages') page WHERE page->>'id'=$3) ON CONFLICT(principal,site_id) DO UPDATE SET opened_at=now(),page_id=EXCLUDED.page_id,mode=EXCLUDED.mode")
        .bind(records::principal(&actor)).bind(id).bind(input.page_id).bind(input.mode).execute(&s.pool).await?;
    if changed.rows_affected() == 0 {
        return Err(missing());
    }
    Ok(Json(json!({"ok":true})))
}
