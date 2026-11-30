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
    #[serde(default)]
    frame: Frame,
    id: String,
    path: String,
    title: String,
    description: String,
    template_id: String,
    blocks: Vec<Block>,
}
#[derive(Deserialize, Serialize, Clone)]
#[serde(default, deny_unknown_fields, rename_all = "camelCase")]
struct Frame {
    navigation_style: String,
    composition: String,
}
impl Default for Frame {
    fn default() -> Self {
        Self {
            navigation_style: "inherit".into(),
            composition: "inherit".into(),
        }
    }
}
#[derive(Deserialize, Serialize, Clone)]
#[serde(deny_unknown_fields)]
struct Template {
    #[serde(default = "inherit_navigation", rename = "navigationStyle")]
    navigation_style: String,
    #[serde(default = "stack_composition")]
    composition: String,
    #[serde(default)]
    navigation: Vec<Nav>,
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
    #[serde(default)]
    settings: Settings,
    #[serde(default)]
    children: Vec<Block>,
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
#[derive(Default, Deserialize, Serialize, Clone)]
#[serde(default, deny_unknown_fields, rename_all = "camelCase")]
struct Settings {
    #[serde(skip_serializing_if = "Option::is_none")]
    navigation_edge: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    navigation_mode: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    navigation_sticky: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    navigation_links: Option<Vec<Nav>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    columns: Option<u8>,
    #[serde(skip_serializing_if = "Option::is_none")]
    ratio: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    gap: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    width: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    video_url: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    call_room: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    checkout_url: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    amount: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    currency: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    column_headers: Option<Vec<String>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    cells: Option<Vec<Vec<String>>>,
}
fn inherit_navigation() -> String {
    "inherit".into()
}
fn stack_composition() -> String {
    "stack".into()
}
fn video(s: &str) -> bool {
    s.strip_prefix("/api/assets/")
        .is_some_and(|id| Uuid::parse_str(id).is_ok_and(|u| u.to_string() == id))
}
fn checkout(s: &str) -> bool {
    link(s)
        && url::Url::parse(s).is_ok_and(|u| {
            u.host_str().is_some_and(|host| {
                [
                    "buy.stripe.com",
                    "checkout.stripe.com",
                    "paypal.me",
                    "ko-fi.com",
                    "payhip.com",
                    "gumroad.com",
                ]
                .iter()
                .any(|allowed| host == *allowed || host.ends_with(&format!(".{allowed}")))
            })
        })
}
fn flatten<'a>(blocks: &'a [Block], depth: usize, out: &mut Vec<&'a Block>) -> ApiResult<()> {
    require(
        depth <= 6 && blocks.len() <= 50,
        "At most six layout levels and 50 blocks per region",
    )?;
    for b in blocks {
        out.push(b);
        require(out.len() <= 300, "At most 300 nested modules")?;
        flatten(&b.children, depth + 1, out)?;
    }
    Ok(())
}
fn settings(b: &Block) -> ApiResult<()> {
    let s = &b.settings;
    require(
        s.navigation_edge
            .as_deref()
            .is_none_or(|v| ["flow", "top", "left", "right", "bottom"].contains(&v))
            && s.navigation_mode
                .as_deref()
                .is_none_or(|v| ["expanded", "collapsible"].contains(&v))
            && s.navigation_links.as_ref().is_none_or(|links| {
                links.len() <= 16 && links.iter().all(|n| text(&n.label, 1, 80) && link(&n.path))
            }),
        "Invalid navigation dock",
    )?;
    require(
        s.ratio
            .as_deref()
            .is_none_or(|v| ["even", "sidebar-left", "sidebar-right"].contains(&v)),
        "Invalid column proportions",
    )?;
    require(
        s.columns.is_none_or(|v| (2..=3).contains(&v))
            && s.gap
                .as_deref()
                .is_none_or(|v| ["small", "medium", "large"].contains(&v))
            && s.width
                .as_deref()
                .is_none_or(|v| ["wide", "reading"].contains(&v)),
        "Invalid layout settings",
    )?;
    require(
        s.video_url.as_deref().is_none_or(video)
            && s.call_room
                .as_deref()
                .is_none_or(|v| v.len() >= 8 && content::address(v))
            && s.checkout_url.as_deref().is_none_or(checkout)
            && s.amount
                .is_none_or(|v| v.is_finite() && (0.0..=1_000_000_000.0).contains(&v))
            && s.currency
                .as_deref()
                .is_none_or(|v| v.len() == 3 && v.bytes().all(|c| c.is_ascii_uppercase())),
        "Invalid module connection settings",
    )?;
    require(
        s.column_headers
            .as_ref()
            .is_none_or(|v| !v.is_empty() && v.len() <= 12 && v.iter().all(|s| text(s, 1, 80)))
            && s.cells.as_ref().is_none_or(|rows| {
                rows.len() <= 200
                    && rows
                        .iter()
                        .all(|r| r.len() <= 12 && r.iter().all(|c| text(c, 0, 1000)))
            }),
        "Spreadsheet limits exceeded",
    )?;
    require(
        b.kind != "video" || s.video_url.is_some(),
        "Upload a video before saving the player",
    )?;
    require(
        b.kind != "call" || s.call_room.is_some(),
        "Choose a meeting room ID",
    )?;
    require(
        b.kind != "product" || s.checkout_url.is_some(),
        "Configure a hosted checkout URL",
    )?;
    if b.kind == "spreadsheet" {
        require(
            s.column_headers.is_some()
                && s.cells.is_some()
                && s.cells
                    .as_ref()
                    .unwrap()
                    .iter()
                    .all(|row| row.len() == s.column_headers.as_ref().unwrap().len()),
            "Spreadsheet rows must match its headers",
        )?;
    }
    require(
        b.kind == "layout" || b.children.is_empty(),
        "Only layout modules can contain children",
    )?;
    Ok(())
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
        [
            "top",
            "sidebar",
            "sidebar-right",
            "bottom",
            "minimal",
            "none",
        ]
        .contains(&d.theme.navigation_style.as_str()),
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
                && template(&p.template_id)
                && [
                    "inherit",
                    "top",
                    "sidebar",
                    "sidebar-right",
                    "bottom",
                    "minimal",
                    "none",
                ]
                .contains(&p.frame.navigation_style.as_str())
                && ["inherit", "stack", "magazine", "dashboard"]
                    .contains(&p.frame.composition.as_str()),
            "Invalid page or missing template",
        )?;
    }
    for t in &d.templates {
        require(
            content::address(&t.id)
                && text(&t.name, 1, 100)
                && [
                    "inherit",
                    "top",
                    "sidebar",
                    "sidebar-right",
                    "bottom",
                    "minimal",
                    "none",
                ]
                .contains(&t.navigation_style.as_str())
                && ["stack", "magazine", "dashboard"].contains(&t.composition.as_str())
                && t.navigation.len() <= 16
                && t.navigation
                    .iter()
                    .all(|n| text(&n.label, 1, 80) && link(&n.path)),
            "Invalid template",
        )?;
    }
    for blocks in d
        .pages
        .iter()
        .map(|p| &p.blocks)
        .chain(d.templates.iter().map(|t| &t.blocks))
    {
        let mut flat = Vec::new();
        flatten(blocks, 0, &mut flat)?;
        require(
            unique(flat.iter().map(|b| b.id.as_str())),
            "Duplicate blocks or too many blocks",
        )?;
        for b in flat {
            settings(b)?;
            require(
                content::address(&b.id)
                    && [
                        "hero",
                        "markdown",
                        "image",
                        "links",
                        "collection",
                        "feature",
                        "layout",
                        "video",
                        "spreadsheet",
                        "call",
                        "product",
                        "navigation",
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
                        "text", "markdown", "number", "date", "url", "image", "video", "boolean",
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
                    "video" => v.as_str().is_some_and(video),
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
        .route(
            "/api/admin/sites/{id}/collaboration",
            get(collaboration).post(collaborate),
        )
        .route("/api/admin/sites/{id}/presence", post(presence))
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
    let raw: Value = r.get("draft");
    let draft = serde_json::from_value::<Definition>(raw.clone())
        .and_then(serde_json::to_value)
        .unwrap_or(raw);
    json!({"id":r.get::<String,_>("id"),"revision":r.get::<i64,_>("revision"),"publishedRevision":r.get::<Option<i64>,_>("published_revision"),"draft":draft})
}

async fn index(State(s): State<AppState>, h: HeaderMap) -> ApiResult<Json<Value>> {
    accounts::actor(&s, &h).await?;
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
    accounts::actor(&s, &h).await?;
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
    accounts::actor(&s, &h).await?;
    let row = sqlx::query("SELECT draft,revision FROM site_projects WHERE id=$1")
        .bind(id)
        .fetch_optional(&s.pool)
        .await?
        .ok_or_else(missing)?;
    Ok(Json(
        json!({"site":row.get::<Value,_>("draft"),"revision":row.get::<i64,_>("revision")}),
    ))
}
pub async fn public_reference(pool: &PgPool, url: &str) -> ApiResult<bool> {
    let query = "SELECT EXISTS(SELECT 1 FROM site_projects WHERE published IS NOT NULL AND jsonb_path_exists(published, '$.** ? (@ == $url)', jsonb_build_object('url', to_jsonb($1::text))))";
    Ok(sqlx::query_scalar(query).bind(url).fetch_one(pool).await?)
}
async fn check_media(
    tx: &mut sqlx::PgConnection,
    d: &Definition,
    actor: &accounts::Actor,
) -> ApiResult<()> {
    let mut flat = Vec::new();
    for blocks in d
        .pages
        .iter()
        .map(|p| &p.blocks)
        .chain(d.templates.iter().map(|t| &t.blocks))
    {
        flatten(blocks, 0, &mut flat)?;
    }
    let mut images: HashSet<&str> = flat.iter().filter_map(|b| b.image_url.as_deref()).collect();
    let mut videos: HashSet<&str> = flat
        .iter()
        .filter_map(|b| b.settings.video_url.as_deref())
        .collect();
    for c in &d.collections {
        for f in &c.fields {
            for i in &c.items {
                if let Some(v) = i
                    .values
                    .get(&f.id)
                    .and_then(Value::as_str)
                    .filter(|v| !v.is_empty())
                {
                    if f.r#type == "image" {
                        images.insert(v);
                    }
                    if f.r#type == "video" {
                        videos.insert(v);
                    }
                }
            }
        }
    }
    for (urls, table) in [(images, "media"), (videos, "video_assets")] {
        for url in urls {
            let id = Uuid::parse_str(url.rsplit('/').next().unwrap())
                .map_err(|_| bad("Invalid media reference"))?;
            let scope: Option<String> =
                sqlx::query_scalar(&format!("SELECT site_id FROM {table} WHERE id=$1"))
                    .bind(id)
                    .fetch_optional(&mut *tx)
                    .await?
                    .ok_or_else(|| bad("Upload media before attaching it"))?;
            if actor.role == "owner" {
                if scope.is_none() {
                    sqlx::query(&format!(
                        "UPDATE {table} SET site_id=$2 WHERE id=$1 AND site_id IS NULL"
                    ))
                    .bind(id)
                    .bind(&d.id)
                    .execute(&mut *tx)
                    .await?;
                }
            } else if scope.is_none() {
                let public:bool=sqlx::query_scalar("SELECT EXISTS(SELECT 1 FROM site_projects WHERE published IS NOT NULL AND jsonb_path_exists(published, '$.** ? (@ == $url)', jsonb_build_object('url', to_jsonb($1::text))))").bind(url).fetch_one(&mut *tx).await?;
                require(
                    public,
                    "This private owner upload is not shared with collaborators",
                )?;
            }
        }
    }
    Ok(())
}
async fn snapshot(
    tx: &mut sqlx::PgConnection,
    id: &str,
    revision: i64,
    value: &Value,
    author: Option<Uuid>,
) -> ApiResult<()> {
    sqlx::query(
        "INSERT INTO site_versions(site_id,revision,definition,author_id) VALUES($1,$2,$3,$4)",
    )
    .bind(id)
    .bind(revision)
    .bind(value)
    .bind(author)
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
    let actor = accounts::owner(&s, &h).await?;
    let d = validate(value.clone())?;
    let mut tx = s.pool.begin().await?;
    sqlx::query("SELECT pg_advisory_xact_lock(783127)")
        .execute(&mut *tx)
        .await?;
    let count: i64 = sqlx::query_scalar("SELECT count(*) FROM site_projects")
        .fetch_one(&mut *tx)
        .await?;
    require(count < 20, "At most 20 sites")?;

    let row=sqlx::query("INSERT INTO site_projects(id,draft) VALUES($1,$2) RETURNING id,draft,revision,published_revision").bind(&d.id).bind(&value).fetch_one(&mut *tx).await?;
    check_media(&mut tx, &d, &actor).await?;
    snapshot(&mut tx, &d.id, 1, &value, actor.account_id).await?;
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
    let actor = accounts::editor(&s, &h).await?;
    let d = validate(input.definition.clone())?;
    require(id == d.id, "Site IDs cannot change")?;
    let mut tx = s.pool.begin().await?;
    check_media(&mut tx, &d, &actor).await?;
    let row=sqlx::query("UPDATE site_projects SET draft=$3,revision=revision+1,updated_at=now() WHERE id=$1 AND revision=$2 RETURNING id,draft,revision,published_revision").bind(&id).bind(input.revision).bind(&input.definition).fetch_optional(&mut *tx).await?.ok_or_else(||ApiError(StatusCode::CONFLICT,"Site changed; reload before saving".into()))?;
    snapshot(
        &mut tx,
        &id,
        row.get("revision"),
        &input.definition,
        actor.account_id,
    )
    .await?;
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
    let actor = accounts::owner(&s, &h).await?;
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
    check_media(&mut tx, &d, &actor).await?;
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
    accounts::actor(&s, &h).await?;
    let rows = sqlx::query(
        "SELECT site_versions.revision,site_versions.created_at,coalesce(accounts.display_name,'Owner') AS author FROM site_versions LEFT JOIN accounts ON accounts.id=site_versions.author_id WHERE site_id=$1 ORDER BY site_versions.revision DESC",
    )
    .bind(id)
    .fetch_all(&s.pool)
    .await?;
    Ok(Json(
        json!({"versions":rows.iter().map(|r|json!({"revision":r.get::<i64,_>("revision"),"createdAt":r.get::<chrono::DateTime<chrono::Utc>,_>("created_at"),"author":r.get::<String,_>("author")})).collect::<Vec<_>>()}),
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
    accounts::editor(&s, &h).await?;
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

// Shared drafts use serializable property patches. Stable-ID/array guards prevent misapplied edits.
#[derive(Deserialize, Clone, PartialEq, Eq, Hash)]
#[serde(untagged)]
enum Segment {
    Key(String),
    Index(usize),
}
fn locate<'a>(value: &'a Value, path: &[Segment]) -> Option<&'a Value> {
    let mut node = value;
    for segment in path {
        node = match segment {
            Segment::Key(k) => node.as_object()?.get(k)?,
            Segment::Index(i) => node.as_array()?.get(*i)?,
        };
    }
    Some(node)
}
fn locate_mut<'a>(value: &'a mut Value, path: &[Segment]) -> Option<&'a mut Value> {
    let mut node = value;
    for segment in path {
        node = match segment {
            Segment::Key(k) => node.as_object_mut()?.get_mut(k)?,
            Segment::Index(i) => node.as_array_mut()?.get_mut(*i)?,
        };
    }
    Some(node)
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Guard {
    path: Vec<Segment>,
    mode: String,
    value: Value,
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Edit {
    path: Vec<Segment>,
    before: Value,
    after: Value,
    existed: bool,
    remove: bool,
    guards: Vec<Guard>,
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Edits {
    revision: i64,
    edits: Vec<Edit>,
}
fn patch(mut current: Value, input: &Edits) -> ApiResult<Value> {
    require(
        input.revision > 0 && !input.edits.is_empty() && input.edits.len() <= 200,
        "Use 1–200 property edits; larger replacements need a manual save",
    )?;
    let conflict = || {
        ApiError(StatusCode::CONFLICT,"A collaborator changed a field or region you are editing. Your local changes were not saved; reload or export them before reconciling.".into())
    };
    let mut paths = HashSet::new();
    for op in &input.edits {
        require(
            !op.path.is_empty()
                && op.path.len() <= 30
                && op.guards.len() <= 30
                && paths.insert(op.path.clone()),
            "Invalid or duplicate edit path",
        )?;
        require(
            matches!(op.path.first(),Some(Segment::Key(k)) if ["name","description","footer","theme","navigation","pages","templates","collections"].contains(&k.as_str())),
            "Site identity cannot be edited",
        )?;
        let mut prefix = Vec::new();
        for segment in &op.path {
            if let Segment::Index(index) = segment {
                require(
                    op.guards
                        .iter()
                        .any(|g| g.path == prefix && g.mode == "length"),
                    "Array edits need a length guard",
                )?;
                let mut identity = prefix.clone();
                identity.push(Segment::Index(*index));
                if locate(&current, &identity)
                    .and_then(Value::as_object)
                    .and_then(|o| o.get("id"))
                    .and_then(Value::as_str)
                    .is_some()
                {
                    identity.push(Segment::Key("id".into()));
                }
                require(
                    op.guards
                        .iter()
                        .any(|g| g.path == identity && g.mode == "value"),
                    "Array edits need a region identity guard",
                )?;
            }
            prefix.push(segment.clone());
        }
        for guard in &op.guards {
            require(guard.path.len() <= 30, "Invalid edit guard")?;
            let value = locate(&current, &guard.path).ok_or_else(conflict)?;
            let matches = match guard.mode.as_str() {
                "value" => value == &guard.value,
                "length" => value
                    .as_array()
                    .is_some_and(|a| guard.value.as_u64() == Some(a.len() as u64)),
                _ => return Err(bad("Invalid guard mode")),
            };
            if !matches {
                return Err(conflict());
            }
        }
    }
    for op in &input.edits {
        let value = locate(&current, &op.path);
        if (op.remove && value.is_none()) || (!op.remove && value == Some(&op.after)) {
            continue;
        }
        if value.is_some() != op.existed || (op.existed && value != Some(&op.before)) {
            return Err(conflict());
        }
        let (last, parent) = op.path.split_last().ok_or_else(|| bad("Invalid path"))?;
        let node = locate_mut(&mut current, parent).ok_or_else(conflict)?;
        match last {
            Segment::Key(k) => {
                let object = node.as_object_mut().ok_or_else(conflict)?;
                if op.remove {
                    object.remove(k);
                } else {
                    object.insert(k.clone(), op.after.clone());
                }
            }
            Segment::Index(i) => {
                let array = node.as_array_mut().ok_or_else(conflict)?;
                if op.remove || *i >= array.len() {
                    return Err(bad(
                        "Replace an array as one guarded operation when changing its length",
                    ));
                }
                array[*i] = op.after.clone();
            }
        }
    }
    Ok(current)
}
#[derive(Deserialize, Default)]
#[serde(deny_unknown_fields)]
struct Since {
    revision: Option<i64>,
}
async fn collaboration(
    State(s): State<AppState>,
    h: HeaderMap,
    Path(id): Path<String>,
    ApiQuery(input): ApiQuery<Since>,
) -> ApiResult<Json<Value>> {
    let actor = accounts::actor(&s, &h).await?;
    let row =
        sqlx::query("SELECT id,draft,revision,published_revision FROM site_projects WHERE id=$1")
            .bind(&id)
            .fetch_optional(&s.pool)
            .await?
            .ok_or_else(missing)?;
    let revision: i64 = row.get("revision");
    let record = if input.revision == Some(revision) {
        Value::Null
    } else {
        record(row)
    };
    let peers=sqlx::query("SELECT coalesce(accounts.display_name,'Owner') AS name,coalesce(accounts.role,'owner') AS role,site_presence.label FROM site_presence JOIN sessions ON sessions.token_hash=site_presence.session_hash LEFT JOIN accounts ON accounts.id=sessions.account_id WHERE site_presence.site_id=$1 AND site_presence.session_hash<>$2 AND site_presence.seen_at>now()-interval '30 seconds' AND sessions.expires_at>now() AND (accounts.id IS NULL OR accounts.active)").bind(id).bind(actor.digest).fetch_all(&s.pool).await?;
    Ok(Json(
        json!({"revision":revision,"record":record,"peers":peers.iter().map(|p|json!({"name":p.get::<String,_>("name"),"role":p.get::<String,_>("role"),"label":p.get::<String,_>("label")})).collect::<Vec<_>>()}),
    ))
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Presence {
    label: String,
}
async fn presence(
    State(s): State<AppState>,
    h: HeaderMap,
    Path(id): Path<String>,
    ApiJson(input): ApiJson<Presence>,
) -> ApiResult<StatusCode> {
    origin(&s, &h)?;
    let actor = accounts::actor(&s, &h).await?;
    require(text(&input.label, 0, 180), "Invalid presence label")?;
    let exists: bool = sqlx::query_scalar("SELECT EXISTS(SELECT 1 FROM site_projects WHERE id=$1)")
        .bind(&id)
        .fetch_one(&s.pool)
        .await?;
    if !exists {
        return Err(missing());
    }
    sqlx::query("DELETE FROM site_presence WHERE seen_at<now()-interval '2 minutes'")
        .execute(&s.pool)
        .await?;
    sqlx::query("INSERT INTO site_presence(site_id,session_hash,label) VALUES($1,$2,$3) ON CONFLICT(site_id,session_hash) DO UPDATE SET label=excluded.label,seen_at=now()").bind(id).bind(actor.digest).bind(input.label).execute(&s.pool).await?;
    Ok(StatusCode::NO_CONTENT)
}
async fn collaborate(
    State(s): State<AppState>,
    h: HeaderMap,
    Path(id): Path<String>,
    ApiJson(input): ApiJson<Edits>,
) -> ApiResult<Json<Value>> {
    origin(&s, &h)?;
    let actor = accounts::editor(&s, &h).await?;
    let mut tx = s.pool.begin().await?;
    let row = sqlx::query(
        "SELECT id,draft,revision,published_revision FROM site_projects WHERE id=$1 FOR UPDATE",
    )
    .bind(&id)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or_else(missing)?;
    let old = serde_json::to_value(validate(row.get("draft"))?)
        .map_err(|_| bad("Invalid shared draft"))?;
    let revision: i64 = row.get("revision");
    require(input.revision <= revision, "Unknown future revision")?;
    let next = patch(old.clone(), &input)?;
    if next == old {
        return Ok(Json(record(row)));
    }
    let definition = validate(next.clone())?;
    require(definition.id == id, "Site identity cannot change")?;
    check_media(&mut tx, &definition, &actor).await?;
    let row=sqlx::query("UPDATE site_projects SET draft=$2,revision=revision+1,updated_at=now() WHERE id=$1 RETURNING id,draft,revision,published_revision").bind(&id).bind(&next).fetch_one(&mut *tx).await?;
    snapshot(&mut tx, &id, row.get("revision"), &next, actor.account_id).await?;
    tx.commit().await?;
    Ok(Json(record(row)))
}
