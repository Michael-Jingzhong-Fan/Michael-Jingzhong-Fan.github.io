//! Project files reuse normal revisioned records, with a stricter filesystem-like contract.
use crate::*;
use axum::extract::Path;
use records::{Definition, Input, require};
pub const SYNTAXES: [&str; 10] = [
    "text",
    "javascript",
    "typescript",
    "json",
    "markdown",
    "html",
    "css",
    "python",
    "rust",
    "shell",
];
pub fn path(value: &str) -> bool {
    !value.is_empty()
        && value.chars().count() <= 200
        && !value
            .chars()
            .any(|c| c.is_control() || "\\:*?\"<>|".contains(c))
        && value.split('/').all(|s| {
            !s.is_empty() && s != "." && s != ".." && s.trim() == s && s.chars().count() <= 100
        })
}
pub fn definition(d: &Definition) -> ApiResult<()> {
    if d.project.unwrap_or(false) {
        require(
            d.game.is_none()
                && d.read == "workspace"
                && d.write == "editors"
                && d.scope == "all"
                && d.fields.len() == 2
                && d.fields
                    .iter()
                    .any(|f| f.id == "path" && f.r#type == "text" && f.required)
                && d.fields.iter().any(|f| {
                    f.id == "syntax"
                        && f.r#type == "select"
                        && f.required
                        && f.options.as_ref().is_some_and(|v| {
                            v.iter().map(String::as_str).collect::<Vec<_>>() == SYNTAXES
                        })
                }),
            "Project sources need private shared editor access and the standard path/syntax fields",
        )?;
    }
    Ok(())
}
pub fn validate(d: &Definition, i: &Input) -> ApiResult<()> {
    if d.project.unwrap_or(false) {
        let p = i
            .values
            .get("path")
            .and_then(Value::as_str)
            .ok_or_else(|| bad("Choose a file path"))?;
        require(
            path(p)
                && p.rsplit('/').next() == Some(i.title.as_str())
                && i.source_url.is_none()
                && i.catalog.is_none(),
            "Invalid project file path or filename",
        )?;
    }
    Ok(())
}
pub async fn unique_path(
    tx: &mut sqlx::Transaction<'_, sqlx::Postgres>,
    id: Uuid,
    d: &Definition,
    i: &Input,
    exclude: Option<Uuid>,
) -> ApiResult<()> {
    if !d.project.unwrap_or(false) {
        return Ok(());
    }
    let paths:Vec<String>=sqlx::query_scalar("SELECT document->'values'->>'path' FROM app_records WHERE resource_id=$1 AND ($2::uuid IS NULL OR id<>$2)").bind(id).bind(exclude).fetch_all(&mut **tx).await?;
    let path = i.values["path"].as_str().unwrap();
    if paths.iter().any(|p| {
        p == path || p.starts_with(&format!("{path}/")) || path.starts_with(&format!("{p}/"))
    }) {
        return Err(ApiError(
            StatusCode::CONFLICT,
            "A file or parent file already occupies this path".into(),
        ));
    }
    Ok(())
}
pub fn routes() -> Router<AppState> {
    Router::new().route("/api/sites/{site}/resources/{resource}/files", get(read))
}
async fn read(
    State(s): State<AppState>,
    h: HeaderMap,
    Path((site, id)): Path<(String, Uuid)>,
) -> ApiResult<Json<Value>> {
    let (mut tx, d, actor, _) = records::locked_source(&s, &h, &site, id, false).await?;
    require(d.project.unwrap_or(false), "Choose a project-file source")?;
    let revision: i64 = sqlx::query_scalar("SELECT revision FROM app_resources WHERE id=$1")
        .bind(id)
        .fetch_one(&mut *tx)
        .await?;
    let rows = sqlx::query(
        "SELECT * FROM app_records WHERE resource_id=$1 ORDER BY created_at,id LIMIT 201",
    )
    .bind(id)
    .fetch_all(&mut *tx)
    .await?;
    require(rows.len() <= 200, "A project supports at most 200 files")?;
    let result = json!({"resource":records::resource_json(id,&site,revision,&d),"records":rows.iter().map(|r|records::record_json(r,&d,actor.as_ref())).collect::<Vec<_>>(),"total":rows.len(),"canCreate":actor.as_ref().is_some_and(|a|records::writable(&d,a))});
    tx.commit().await?;
    Ok(Json(result))
}
