//! Versioned, declarative site documents. No executable markup or repository writes.
use crate::*;
use axum::extract::Path;
use sqlx::Row;
use std::collections::HashSet;
#[derive(Deserialize, Serialize, Clone)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
struct Definition {
    schema_version: u8,
    id: String,
    name: String,
    description: String,
    footer: String,
    theme: Theme,
    navigation: Vec<Nav>,
    pages: Vec<Page>,
    templates: Vec<Template>,
    collections: Vec<Collection>,
}
#[derive(Deserialize, Serialize, Clone)]
#[serde(deny_unknown_fields)]
struct Theme {
    background: String,
    foreground: String,
    accent: String,
    surface: String,
    font: String,
    motion: String,
    #[serde(default = "top_navigation", rename = "navigationStyle")]
    navigation_style: String,
}
#[derive(Deserialize, Serialize, Clone)]
#[serde(deny_unknown_fields)]
struct Nav {
    label: String,
    path: String,
}
#[derive(Deserialize, Serialize, Clone)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
struct Page {
    id: String,
    path: String,
    title: String,
    description: String,
    template_id: String,
    blocks: Vec<Block>,
}
#[derive(Deserialize, Serialize, Clone)]
#[serde(deny_unknown_fields)]
struct Template {
    id: String,
    name: String,
    blocks: Vec<Block>,
}
#[derive(Deserialize, Serialize, Clone)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
struct Block {
    id: String,
    kind: String,
    title: String,
    text: String,
    href: String,
    #[serde(deserialize_with = "required_image")]
    image_url: Option<String>,
    collection_id: String,
    feature: String,
    layout: String,
}
#[derive(Deserialize, Serialize, Clone)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
struct Collection {
    id: String,
    name: String,
    path: String,
    description: String,
    template_id: String,
    fields: Vec<Field>,
    items: Vec<Item>,
}
#[derive(Deserialize, Serialize, Clone)]
#[serde(deny_unknown_fields)]
struct Field {
    id: String,
    label: String,
    r#type: String,
    required: bool,
}
#[derive(Deserialize, Serialize, Clone)]
#[serde(deny_unknown_fields)]
struct Item {
    id: String,
    title: String,
    summary: String,
    body: String,
    status: String,
    values: std::collections::BTreeMap<String, Value>,
}
fn top_navigation() -> String {
    "top".into()
}
fn required_image<'de, D: serde::Deserializer<'de>>(d: D) -> Result<Option<String>, D::Error> {
    Option::deserialize(d)
}
fn require(ok: bool, message: &str) -> ApiResult<()> {
    if ok { Ok(()) } else { Err(bad(message)) }
}
fn text(s: &str, min: usize, max: usize) -> bool {
    s.trim().chars().count() >= min && s.chars().count() <= max && !s.contains('\0')
}
fn path(p: &str) -> bool {
    p.len() <= 300
        && (p == "/"
            || p.strip_prefix('/')
                .is_some_and(|s| s.split('/').all(content::address)))
}
fn link(s: &str) -> bool {
    path(s)
        || url::Url::parse(s).is_ok_and(|u| {
            u.scheme() == "https"
                && u.has_host()
                && u.username().is_empty()
                && u.password().is_none()
                && !s.chars().any(|c| c.is_whitespace() || c.is_control())
                && s.len() <= 2000
        })
}
fn image(s: &str) -> bool {
    s.strip_prefix("/api/media/")
        .is_some_and(|id| Uuid::parse_str(id).is_ok_and(|u| u.to_string() == id))
}
fn unique<'a>(items: impl Iterator<Item = &'a str>) -> bool {
    let mut seen = HashSet::new();
    items.into_iter().all(|v| seen.insert(v))
}
fn reserved(p: &str) -> bool {
    let first = p.split('/').nth(1).unwrap_or("");
    [
        "api",
        "studio",
        "sites",
        "_access",
        "_releases",
        "_next",
        "memories",
    ]
    .contains(&first)
        || (first == "journal" && p != "/journal")
}
fn validate(value: Value) -> ApiResult<Definition> {
    require(
        serde_json::to_vec(&value)
            .map_err(|_| bad("Invalid site"))?
            .len()
            <= 900000,
        "Site documents must be under 900 KB",
    )?;
    let d: Definition = serde_json::from_value(value)
        .map_err(|_| bad("Invalid or unknown site definition field"))?;
    require(
        d.schema_version == 1
            && content::address(&d.id)
            && text(&d.name, 1, 100)
            && text(&d.description, 0, 500)
            && text(&d.footer, 0, 500),
        "Invalid site identity or text",
    )?;
    require(
        ["top", "sidebar", "minimal"].contains(&d.theme.navigation_style.as_str()),
        "Invalid navigation style",
    )?;
    for color in [
        &d.theme.background,
        &d.theme.foreground,
        &d.theme.accent,
        &d.theme.surface,
    ] {
        require(
            color.len() == 7
                && color.starts_with('#')
                && color[1..].bytes().all(|c| c.is_ascii_hexdigit()),
            "Use six-digit hex theme colors",
        )?;
    }
    require(
        ["serif", "sans"].contains(&d.theme.font.as_str())
            && ["full", "reduced"].contains(&d.theme.motion.as_str()),
        "Invalid theme setting",
    )?;
    require(
        d.navigation.len() <= 16
            && d.navigation
                .iter()
                .all(|n| text(&n.label, 1, 80) && link(&n.path)),
        "Invalid navigation",
    )?;
    require(
        !d.pages.is_empty()
            && d.pages.len() <= 50
            && d.templates.len() <= 30
            && d.collections.len() <= 30,
        "Site definition limits exceeded",
    )?;
    require(
        unique(d.pages.iter().map(|p| p.id.as_str()))
            && unique(d.templates.iter().map(|p| p.id.as_str()))
            && unique(d.collections.iter().map(|p| p.id.as_str())),
        "Duplicate IDs",
    )?;
    let paths: Vec<&str> = d
        .pages
        .iter()
        .map(|p| p.path.as_str())
        .chain(d.collections.iter().map(|c| c.path.as_str()))
        .collect();
    require(
        unique(paths.iter().copied())
            && paths.contains(&"/")
            && paths.iter().all(|p| path(p) && !reserved(p)),
        "Duplicate, reserved or invalid page paths; / is required",
    )?;
    let template = |id: &str| id.is_empty() || d.templates.iter().any(|t| t.id == id);
    for p in &d.pages {
        require(
            content::address(&p.id)
                && text(&p.title, 1, 180)
                && text(&p.description, 0, 500)
                && template(&p.template_id),
            "Invalid page or missing template",
        )?;
    }
    for t in &d.templates {
        require(
            content::address(&t.id) && text(&t.name, 1, 100) && !t.blocks.is_empty(),
            "Invalid template",
        )?;
    }
    for blocks in d
        .pages
        .iter()
        .map(|p| &p.blocks)
        .chain(d.templates.iter().map(|t| &t.blocks))
    {
        require(
            blocks.len() <= 50 && unique(blocks.iter().map(|b| b.id.as_str())),
            "Duplicate blocks or too many blocks",
        )?;
        for b in blocks {
            require(
                content::address(&b.id)
                    && [
                        "hero",
                        "markdown",
                        "image",
                        "links",
                        "collection",
                        "feature",
                    ]
                    .contains(&b.kind.as_str())
                    && text(&b.title, 0, 180)
                    && text(&b.text, 0, 100000)
                    && (b.href.is_empty() || link(&b.href))
                    && b.image_url.as_ref().is_none_or(|s| image(s))
                    && [
                        "home",
                        "journal",
                        "collections",
                        "observatory",
                        "palace",
                        "about",
                    ]
                    .contains(&b.feature.as_str())
                    && ["grid", "list"].contains(&b.layout.as_str()),
                "Invalid block",
            )?;
            require(
                b.collection_id.is_empty() || content::address(&b.collection_id),
                "Invalid collection reference",
            )?;
            require(
                b.kind != "image" || b.image_url.is_some(),
                "Image blocks need uploaded media",
            )?;
            require(
                b.kind != "collection" || d.collections.iter().any(|c| c.id == b.collection_id),
                "Missing collection",
            )?;
        }
    }
    for c in &d.collections {
        require(
            content::address(&c.id)
                && text(&c.name, 1, 100)
                && text(&c.description, 0, 500)
                && c.path != "/"
                && template(&c.template_id)
                && c.fields.len() <= 20
                && c.items.len() <= 500,
            "Invalid collection",
        )?;
        require(
            !paths.iter().any(|p| p.starts_with(&format!("{}/", c.path))),
            "A collection owns its child paths",
        )?;
        require(
            unique(c.fields.iter().map(|f| f.id.as_str()))
                && unique(c.items.iter().map(|i| i.id.as_str())),
            "Duplicate fields or items",
        )?;
        for f in &c.fields {
            require(
                content::address(&f.id)
                    && !["title", "summary", "body", "id"].contains(&f.id.as_str())
                    && text(&f.label, 1, 100)
                    && [
                        "text", "markdown", "number", "date", "url", "image", "boolean",
                    ]
                    .contains(&f.r#type.as_str()),
                "Invalid custom field",
            )?;
        }
        for i in &c.items {
            require(
                content::address(&i.id)
                    && text(&i.title, 1, 180)
                    && text(&i.summary, 0, 500)
                    && text(&i.body, 0, 100000)
                    && ["draft", "published"].contains(&i.status.as_str()),
                "Invalid collection item",
            )?;
            require(
                i.values.keys().all(|k| c.fields.iter().any(|f| f.id == *k)),
                "Unknown item field",
            )?;
            for f in &c.fields {
                let v = i.values.get(&f.id);
                if v.is_none() || v == Some(&json!("")) {
                    require(!f.required, "Missing required item field")?;
                    continue;
                }
                let v = v.unwrap();
                let valid = match f.r#type.as_str() {
                    "number" => v.is_number(),
                    "boolean" => v.is_boolean(),
                    "url" => v.as_str().is_some_and(link),
                    "image" => v.as_str().is_some_and(image),
                    "date" => v.as_str().is_some_and(|s| {
                        chrono::NaiveDate::parse_from_str(s, "%Y-%m-%d")
                            .is_ok_and(|d| d.to_string() == s)
                    }),
                    _ => v.as_str().is_some_and(|s| text(s, 0, 100000)),
                };
                require(valid, "Invalid custom field value")?;
            }
        }
    }
    Ok(d)
}
pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/api/sites", get(public_index))
        .route("/api/sites/{id}", get(public_site))
        .route("/api/admin/sites", get(index).post(create))
        .route(
            "/api/admin/sites/{id}",
            get(read).put(save).delete(delete_site),
        )
        .route("/api/admin/sites/{id}/publish", post(publish))
        .route("/api/admin/sites/{id}/unpublish", post(unpublish))
        .route("/api/admin/sites/{id}/preview", get(preview))
        .route("/api/admin/sites/{id}/versions", get(versions))
        .route("/api/admin/sites/{id}/restore", post(restore))
}
pub async fn seed(s: &AppState) -> ApiResult<()> {
    let value: Value =
        serde_json::from_str(include_str!("../default-site.json")).expect("bundled site");
    validate(value.clone())?;
    sqlx::query("INSERT INTO site_projects(id,draft,published,published_revision) VALUES('main',$1,$1,1) ON CONFLICT DO NOTHING").bind(&value).execute(&s.pool).await?;
    sqlx::query("INSERT INTO site_versions(site_id,revision,definition) SELECT id,revision,draft FROM site_projects WHERE id='main' ON CONFLICT DO NOTHING").execute(&s.pool).await?;
    Ok(())
}
fn record(r: sqlx::postgres::PgRow) -> Value {
    json!({"id":r.get::<String,_>("id"),"revision":r.get::<i64,_>("revision"),"publishedRevision":r.get::<Option<i64>,_>("published_revision"),"draft":r.get::<Value,_>("draft")})
}
async fn index(State(s): State<AppState>, h: HeaderMap) -> ApiResult<Json<Value>> {
    auth(&s, &h).await?;
    let rows =
        sqlx::query("SELECT id,revision,published_revision,draft FROM site_projects ORDER BY id")
            .fetch_all(&s.pool)
            .await?;
    Ok(Json(
        json!({"sites":rows.into_iter().map(record).collect::<Vec<_>>()}),
    ))
}
async fn public_index(State(s): State<AppState>) -> ApiResult<Json<Value>> {
    let rows=sqlx::query("SELECT id,published->>'name' AS name FROM site_projects WHERE published IS NOT NULL ORDER BY id").fetch_all(&s.pool).await?;
    Ok(Json(
        json!({"sites":rows.iter().map(|r|json!({"id":r.get::<String,_>("id"),"name":r.get::<String,_>("name")})).collect::<Vec<_>>()}),
    ))
}
async fn read(
    State(s): State<AppState>,
    h: HeaderMap,
    Path(id): Path<String>,
) -> ApiResult<Json<Value>> {
    auth(&s, &h).await?;
    let row =
        sqlx::query("SELECT id,revision,published_revision,draft FROM site_projects WHERE id=$1")
            .bind(id)
            .fetch_optional(&s.pool)
            .await?
            .ok_or_else(missing)?;
    Ok(Json(record(row)))
}
async fn public_site(State(s): State<AppState>, Path(id): Path<String>) -> ApiResult<Json<Value>> {
    let row=sqlx::query("SELECT published,published_revision FROM site_projects WHERE id=$1 AND published IS NOT NULL").bind(id).fetch_optional(&s.pool).await?.ok_or_else(missing)?;
    Ok(Json(
        json!({"site":row.get::<Value,_>("published"),"revision":row.get::<i64,_>("published_revision")}),
    ))
}
async fn preview(
    State(s): State<AppState>,
    h: HeaderMap,
    Path(id): Path<String>,
) -> ApiResult<Json<Value>> {
    auth(&s, &h).await?;
    let row = sqlx::query("SELECT draft,revision FROM site_projects WHERE id=$1")
        .bind(id)
        .fetch_optional(&s.pool)
        .await?
        .ok_or_else(missing)?;
    Ok(Json(
        json!({"site":row.get::<Value,_>("draft"),"revision":row.get::<i64,_>("revision")}),
    ))
}
async fn check_media(tx: &mut sqlx::PgConnection, d: &Definition) -> ApiResult<()> {
    let mut images: HashSet<&str> = d
        .pages
        .iter()
        .flat_map(|p| &p.blocks)
        .chain(d.templates.iter().flat_map(|t| &t.blocks))
        .filter_map(|b| b.image_url.as_deref())
        .collect();
    for c in &d.collections {
        for f in &c.fields {
            if f.r#type == "image" {
                for i in &c.items {
                    if let Some(v) = i
                        .values
                        .get(&f.id)
                        .and_then(Value::as_str)
                        .filter(|v| !v.is_empty())
                    {
                        images.insert(v);
                    }
                }
            }
        }
    }
    for image in images {
        let id = Uuid::parse_str(image.trim_start_matches("/api/media/"))
            .map_err(|_| bad("Invalid image"))?;
        let exists: bool = sqlx::query_scalar("SELECT EXISTS(SELECT 1 FROM media WHERE id=$1)")
            .bind(id)
            .fetch_one(&mut *tx)
            .await?;
        require(exists, "Upload images before attaching them")?;
    }
    Ok(())
}
async fn snapshot(
    tx: &mut sqlx::PgConnection,
    id: &str,
    revision: i64,
    value: &Value,
) -> ApiResult<()> {
    sqlx::query("INSERT INTO site_versions(site_id,revision,definition) VALUES($1,$2,$3)")
        .bind(id)
        .bind(revision)
        .bind(value)
        .execute(&mut *tx)
        .await?;
    sqlx::query("DELETE FROM site_versions WHERE site_id=$1 AND revision NOT IN (SELECT revision FROM site_versions WHERE site_id=$1 ORDER BY revision DESC LIMIT 50)").bind(id).execute(&mut *tx).await?;
    Ok(())
}
async fn create(
    State(s): State<AppState>,
    h: HeaderMap,
    ApiJson(value): ApiJson<Value>,
) -> ApiResult<Json<Value>> {
    origin(&s, &h)?;
    auth(&s, &h).await?;
    let d = validate(value.clone())?;
    let mut tx = s.pool.begin().await?;
    sqlx::query("SELECT pg_advisory_xact_lock(783127)")
        .execute(&mut *tx)
        .await?;
    let count: i64 = sqlx::query_scalar("SELECT count(*) FROM site_projects")
        .fetch_one(&mut *tx)
        .await?;
    require(count < 20, "At most 20 sites")?;
    check_media(&mut tx, &d).await?;
    let row=sqlx::query("INSERT INTO site_projects(id,draft) VALUES($1,$2) RETURNING id,draft,revision,published_revision").bind(&d.id).bind(&value).fetch_one(&mut *tx).await?;
    snapshot(&mut tx, &d.id, 1, &value).await?;
    tx.commit().await?;
    Ok(Json(record(row)))
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Save {
    revision: i64,
    definition: Value,
}
async fn save(
    State(s): State<AppState>,
    h: HeaderMap,
    Path(id): Path<String>,
    ApiJson(input): ApiJson<Save>,
) -> ApiResult<Json<Value>> {
    origin(&s, &h)?;
    auth(&s, &h).await?;
    let d = validate(input.definition.clone())?;
    require(id == d.id, "Site IDs cannot change")?;
    let mut tx = s.pool.begin().await?;
    check_media(&mut tx, &d).await?;
    let row=sqlx::query("UPDATE site_projects SET draft=$3,revision=revision+1,updated_at=now() WHERE id=$1 AND revision=$2 RETURNING id,draft,revision,published_revision").bind(&id).bind(input.revision).bind(&input.definition).fetch_optional(&mut *tx).await?.ok_or_else(||ApiError(StatusCode::CONFLICT,"Site changed; reload before saving".into()))?;
    snapshot(&mut tx, &id, row.get("revision"), &input.definition).await?;
    tx.commit().await?;
    Ok(Json(record(row)))
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Revision {
    revision: i64,
}
async fn publish(
    State(s): State<AppState>,
    h: HeaderMap,
    Path(id): Path<String>,
    ApiJson(input): ApiJson<Revision>,
) -> ApiResult<Json<Value>> {
    origin(&s, &h)?;
    auth(&s, &h).await?;
    let mut tx = s.pool.begin().await?;
    let row = sqlx::query("SELECT draft,revision FROM site_projects WHERE id=$1 FOR UPDATE")
        .bind(&id)
        .fetch_optional(&mut *tx)
        .await?
        .ok_or_else(missing)?;
    if row.get::<i64, _>("revision") != input.revision {
        return Err(ApiError(
            StatusCode::CONFLICT,
            "Draft changed; save and review again".into(),
        ));
    }
    let mut d = validate(row.get("draft"))?;
    check_media(&mut tx, &d).await?;
    for c in &mut d.collections {
        c.items.retain(|i| i.status == "published");
    }
    let public = serde_json::to_value(d).map_err(|_| bad("Invalid site"))?;
    sqlx::query("UPDATE site_projects SET published=$2,published_revision=revision WHERE id=$1")
        .bind(id)
        .bind(public)
        .execute(&mut *tx)
        .await?;
    tx.commit().await?;
    Ok(Json(json!({"publishedRevision":input.revision})))
}
async fn versions(
    State(s): State<AppState>,
    h: HeaderMap,
    Path(id): Path<String>,
) -> ApiResult<Json<Value>> {
    auth(&s, &h).await?;
    let rows = sqlx::query(
        "SELECT revision,created_at FROM site_versions WHERE site_id=$1 ORDER BY revision DESC",
    )
    .bind(id)
    .fetch_all(&s.pool)
    .await?;
    Ok(Json(
        json!({"versions":rows.iter().map(|r|json!({"revision":r.get::<i64,_>("revision"),"createdAt":r.get::<chrono::DateTime<chrono::Utc>,_>("created_at")})).collect::<Vec<_>>()}),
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
    Path(id): Path<String>,
    ApiJson(input): ApiJson<Restore>,
) -> ApiResult<Json<Value>> {
    origin(&s, &h)?;
    auth(&s, &h).await?;
    let value: Value =
        sqlx::query_scalar("SELECT definition FROM site_versions WHERE site_id=$1 AND revision=$2")
            .bind(&id)
            .bind(input.from_revision)
            .fetch_optional(&s.pool)
            .await?
            .ok_or_else(missing)?;
    save(
        State(s),
        h,
        Path(id),
        ApiJson(Save {
            revision: input.revision,
            definition: value,
        }),
    )
    .await
}

async fn unpublish(
    State(s): State<AppState>,
    h: HeaderMap,
    Path(id): Path<String>,
    ApiJson(input): ApiJson<Revision>,
) -> ApiResult<StatusCode> {
    origin(&s, &h)?;
    auth(&s, &h).await?;
    require(id != "main", "The primary website cannot be unpublished")?;
    let result=sqlx::query("UPDATE site_projects SET published=NULL,published_revision=NULL WHERE id=$1 AND revision=$2").bind(id).bind(input.revision).execute(&s.pool).await?;
    if result.rows_affected() == 0 {
        return Err(ApiError(
            StatusCode::CONFLICT,
            "Site changed; reload before unpublishing".into(),
        ));
    }
    Ok(StatusCode::NO_CONTENT)
}
async fn delete_site(
    State(s): State<AppState>,
    h: HeaderMap,
    Path(id): Path<String>,
    ApiQuery(input): ApiQuery<Revision>,
) -> ApiResult<StatusCode> {
    origin(&s, &h)?;
    auth(&s, &h).await?;
    require(id != "main", "The primary website cannot be deleted")?;
    let result =
        sqlx::query("DELETE FROM site_projects WHERE id=$1 AND revision=$2 AND published IS NULL")
            .bind(id)
            .bind(input.revision)
            .execute(&s.pool)
            .await?;
    if result.rows_affected() == 0 {
        return Err(ApiError(
            StatusCode::CONFLICT,
            "Unpublish and reload before deleting this site".into(),
        ));
    }
    Ok(StatusCode::NO_CONTENT)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn shared_site_contract_examples() {
        let original: Value = serde_json::from_str(include_str!("../default-site.json")).unwrap();
        let cases: Vec<Value> = serde_json::from_str(include_str!(
            "../../tests/fixtures/site-definition-cases.json"
        ))
        .unwrap();
        for case in cases {
            let mut site = original.clone();
            let path = case["path"].as_array().unwrap();
            if !path.is_empty() {
                let mut node = &mut site;
                for key in &path[..path.len() - 1] {
                    node = if let Some(k) = key.as_str() {
                        &mut node[k]
                    } else {
                        &mut node[key.as_u64().unwrap() as usize]
                    };
                }
                let key = path.last().unwrap().as_str().unwrap();
                if case["remove"] == true {
                    node.as_object_mut().unwrap().remove(key);
                } else {
                    node[key] = case["value"].clone();
                }
            }
            assert_eq!(
                validate(site).is_ok(),
                case["valid"].as_bool().unwrap(),
                "{}",
                case["name"]
            );
        }
    }
}
