//! Document visibility is independent from persistence and workspace roles.
use crate::*;
use axum::{
    extract::{FromRequestParts, MatchedPath, Path, RawPathParams, Request},
    middleware::Next,
};
use sqlx::Row;
pub fn routes() -> Router<AppState> {
    Router::new().route("/api/admin/sites/{id}/sharing", get(read).put(update))
}
/// Resolve one document or a whole library with the same policy. A public link
/// grants reading the visible projection only. It never grants draft access.
async fn grants(
    s: &AppState,
    a: &accounts::Actor,
    id: Option<&str>,
) -> ApiResult<std::collections::HashMap<String, String>> {
    let rows = sqlx::query_as::<_, (String, Option<String>)>(
        "SELECT p.id,
                CASE WHEN $1='owner' OR d.owner_id=$2 THEN 'owner'
                     WHEN d.site_id IS NULL THEN $1 ELSE m.role END
         FROM site_projects p
         LEFT JOIN document_access d ON d.site_id=p.id
         LEFT JOIN document_members m ON m.site_id=p.id AND m.account_id=$2
         WHERE ($3::text IS NULL OR p.id=$3)
           AND (p.id <> 'studio-interface' OR $1='owner')",
    )
    .bind(&a.role)
    .bind(a.account_id)
    .bind(id)
    .fetch_all(&s.pool)
    .await?;
    Ok(rows
        .into_iter()
        .filter_map(|(id, role)| role.map(|role| (id, role)))
        .collect())
}
pub async fn library_grants(
    s: &AppState,
    a: &accounts::Actor,
) -> ApiResult<std::collections::HashMap<String, String>> {
    grants(s, a, None).await
}
pub async fn level(s: &AppState, a: &accounts::Actor, id: &str) -> ApiResult<Option<String>> {
    if a.role == "owner" {
        return Ok(Some("owner".into()));
    }
    Ok(grants(s, a, Some(id)).await?.remove(id))
}
pub async fn require(
    s: &AppState,
    h: &HeaderMap,
    id: &str,
    edit: bool,
) -> ApiResult<accounts::Actor> {
    let mut a = accounts::actor(s, h).await?;
    let role = level(s, &a, id).await?.ok_or_else(missing)?;
    if edit && role == "viewer" {
        return Err(ApiError(
            StatusCode::FORBIDDEN,
            "You have view-only access to this document".into(),
        ));
    }
    a.role = role;
    Ok(a)
}
pub async fn editor(s: &AppState, h: &HeaderMap, id: &str) -> ApiResult<accounts::Actor> {
    require(s, h, id, true).await
}
pub async fn allowed(s: &AppState, h: &HeaderMap, id: &str) -> ApiResult<bool> {
    let public: Option<String> =
        sqlx::query_scalar("SELECT visibility FROM document_access WHERE site_id=$1")
            .bind(id)
            .fetch_optional(&s.pool)
            .await?;
    if public.as_deref() == Some("public") {
        return Ok(true);
    }
    Ok(require(s, h, id, false).await.is_ok())
}
pub async fn guard(
    State(s): State<AppState>,
    req: Request,
    next: Next,
) -> Result<Response, ApiError> {
    let path = req
        .extensions()
        .get::<MatchedPath>()
        .map(|p| p.as_str())
        .unwrap_or(req.uri().path())
        .to_owned();
    if !path.starts_with("/api/admin/sites/") && !path.starts_with("/api/sites/") {
        return Ok(next.run(req).await);
    }
    let (mut parts, body) = req.into_parts();
    // Use the router's decoded parameters, just as each handler does. A raw URI
    // segment could otherwise bypass a document grant with percent encoding.
    let params = RawPathParams::from_request_parts(&mut parts, &s).await.ok();
    let id = params
        .as_ref()
        .and_then(|p| {
            p.iter()
                .find(|(name, _)| *name == "site")
                .or_else(|| p.iter().find(|(name, _)| *name == "id"))
                .map(|(_, value)| value.to_owned())
        })
        .unwrap_or_default();
    let req = Request::from_parts(parts, body);
    if let Some(tail) = path.strip_prefix("/api/admin/sites/") {
        let id = id.as_str();
        let managed: bool =
            sqlx::query_scalar("SELECT EXISTS(SELECT 1 FROM document_access WHERE site_id=$1)")
                .bind(id)
                .fetch_one(&s.pool)
                .await?;
        if managed {
            let parts: Vec<_> = tail.split('/').collect();
            // Application participation uses the component's own write policy. It does not edit the document definition.
            if parts.get(1) == Some(&"resources") && parts.len() > 3 {
                require(&s, req.headers(), id, false).await?;
            } else {
                require(
                    &s,
                    req.headers(),
                    id,
                    !["GET", "HEAD"].contains(&req.method().as_str())
                        && !path.ends_with("/presence"),
                )
                .await?;
            }
        }
    }
    if let Some(tail) = path.strip_prefix("/api/sites/") {
        let id = id.as_str();
        let managed: bool =
            sqlx::query_scalar("SELECT EXISTS(SELECT 1 FROM document_access WHERE site_id=$1)")
                .bind(id)
                .fetch_one(&s.pool)
                .await?;
        if managed && !allowed(&s, req.headers(), id).await? {
            if tail.contains('/') && accounts::actor(&s, req.headers()).await.is_err() {
                return Err(ApiError(
                    StatusCode::UNAUTHORIZED,
                    "Sign in to read this document".into(),
                ));
            }
            return Err(missing());
        }
    }
    Ok(next.run(req).await)
}
async fn read(
    State(s): State<AppState>,
    h: HeaderMap,
    Path(id): Path<String>,
) -> ApiResult<Json<Value>> {
    let a = require(&s, &h, &id, false).await?;
    let row = sqlx::query("SELECT visibility FROM document_access WHERE site_id=$1")
        .bind(&id)
        .fetch_optional(&s.pool)
        .await?;
    let members = if a.role == "owner" {
        sqlx::query("SELECT a.username,a.display_name,m.role FROM document_members m JOIN accounts a ON a.id=m.account_id WHERE m.site_id=$1 ORDER BY a.username").bind(&id).fetch_all(&s.pool).await?.iter().map(|r|json!({"username":r.get::<String,_>("username"),"name":r.get::<String,_>("display_name"),"role":r.get::<String,_>("role")})).collect::<Vec<_>>()
    } else {
        vec![]
    };
    Ok(Json(
        json!({"visibility":row.map(|r|r.get::<String,_>("visibility")).unwrap_or("restricted".into()),"role":a.role,"members":members}),
    ))
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Change {
    visibility: Option<String>,
    username: Option<String>,
    role: Option<String>,
}
async fn update(
    State(s): State<AppState>,
    h: HeaderMap,
    Path(id): Path<String>,
    ApiJson(q): ApiJson<Change>,
) -> ApiResult<Json<Value>> {
    origin(&s, &h)?;
    let a = require(&s, &h, &id, true).await?;
    if a.role != "owner" {
        return Err(ApiError(
            StatusCode::FORBIDDEN,
            "Only the document owner can change sharing".into(),
        ));
    }
    require_change(&q)?;
    if id == "studio-interface" || id == "main" {
        return Err(bad(
            "Built-in application documents are managed separately. Copy the Personal homepage template to create a shareable document.",
        ));
    }
    let mut tx = s.pool.begin().await?;
    sqlx::query("SELECT id FROM site_projects WHERE id=$1 FOR UPDATE")
        .bind(&id)
        .fetch_optional(&mut *tx)
        .await?
        .ok_or_else(missing)?;
    sqlx::query(
        "INSERT INTO document_access(site_id,owner_id) VALUES($1,$2) ON CONFLICT DO NOTHING",
    )
    .bind(&id)
    .bind(a.account_id)
    .execute(&mut *tx)
    .await?;
    if let Some(visibility) = q.visibility {
        sqlx::query("UPDATE document_access SET visibility=$2,updated_at=now() WHERE site_id=$1")
            .bind(&id)
            .bind(&visibility)
            .execute(&mut *tx)
            .await?;
        if visibility == "public" {
            crate::site_builder::sync_public(&mut tx, &id).await?;
        } else {
            sqlx::query(
                "UPDATE site_projects SET published=NULL,published_revision=NULL WHERE id=$1",
            )
            .bind(&id)
            .execute(&mut *tx)
            .await?;
        }
    }
    if let Some(username) = q.username {
        let account: Uuid = sqlx::query_scalar(
            "SELECT id FROM accounts WHERE username=$1 AND active AND role <> 'owner'",
        )
        .bind(username)
        .fetch_optional(&mut *tx)
        .await?
        .ok_or_else(|| {
            bad("Choose an active account. Workspace owners already have full access.")
        })?;
        if q.role.as_deref() == Some("remove") {
            sqlx::query("DELETE FROM document_members WHERE site_id=$1 AND account_id=$2")
                .bind(&id)
                .bind(account)
                .execute(&mut *tx)
                .await?;
        } else {
            sqlx::query("INSERT INTO document_members(site_id,account_id,role) VALUES($1,$2,$3) ON CONFLICT(site_id,account_id) DO UPDATE SET role=EXCLUDED.role").bind(&id).bind(account).bind(q.role.unwrap()).execute(&mut *tx).await?;
        }
    }
    tx.commit().await?;
    read(State(s), h, Path(id)).await
}
fn require_change(q: &Change) -> ApiResult<()> {
    if q.visibility.is_some() == q.username.is_some()
        || q.username.is_some() != q.role.is_some()
        || q.visibility
            .as_ref()
            .is_some_and(|v| !["public", "restricted"].contains(&v.as_str()))
        || q.username.as_ref().is_some_and(|v| v.len() > 40)
        || q.username.is_some()
            && !q
                .role
                .as_ref()
                .is_some_and(|v| ["viewer", "editor", "remove"].contains(&v.as_str()))
    {
        return Err(bad("Invalid sharing change"));
    }
    Ok(())
}

pub async fn asset_visible(s: &AppState, h: &HeaderMap, url: &str) -> ApiResult<bool> {
    let a = match accounts::actor(s, h).await {
        Ok(a) => a,
        Err(_) => return Ok(false),
    };
    if a.role == "owner" {
        return Ok(true);
    }
    let grants = library_grants(s, &a).await?;
    let sites = sqlx::query("SELECT id,draft FROM site_projects WHERE id=ANY($1) AND jsonb_path_exists(draft,'$.** ? (@ == $url)',jsonb_build_object('url',to_jsonb($2::text)))")
        .bind(grants.keys().collect::<Vec<_>>()).bind(url).fetch_all(&s.pool).await?;
    Ok(sites.iter().any(|row| {
        let viewer = grants[row.get::<&str, _>("id")] == "viewer";
        site_builder::has_asset(row.get("draft"), url, viewer)
    }))
}
