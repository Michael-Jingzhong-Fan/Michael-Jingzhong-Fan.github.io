//! Live application data is independent of page revisions. All writes are authenticated.
use crate::*;
use axum::extract::Path;
use sqlx::Row;
use std::collections::{BTreeMap, HashSet};
#[derive(Clone, Deserialize, Serialize, PartialEq)]
#[serde(deny_unknown_fields)]
pub struct Field {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub editor: Option<String>,
    pub id: String,
    pub label: String,
    pub r#type: String,
    pub required: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub options: Option<Vec<String>>,
}
#[derive(Clone, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub struct Definition {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub telemetry: Option<bool>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub lookup: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub people: Option<bool>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub conversations: Option<bool>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub project: Option<bool>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub game: Option<crate::games::Definition>,
    pub name: String,
    pub description: String,
    pub read: String,
    pub write: String,
    pub scope: String,
    pub fields: Vec<Field>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub features: Option<Vec<String>>,
}
#[derive(Clone, Deserialize, Serialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct Input {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub catalog: Option<crate::catalogue::Attachment>,
    pub title: String,
    pub body: String,
    pub values: BTreeMap<String, Value>,
    #[serde(default)]
    pub source_url: Option<String>,
}
fn text(v: &str, min: usize, max: usize) -> bool {
    !v.contains('\0') && v.trim().chars().count() >= min && v.chars().count() <= max
}
pub(crate) fn require(ok: bool, s: &str) -> ApiResult<()> {
    if ok { Ok(()) } else { Err(bad(s)) }
}
pub fn web_link(v: &str) -> bool {
    v.len() <= 2000
        && !v.chars().any(|c| c.is_control() || c.is_whitespace())
        && url::Url::parse(v).is_ok_and(|u| {
            u.scheme() == "https"
                && u.host_str().is_some()
                && u.username().is_empty()
                && u.password().is_none()
        })
}
pub(crate) fn definition(d: &Definition) -> ApiResult<()> {
    crate::projects::definition(d)?;
    require(
        !d.telemetry.unwrap_or(false)
            || (d.read == "workspace"
                && d.write == "editors"
                && d.scope == "all"
                && d.fields.is_empty()
                && d.features.as_ref().is_none_or(|v| v.is_empty())
                && !d.people.unwrap_or(false)
                && !d.conversations.unwrap_or(false)
                && !d.project.unwrap_or(false)
                && d.game.is_none()
                && d.lookup.as_deref().is_none_or(|v| v == "none")),
        "Telemetry uses a private shared editor source without record fields",
    )?;
    require(
        d.lookup
            .as_deref()
            .is_none_or(|v| ["none", "film", "music", "image", "problem"].contains(&v)),
        "Choose a supported catalogue for this section",
    )?;
    require(
        !d.people.unwrap_or(false)
            || (d.read == "workspace"
                && d.write == "members"
                && d.scope == "all"
                && d.fields.is_empty()
                && !d.project.unwrap_or(false)
                && d.game.is_none()
                && !d.conversations.unwrap_or(false)
                && d.features.as_ref().is_none_or(|f| f.is_empty())),
        "People directories use private member access without record fields",
    )?;
    require(
        !d.conversations.unwrap_or(false)
            || (d.read == "workspace"
                && d.scope == "all"
                && d.write == "members"
                && d.fields.is_empty()
                && !d.project.unwrap_or(false)
                && d.game.is_none()
                && d.features.as_ref().is_none_or(|v| v.is_empty())),
        "Private conversations use a private shared source with member access and no record fields",
    )?;
    if let Some(game) = &d.game {
        crate::games::validate(game)?;
        require(
            d.scope == "all" && d.write == "members",
            "Games need shared scope and member participation",
        )?;
    }
    require(
        text(&d.name, 1, 100)
            && text(&d.description, 0, 500)
            && ["workspace", "public"].contains(&d.read.as_str())
            && ["editors", "members"].contains(&d.write.as_str())
            && ["all", "own"].contains(&d.scope.as_str())
            && !(d.read == "public" && d.scope == "own")
            && d.fields.len() <= 20,
        "Invalid data source",
    )?;
    if let Some(features) = &d.features {
        require(
            features.len() <= 8
                && features.iter().collect::<HashSet<_>>().len() == features.len()
                && features.iter().all(|f| {
                    [
                        "discussion",
                        "voting",
                        "tracking",
                        "rsvp",
                        "annotations",
                        "answers",
                        "ranking",
                        "timestamps",
                    ]
                    .contains(&f.as_str())
                })
                && (!(features
                    .iter()
                    .any(|f| f == "annotations" || f == "answers" || f == "timestamps"))
                    || features.iter().any(|f| f == "discussion")),
            "Invalid source features",
        )?;
    }
    require(
        !(d.scope == "own"
            && d.features
                .as_ref()
                .is_some_and(|v| v.iter().any(|f| f == "ranking"))),
        "Relative ranking requires a shared index",
    )?;
    let mut ids = HashSet::new();
    for f in &d.fields {
        require(
            f.editor.as_deref().is_none_or(|e| {
                f.r#type == "longtext"
                    && [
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
                        "cpp",
                    ]
                    .contains(&e)
            }),
            "Code editors require a supported syntax and long-text field",
        )?;
        require(
            content::address(&f.id)
                && ids.insert(&f.id)
                && text(&f.label, 1, 80)
                && [
                    "text",
                    "longtext",
                    "number",
                    "date",
                    "url",
                    "image",
                    "audio",
                    "video",
                    "boolean",
                    "select",
                    "ingredients",
                    "steps",
                    "gallery",
                ]
                .contains(&f.r#type.as_str()),
            "Invalid data field",
        )?;
        if let Some(v) = &f.options {
            require(
                v.len() <= 20
                    && v.iter().all(|s| text(s, 1, 80))
                    && v.iter().collect::<HashSet<_>>().len() == v.len(),
                "Invalid choices",
            )?;
        }
        require(
            f.r#type != "select" || f.options.as_ref().is_some_and(|v| !v.is_empty()),
            "Choice fields need options",
        )?;
    }
    Ok(())
}
pub fn validate(d: &Definition, i: &Input) -> ApiResult<()> {
    require(
        !d.telemetry.unwrap_or(false)
            && !d.conversations.unwrap_or(false)
            && !d.people.unwrap_or(false),
        "This source uses its dedicated telemetry, conversation or profile editor",
    )?;
    crate::projects::validate(d, i)?;
    if let (Some(kind), Some(catalog)) = (&d.lookup, &i.catalog) {
        require(
            kind == "none"
                || serde_json::to_value(catalog).map_err(|_| bad("Invalid catalogue"))?["kind"]
                    == *kind,
            "The linked item must match this section's configured catalogue",
        )?;
    }

    if let Some(c) = &i.catalog {
        crate::catalogue::validate(c)?;
    }
    require(
        text(&i.title, 1, 180)
            && text(&i.body, 0, 20000)
            && i.source_url.as_deref().is_none_or(web_link),
        "Invalid record text or source",
    )?;
    require(
        i.values
            .keys()
            .all(|id| d.fields.iter().any(|f| f.id == *id)),
        "Unknown record field",
    )?;
    for f in &d.fields {
        let value = i.values.get(&f.id);
        if value.is_none() || value == Some(&json!("")) {
            require(!f.required, "Required field is missing")?;
            continue;
        }
        let v = value.unwrap();
        require(
            !f.required || !v.as_array().is_some_and(|v| v.is_empty()),
            "Required list needs an item",
        )?;
        let valid = match f.r#type.as_str() {
            "ingredients" | "steps" | "gallery" => crate::structured::validate(&f.r#type, v),
            "number" => v.as_f64().is_some_and(|v| v.is_finite() && v.abs() <= 1e9),
            "boolean" => v.is_boolean(),
            "date" => v.as_str().is_some_and(|s| {
                s.len() == 10 && chrono::NaiveDate::parse_from_str(s, "%Y-%m-%d").is_ok()
            }),
            "url" => v
                .as_str()
                .is_some_and(|s| web_link(s) || site_builder::valid_page_path(s)),
            "image" => v
                .as_str()
                .is_some_and(|s| s.strip_prefix("/api/media/").is_some_and(canonical_uuid)),
            "audio" | "video" => v
                .as_str()
                .is_some_and(|s| s.strip_prefix("/api/assets/").is_some_and(canonical_uuid)),
            "select" => v
                .as_str()
                .is_some_and(|s| f.options.as_ref().is_some_and(|o| o.iter().any(|v| v == s))),
            _ => v.as_str().is_some_and(|s| text(s, 0, 5000)),
        };
        require(valid, "Record value does not match its field")?;
    }
    if d.fields.iter().any(|f| f.r#type == "ingredients") {
        for (key, min, max) in [
            ("servings", 1.0, 1000.0),
            ("prep", 0.0, 10080.0),
            ("cook", 0.0, 10080.0),
        ] {
            if let Some(v) = i.values.get(key).filter(|v| **v != json!("")) {
                require(
                    v.as_f64().is_some_and(|n| n >= min && n <= max),
                    "Use valid servings and preparation/cooking times",
                )?;
            }
        }
    }
    require(
        crate::structured::assets(d, i).len() <= 100,
        "Attach at most 100 assets per entry",
    )?;
    Ok(())
}
fn canonical_uuid(s: &str) -> bool {
    Uuid::parse_str(s).is_ok_and(|id| id.to_string() == s)
}
pub(crate) fn principal(a: &accounts::Actor) -> String {
    a.account_id
        .map(|v| v.to_string())
        .unwrap_or_else(|| "legacy-owner".into())
}
pub(crate) fn authorize(ok: bool) -> ApiResult<()> {
    if ok {
        Ok(())
    } else {
        Err(ApiError(
            StatusCode::FORBIDDEN,
            "This action is not permitted for your account".into(),
        ))
    }
}
pub(crate) fn writable(d: &Definition, a: &accounts::Actor) -> bool {
    a.role == "owner" || a.role == "editor" || d.write == "members"
}
pub(crate) fn editable(d: &Definition, a: &accounts::Actor, owner: &str) -> bool {
    writable(d, a)
        && (a.role == "owner" || principal(a) == owner || (d.scope == "all" && a.role == "editor"))
}
pub(crate) fn resource_json(id: Uuid, site: &str, revision: i64, d: &Definition) -> Value {
    let mut v = serde_json::to_value(d).unwrap();
    v["id"] = json!(id);
    v["siteId"] = json!(site);
    v["revision"] = json!(revision);
    v
}
pub(crate) fn record_json(
    row: &sqlx::postgres::PgRow,
    d: &Definition,
    a: Option<&accounts::Actor>,
) -> Value {
    let mut v: Value = row.get("document");
    v["id"] = json!(row.get::<Uuid, _>("id"));
    v["revision"] = json!(row.get::<i64, _>("revision"));
    v["author"] = json!(row.get::<String, _>("author"));
    v["createdAt"] = json!(row.get::<chrono::DateTime<chrono::Utc>, _>("created_at"));
    v["updatedAt"] = json!(row.get::<chrono::DateTime<chrono::Utc>, _>("updated_at"));
    v["rankingRating"] = json!(if d
        .features
        .as_ref()
        .is_some_and(|f| f.iter().any(|f| f == "ranking"))
    {
        row.try_get::<Option<f64>, _>("ranking_rating")
            .unwrap_or(None)
    } else {
        None
    });
    v["canEdit"] = json!(a.is_some_and(|a| editable(d, a, &row.get::<String, _>("principal"))));
    v
}
pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/api/admin/sites/{site}/resources", get(list).post(create))
        .route(
            "/api/admin/sites/{site}/resources/{id}",
            axum::routing::put(update_resource),
        )
        .route("/api/sites/{site}/resources/{id}", get(read))
        .route(
            "/api/admin/sites/{site}/resources/{id}/records",
            post(insert),
        )
        .route(
            "/api/admin/sites/{site}/resources/{id}/import",
            post(import),
        )
        .route(
            "/api/admin/sites/{site}/resources/{id}/records/{record}",
            axum::routing::put(update).delete(remove),
        )
}
async fn list(
    State(s): State<AppState>,
    h: HeaderMap,
    Path(site): Path<String>,
) -> ApiResult<Json<Value>> {
    accounts::actor(&s, &h).await?;
    let rows = sqlx::query(
        "SELECT id,definition,revision FROM app_resources WHERE site_id=$1 ORDER BY created_at,id",
    )
    .bind(&site)
    .fetch_all(&s.pool)
    .await?;
    Ok(Json(
        json!({"resources":rows.iter().map(|r|{let d:Definition=serde_json::from_value(r.get("definition")).unwrap();resource_json(r.get("id"),&site,r.get("revision"),&d)}).collect::<Vec<_>>()}),
    ))
}
async fn create(
    State(s): State<AppState>,
    h: HeaderMap,
    Path(site): Path<String>,
    ApiJson(d): ApiJson<Definition>,
) -> ApiResult<Json<Value>> {
    origin(&s, &h)?;
    let a = crate::document_access::editor(&s, &h, &site).await?;
    definition(&d)?;
    authorize(d.read != "public" || a.role == "owner")?;
    let mut tx = s.pool.begin().await?;
    let exists: Option<String> =
        sqlx::query_scalar("SELECT id FROM site_projects WHERE id=$1 FOR UPDATE")
            .bind(&site)
            .fetch_optional(&mut *tx)
            .await?;
    exists.ok_or_else(missing)?;
    let count: i64 = sqlx::query_scalar("SELECT count(*) FROM app_resources WHERE site_id=$1")
        .bind(&site)
        .fetch_one(&mut *tx)
        .await?;
    require(count < 30, "At most 30 data sources per website")?;
    let id = Uuid::new_v4();
    sqlx::query("INSERT INTO app_resources(id,site_id,definition) VALUES($1,$2,$3)")
        .bind(id)
        .bind(&site)
        .bind(serde_json::to_value(&d).unwrap())
        .execute(&mut *tx)
        .await?;
    if let Some(game) = &d.game {
        crate::games::attach(&mut tx, game, &site, &a).await?;
    }
    tx.commit().await?;
    Ok(Json(resource_json(id, &site, 1, &d)))
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct ResourceUpdate {
    revision: i64,
    definition: Definition,
}
async fn update_resource(
    State(s): State<AppState>,
    h: HeaderMap,
    Path((site, id)): Path<(String, Uuid)>,
    ApiJson(input): ApiJson<ResourceUpdate>,
) -> ApiResult<Json<Value>> {
    origin(&s, &h)?;
    let actor = accounts::owner(&s, &h).await?;
    definition(&input.definition)?;
    let mut tx = s.pool.begin().await?;
    let (old, revision) = load(&mut tx, &site, id).await?;
    conflict(revision, input.revision)?;
    let telemetry: bool = sqlx::query_scalar("SELECT EXISTS(SELECT 1 FROM telemetry_settings WHERE resource_id=$1) OR EXISTS(SELECT 1 FROM telemetry_samples WHERE resource_id=$1)").bind(id).fetch_one(&mut *tx).await?;
    require(
        !telemetry || input.definition.telemetry == Some(true),
        "Existing telemetry sources must retain their private telemetry mode",
    )?;
    let playing: bool =
        sqlx::query_scalar("SELECT EXISTS(SELECT 1 FROM app_game_players WHERE resource_id=$1)")
            .bind(id)
            .fetch_one(&mut *tx)
            .await?;
    require(
        !playing || old.game == input.definition.game,
        "Game rules are locked after the first player joins; create a new world to change them",
    )?;
    let profiles: bool =
        sqlx::query_scalar("SELECT EXISTS(SELECT 1 FROM people_profiles WHERE resource_id=$1)")
            .bind(id)
            .fetch_one(&mut *tx)
            .await?;
    require(
        !profiles || input.definition.people == Some(true),
        "Existing people sources must retain their privacy mode",
    )?;
    let rooms: bool =
        sqlx::query_scalar("SELECT EXISTS(SELECT 1 FROM conversation_rooms WHERE resource_id=$1)")
            .bind(id)
            .fetch_one(&mut *tx)
            .await?;
    require(
        !rooms || input.definition.conversations == Some(true),
        "Existing room sources must retain private conversations mode",
    )?;
    if let Some(game) = &input.definition.game {
        crate::games::attach(&mut tx, game, &site, &actor).await?;
    }
    if let Some(kind) = input.definition.lookup.as_deref().filter(|v| *v != "none") {
        let incompatible:bool=sqlx::query_scalar("SELECT EXISTS(SELECT 1 FROM app_records WHERE resource_id=$1 AND document->'catalog'->>'kind' IS NOT NULL AND document->'catalog'->>'kind'<>$2) OR EXISTS(SELECT 1 FROM content_drafts WHERE resource_id=$1 AND document->'catalog'->>'kind' IS NOT NULL AND document->'catalog'->>'kind'<>$2)").bind(id).bind(kind).fetch_one(&mut *tx).await?;
        require(
            !incompatible,
            "Existing linked entries use another catalogue. Keep their type or create a separate section",
        )?;
    }
    let used: bool =
        sqlx::query_scalar("SELECT EXISTS(SELECT 1 FROM app_records WHERE resource_id=$1) OR EXISTS(SELECT 1 FROM content_drafts WHERE resource_id=$1)")
            .bind(id)
            .fetch_one(&mut *tx)
            .await?;
    if used {
        require(
            old.telemetry.unwrap_or(false) == input.definition.telemetry.unwrap_or(false),
            "Existing entry sources cannot become telemetry sources",
        )?;
        require(
            old.conversations.unwrap_or(false) == input.definition.conversations.unwrap_or(false)
                && old.people.unwrap_or(false) == input.definition.people.unwrap_or(false),
            "Existing sources cannot change conversation mode",
        )?;
        require(
            old.project.unwrap_or(false) == input.definition.project.unwrap_or(false),
            "Existing sources cannot change project mode",
        )?;
        require(
            old.fields.iter().all(|f| {
                input.definition.fields.iter().any(|n| {
                    f.id == n.id
                        && f.r#type == n.r#type
                        && f.required == n.required
                        && f.options == n.options
                        && f.editor == n.editor
                })
            }) && input
                .definition
                .fields
                .iter()
                .filter(|f| !old.fields.iter().any(|old| old.id == f.id))
                .all(|f| !f.required),
            "Existing data needs its field types and choices; add optional fields or create a new source",
        )?;
    }
    sqlx::query("UPDATE app_resources SET definition=$2,revision=revision+1 WHERE id=$1")
        .bind(id)
        .bind(serde_json::to_value(&input.definition).unwrap())
        .execute(&mut *tx)
        .await?;
    tx.commit().await?;
    Ok(Json(resource_json(
        id,
        &site,
        revision + 1,
        &input.definition,
    )))
}
pub(crate) async fn load(
    tx: &mut sqlx::Transaction<'_, sqlx::Postgres>,
    site: &str,
    id: Uuid,
) -> ApiResult<(Definition, i64)> {
    let row = sqlx::query(
        "SELECT definition,revision FROM app_resources WHERE id=$1 AND site_id=$2 FOR UPDATE",
    )
    .bind(id)
    .bind(site)
    .fetch_optional(&mut **tx)
    .await?
    .ok_or_else(missing)?;
    Ok((
        serde_json::from_value(row.get("definition"))
            .map_err(|_| bad("Invalid stored data source"))?,
        row.get("revision"),
    ))
}
pub(crate) fn conflict(actual: i64, expected: i64) -> ApiResult<()> {
    if actual != expected {
        Err(ApiError(
            StatusCode::CONFLICT,
            "This record changed; reload before saving. Your edits remain in the form.".into(),
        ))
    } else {
        Ok(())
    }
}
#[derive(Default, Deserialize)]
#[serde(default, deny_unknown_fields)]
struct Query {
    record: Option<Uuid>,
    q: String,
    offset: i64,
    limit: Option<i64>,
    field: String,
    choice: String,
    personal: String,
    sort: String,
    order: String,
    following: Option<Uuid>,
}
async fn read(
    State(s): State<AppState>,
    h: HeaderMap,
    Path((site, id)): Path<(String, Uuid)>,
    ApiQuery(q): ApiQuery<Query>,
) -> ApiResult<Json<Value>> {
    require(
        q.q.chars().count() <= 200 && (0..=20000).contains(&q.offset),
        "Invalid record query",
    )?;
    let row =
        sqlx::query("SELECT definition,revision FROM app_resources WHERE id=$1 AND site_id=$2")
            .bind(id)
            .bind(&site)
            .fetch_optional(&s.pool)
            .await?
            .ok_or_else(missing)?;
    let d: Definition = serde_json::from_value(row.get("definition"))
        .map_err(|_| bad("Invalid stored data source"))?;
    let a = crate::document_access::require(&s, &h, &site, false)
        .await
        .ok();
    if a.is_none()
        && !(d.read == "public" && site_builder::published_resource(&s.pool, &site, id).await?)
    {
        return Err(ApiError(
            StatusCode::UNAUTHORIZED,
            "Sign in to read this data source".into(),
        ));
    }
    let owner = if d.scope == "own" && a.as_ref().is_none_or(|a| a.role != "owner") {
        Some(principal(a.as_ref().ok_or_else(missing)?))
    } else {
        None
    };
    let limit = q.limit.unwrap_or(50).clamp(1, 100);
    let pattern = format!(
        "%{}%",
        q.q.replace('\\', "\\\\")
            .replace('%', "\\%")
            .replace('_', "\\_")
    );
    require(
        [
            "",
            "updated",
            "newest",
            "oldest",
            "title",
            "field-asc",
            "field-desc",
            "ranking",
        ]
        .contains(&q.sort.as_str()),
        "Invalid sort order",
    )?;
    if !q.field.is_empty() || !q.choice.is_empty() {
        require(
            d.fields.iter().any(|f| {
                f.id == q.field
                    && f.r#type == "select"
                    && f.options.as_ref().is_some_and(|v| v.contains(&q.choice))
            }),
            "Choose an available category",
        )?;
    }
    if q.sort.starts_with("field-") {
        require(
            d.fields
                .iter()
                .any(|f| f.id == q.order && ["number", "date"].contains(&f.r#type.as_str())),
            "Choose a numeric or date field for sorting",
        )?;
    }
    require(
        q.sort != "ranking"
            || d.features
                .as_ref()
                .is_some_and(|v| v.iter().any(|v| v == "ranking")),
        "Enable relative ranking before sorting by its ratings",
    )?;
    let personal = if q.personal.is_empty() {
        None
    } else {
        require(
            d.features
                .as_ref()
                .is_some_and(|v| v.iter().any(|f| f == "tracking"))
                && [
                    "saved",
                    "planned",
                    "in-progress",
                    "completed",
                    "on-hold",
                    "dropped",
                ]
                .contains(&q.personal.as_str()),
            "Invalid personal list",
        )?;
        Some(principal(a.as_ref().ok_or_else(|| {
            ApiError(
                StatusCode::UNAUTHORIZED,
                "Sign in to use personal lists".into(),
            )
        })?))
    };
    let follow_actor = if let Some(community) = q.following {
        let actor = a.as_ref().ok_or_else(|| {
            ApiError(
                StatusCode::UNAUTHORIZED,
                "Sign in to use a following feed".into(),
            )
        })?;
        let valid:bool=sqlx::query_scalar("SELECT EXISTS(SELECT 1 FROM app_resources WHERE id=$1 AND site_id=$2 AND definition->>'people'='true')").bind(community).bind(&site).fetch_one(&s.pool).await?;
        require(valid, "Choose a people directory in this website")?;
        Some(principal(actor))
    } else {
        None
    };
    let communities = if a.is_some() {
        sqlx::query("SELECT id,definition->>'name' AS name FROM app_resources WHERE site_id=$1 AND definition->>'people'='true' ORDER BY id").bind(&site).fetch_all(&s.pool).await?.iter().map(|r|json!({"id":r.get::<Uuid,_>("id"),"name":r.get::<String,_>("name")})).collect::<Vec<_>>()
    } else {
        vec![]
    };
    fn selection(
        id: Uuid,
        owner: &Option<String>,
        pattern: &str,
        q: &Query,
        personal: &Option<String>,
        follow_actor: &Option<String>,
        count: bool,
    ) -> sqlx::QueryBuilder<'static, sqlx::Postgres> {
        let mut b = sqlx::QueryBuilder::new(if count {
            "SELECT count(*) FROM app_records WHERE app_records.resource_id="
        } else {
            "SELECT app_records.*,rs.score AS ranking_rating FROM app_records LEFT JOIN app_rank_scores rs ON rs.record_id=app_records.id AND rs.resource_id=app_records.resource_id WHERE app_records.resource_id="
        });
        b.push_bind(id);
        if let Some(record) = q.record {
            b.push(" AND app_records.id=").push_bind(record);
        }
        if let Some(owner) = owner {
            b.push(" AND principal=").push_bind(owner.clone());
        }
        b.push(" AND (document->>'title' ILIKE ").push_bind(pattern.to_owned()).push(" OR document->>'body' ILIKE ").push_bind(pattern.to_owned()).push(" OR EXISTS(SELECT 1 FROM jsonb_each_text(document->'values') v WHERE v.value ILIKE ").push_bind(pattern.to_owned()).push("))");
        if !q.field.is_empty() {
            b.push(" AND document->'values'->>")
                .push_bind(q.field.clone())
                .push("=")
                .push_bind(q.choice.clone());
        }
        if let Some(p) = personal {
            b.push(" AND EXISTS(SELECT 1 FROM app_record_states st WHERE st.record_id=app_records.id AND st.principal=").push_bind(p.clone());
            if q.personal == "saved" {
                b.push(" AND st.saved");
            } else {
                b.push(" AND st.status=").push_bind(q.personal.clone());
            }
            b.push(")");
        }
        if let (Some(community), Some(actor)) = (q.following, follow_actor) {
            b.push(" AND EXISTS(SELECT 1 FROM people_decisions d WHERE d.resource_id=")
                .push_bind(community)
                .push(" AND d.actor=")
                .push_bind(actor.clone())
                .push(" AND d.target=app_records.principal AND d.choice='follow')");
        }
        b
    }
    let mut query = selection(id, &owner, &pattern, &q, &personal, &follow_actor, false);
    query.push(" ORDER BY ");
    let sorting = if q.sort.is_empty()
        && d.features
            .as_ref()
            .is_some_and(|f| f.iter().any(|f| f == "ranking"))
    {
        "ranking"
    } else {
        q.sort.as_str()
    };
    match sorting {
        "ranking" => {
            query.push("rs.position DESC NULLS LAST,id ASC");
        }
        "title" => {
            query.push("lower(document->>'title') ASC,id ASC");
        }
        "newest" => {
            query.push("created_at DESC,id DESC");
        }
        "oldest" => {
            query.push("created_at ASC,id ASC");
        }
        "field-asc" | "field-desc" => {
            let numeric = d
                .fields
                .iter()
                .any(|f| f.id == q.order && f.r#type == "number");
            query
                .push("NULLIF(document->'values'->>")
                .push_bind(q.order.clone())
                .push(",'')::")
                .push(if numeric { "numeric" } else { "date" })
                .push(if q.sort == "field-asc" {
                    " ASC NULLS LAST,id ASC"
                } else {
                    " DESC NULLS LAST,id DESC"
                });
        }
        _ => {
            query.push("updated_at DESC,id DESC");
        }
    }
    query
        .push(" LIMIT ")
        .push_bind(limit)
        .push(" OFFSET ")
        .push_bind(q.offset);
    let rows = query.build().fetch_all(&s.pool).await?;
    let total: i64 = selection(id, &owner, &pattern, &q, &personal, &follow_actor, true)
        .build_query_scalar()
        .fetch_one(&s.pool)
        .await?;
    Ok(Json(
        json!({"resource":resource_json(id,&site,row.get("revision"),&d),"records":rows.iter().map(|r|record_json(r,&d,a.as_ref())).collect::<Vec<_>>(),"total":total,"peopleDirectories":communities,"canCreate":!d.telemetry.unwrap_or(false)&&a.as_ref().is_some_and(|a|writable(&d,a)),"canManage":a.as_ref().is_some_and(|a|a.role=="owner")}),
    ))
}
pub(crate) async fn media(
    tx: &mut sqlx::Transaction<'_, sqlx::Postgres>,
    site: &str,
    d: &Definition,
    i: &Input,
    a: &accounts::Actor,
) -> ApiResult<()> {
    for (url, kind) in crate::structured::assets(d, i) {
        let id =
            Uuid::parse_str(url.rsplit('/').next().unwrap()).map_err(|_| bad("Invalid media"))?;
        let table = if kind == "image" {
            "media"
        } else {
            "video_assets"
        };
        attach_asset(tx, table, id, a).await?;
        let query = format!(
            "SELECT site_id{} FROM {table} WHERE id=$1 FOR UPDATE",
            if kind == "audio" || kind == "video" {
                ",mime"
            } else {
                ""
            }
        );
        let row = sqlx::query(&query)
            .bind(id)
            .fetch_optional(&mut **tx)
            .await?
            .ok_or_else(|| bad("Upload the media first"))?;
        let scope: Option<String> = row.get("site_id");
        if scope.is_none() && a.role == "owner" {
            sqlx::query(&format!("UPDATE {table} SET site_id=$2 WHERE id=$1"))
                .bind(id)
                .bind(site)
                .execute(&mut **tx)
                .await?;
        } else {
            require(
                scope.as_deref() == Some(site),
                "This media belongs to another website",
            )?;
        }
        if kind == "audio" || kind == "video" {
            require(
                row.get::<String, _>("mime")
                    .starts_with(&format!("{}/", kind)),
                "Choose an upload matching the field media type",
            )?;
        }
    }
    Ok(())
}
async fn insert(
    State(s): State<AppState>,
    h: HeaderMap,
    Path((site, id)): Path<(String, Uuid)>,
    ApiJson(input): ApiJson<Input>,
) -> ApiResult<Json<Value>> {
    origin(&s, &h)?;
    let a = document_access::require(&s, &h, &site, false).await?;
    let mut tx = s.pool.begin().await?;
    let (d, _) = load(&mut tx, &site, id).await?;
    authorize(writable(&d, &a))?;
    validate(&d, &input)?;
    crate::projects::unique_path(&mut tx, id, &d, &input, None).await?;
    media(&mut tx, &site, &d, &input, &a).await?;
    capacity(&mut tx, id, 1).await?;
    let row=sqlx::query("INSERT INTO app_records(id,resource_id,document,principal,author,source_url) VALUES($1,$2,$3,$4,$5,$6) RETURNING *").bind(Uuid::new_v4()).bind(id).bind(serde_json::to_value(&input).unwrap()).bind(principal(&a)).bind(&a.name).bind(&input.source_url).fetch_one(&mut *tx).await?;
    sqlx::query("UPDATE app_resources SET rank_revision=rank_revision+1 WHERE id=$1")
        .bind(id)
        .execute(&mut *tx)
        .await?;
    tx.commit().await?;
    Ok(Json(record_json(&row, &d, Some(&a))))
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Update {
    revision: i64,
    record: Input,
}
async fn update(
    State(s): State<AppState>,
    h: HeaderMap,
    Path((site, id, record)): Path<(String, Uuid, Uuid)>,
    ApiJson(input): ApiJson<Update>,
) -> ApiResult<Json<Value>> {
    origin(&s, &h)?;
    let a = document_access::require(&s, &h, &site, false).await?;
    let mut tx = s.pool.begin().await?;
    let (d, _) = load(&mut tx, &site, id).await?;
    let row = sqlx::query(
        "SELECT revision,principal FROM app_records WHERE id=$1 AND resource_id=$2 FOR UPDATE",
    )
    .bind(record)
    .bind(id)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or_else(missing)?;
    authorize(editable(&d, &a, &row.get::<String, _>("principal")))?;
    conflict(row.get("revision"), input.revision)?;
    validate(&d, &input.record)?;
    crate::projects::unique_path(&mut tx, id, &d, &input.record, Some(record)).await?;
    media(&mut tx, &site, &d, &input.record, &a).await?;
    let row=sqlx::query("UPDATE app_records SET document=$3,source_url=$4,revision=revision+1,updated_at=now() WHERE id=$1 AND resource_id=$2 RETURNING *").bind(record).bind(id).bind(serde_json::to_value(&input.record).unwrap()).bind(&input.record.source_url).fetch_one(&mut *tx).await?;
    sqlx::query("UPDATE app_resources SET rank_revision=rank_revision+1 WHERE id=$1")
        .bind(id)
        .execute(&mut *tx)
        .await?;
    crate::personal_events::changed(&s, &mut tx, record, &principal(&a)).await?;
    tx.commit().await?;
    Ok(Json(record_json(&row, &d, Some(&a))))
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Revision {
    revision: i64,
}
async fn remove(
    State(s): State<AppState>,
    h: HeaderMap,
    Path((site, id, record)): Path<(String, Uuid, Uuid)>,
    ApiQuery(input): ApiQuery<Revision>,
) -> ApiResult<StatusCode> {
    origin(&s, &h)?;
    let a = document_access::require(&s, &h, &site, false).await?;
    let mut tx = s.pool.begin().await?;
    let (d, _) = load(&mut tx, &site, id).await?;
    let row = sqlx::query(
        "SELECT revision,principal FROM app_records WHERE id=$1 AND resource_id=$2 FOR UPDATE",
    )
    .bind(record)
    .bind(id)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or_else(missing)?;
    authorize(editable(&d, &a, &row.get::<String, _>("principal")))?;
    conflict(row.get("revision"), input.revision)?;
    sqlx::query("DELETE FROM content_drafts WHERE id=$1 AND resource_id=$2")
        .bind(record)
        .bind(id)
        .execute(&mut *tx)
        .await?;
    sqlx::query("DELETE FROM app_records WHERE id=$1")
        .bind(record)
        .execute(&mut *tx)
        .await?;
    sqlx::query("UPDATE app_resources SET rank_revision=rank_revision+1 WHERE id=$1")
        .bind(id)
        .execute(&mut *tx)
        .await?;
    tx.commit().await?;
    Ok(StatusCode::NO_CONTENT)
}
pub(crate) async fn capacity(
    tx: &mut sqlx::Transaction<'_, sqlx::Postgres>,
    id: Uuid,
    extra: usize,
) -> ApiResult<()> {
    let count: i64 = sqlx::query_scalar("SELECT count(*) FROM app_records WHERE resource_id=$1")
        .bind(id)
        .fetch_one(&mut **tx)
        .await?;
    let project: bool = sqlx::query_scalar(
        "SELECT COALESCE((definition->>'project')::boolean,false) FROM app_resources WHERE id=$1",
    )
    .bind(id)
    .fetch_one(&mut **tx)
    .await?;
    require(
        count + extra as i64 <= if project { 200 } else { 20000 },
        "This source has reached its record limit (projects: 200; other sources: 20,000)",
    )
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Batch {
    records: Vec<Input>,
}
async fn import(
    State(s): State<AppState>,
    h: HeaderMap,
    Path((site, id)): Path<(String, Uuid)>,
    ApiJson(input): ApiJson<Batch>,
) -> ApiResult<Json<Value>> {
    origin(&s, &h)?;
    let a = crate::document_access::editor(&s, &h, &site).await?;
    require(
        !input.records.is_empty() && input.records.len() <= 100,
        "Import 1–100 records at a time",
    )?;
    let mut tx = s.pool.begin().await?;
    let (d, _) = load(&mut tx, &site, id).await?;
    let mut created = 0;
    for record in input.records {
        validate(&d, &record)?;
        if d.project.unwrap_or(false) {
            let existing: bool = sqlx::query_scalar(
                "SELECT EXISTS(SELECT 1 FROM app_records WHERE resource_id=$1 AND import_key=$2)",
            )
            .bind(id)
            .bind(hash(&serde_json::to_string(&record).unwrap()))
            .fetch_one(&mut *tx)
            .await?;
            if existing {
                continue;
            }
            crate::projects::unique_path(&mut tx, id, &d, &record, None).await?;
        }
        media(&mut tx, &site, &d, &record, &a).await?;
        created+=sqlx::query("INSERT INTO app_records(id,resource_id,document,principal,author,source_url,import_key) VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT(resource_id,import_key) WHERE import_key IS NOT NULL DO NOTHING").bind(Uuid::new_v4()).bind(id).bind(serde_json::to_value(&record).unwrap()).bind(principal(&a)).bind(&a.name).bind(&record.source_url).bind(hash(&serde_json::to_string(&record).unwrap())).execute(&mut *tx).await?.rows_affected();
    }
    capacity(&mut tx, id, 0).await?;
    sqlx::query("UPDATE app_resources SET rank_revision=rank_revision+1 WHERE id=$1")
        .bind(id)
        .execute(&mut *tx)
        .await?;
    tx.commit().await?;
    Ok(Json(json!({"created":created})))
}
pub async fn public_media(pool: &PgPool, url: &str) -> ApiResult<bool> {
    let game_rows=sqlx::query("SELECT id,site_id FROM app_resources WHERE definition->>'read'='public' AND EXISTS(SELECT 1 FROM jsonb_array_elements(COALESCE(definition->'game'->'actions','[]'::jsonb)) a WHERE a->>'imageUrl'=$1)").bind(url).fetch_all(pool).await?;
    for r in game_rows {
        if site_builder::published_resource(pool, &r.get::<String, _>("site_id"), r.get("id"))
            .await?
        {
            return Ok(true);
        }
    }
    let rows=sqlx::query("SELECT DISTINCT r.id,r.site_id FROM app_resources r JOIN app_records a ON a.resource_id=r.id CROSS JOIN LATERAL jsonb_array_elements(r.definition->'fields') f WHERE r.definition->>'read'='public' AND ((f->>'type' IN ('image','audio','video') AND a.document->'values'->>(f->>'id')=$1) OR (f->>'type' IN ('steps','gallery') AND EXISTS(SELECT 1 FROM jsonb_array_elements(CASE WHEN jsonb_typeof(a.document->'values'->(f->>'id'))='array' THEN a.document->'values'->(f->>'id') ELSE '[]'::jsonb END) item WHERE item->>'imageUrl'=$1)))").bind(url).fetch_all(pool).await?;
    for r in rows {
        if site_builder::published_resource(pool, &r.get::<String, _>("site_id"), r.get("id"))
            .await?
        {
            return Ok(true);
        }
    }
    Ok(false)
}
pub async fn upload_scope(
    s: &AppState,
    h: &HeaderMap,
    site: Option<String>,
    resource: Option<Uuid>,
) -> ApiResult<(Option<String>, Option<String>)> {
    let Some(id) = resource else {
        return Ok((accounts::upload_scope(s, h, site).await?, None));
    };
    let row = sqlx::query("SELECT site_id,definition FROM app_resources WHERE id=$1")
        .bind(id)
        .fetch_optional(&s.pool)
        .await?
        .ok_or_else(missing)?;
    let d: Definition =
        serde_json::from_value(row.get("definition")).map_err(|_| bad("Invalid source"))?;
    let actual: String = row.get("site_id");
    let a = document_access::require(s, h, &actual, false).await?;
    authorize(writable(&d, &a) && !d.conversations.unwrap_or(false))?;
    require(
        site.is_none_or(|v| v == actual),
        "Resource belongs to another website",
    )?;
    Ok((Some(actual), Some(principal(&a))))
}
async fn restricted_asset(
    conn: &mut sqlx::PgConnection,
    table: &str,
    id: Uuid,
) -> ApiResult<Option<String>> {
    require(
        ["media", "video_assets"].contains(&table),
        "Unsupported media table",
    )?;
    let row=sqlx::query(&format!("SELECT a.app_principal,r.definition->>'scope' AS scope FROM {table} a LEFT JOIN app_resources r ON r.id=a.app_resource_id WHERE a.id=$1")).bind(id).fetch_optional(conn).await?.ok_or_else(missing)?;
    if row.get::<Option<String>, _>("scope").as_deref() == Some("all") {
        Ok(None)
    } else {
        Ok(row.get("app_principal"))
    }
}
pub async fn private_asset(s: &AppState, h: &HeaderMap, table: &str, id: Uuid) -> ApiResult<()> {
    let actor = accounts::actor(s, h).await.ok();
    let mut conn = s.pool.acquire().await?;
    asset_access(&mut conn, table, id, actor.as_ref())
        .await
        .map_err(|e| {
            if e.0 == StatusCode::FORBIDDEN {
                missing()
            } else {
                e
            }
        })
}
async fn asset_access(
    conn: &mut sqlx::PgConnection,
    table: &str,
    id: Uuid,
    actor: Option<&accounts::Actor>,
) -> ApiResult<()> {
    if let Some(owner) = restricted_asset(conn, table, id).await? {
        let a = actor.ok_or_else(missing)?;
        authorize(a.role == "owner" || principal(a) == owner)?;
        return Ok(());
    }
    let row = sqlx::query(&format!(
        "SELECT app_resource_id,app_principal FROM {table} WHERE id=$1"
    ))
    .bind(id)
    .fetch_optional(&mut *conn)
    .await?
    .ok_or_else(missing)?;
    if let Some(source) = row.get::<Option<Uuid>, _>("app_resource_id") {
        let a = actor.ok_or_else(missing)?;
        let who = principal(a);
        if a.role == "owner"
            || a.role == "editor"
            || row.get::<Option<String>, _>("app_principal").as_deref() == Some(&who)
        {
            return Ok(());
        }
        let url = format!(
            "/api/{}/{id}",
            if table == "media" { "media" } else { "assets" }
        );
        // Draft-only/unattached media stays with its author and source editors. Sharing a live typed
        // attachment grants the same read access as its containing record, never an arbitrary UUID in text.
        let records=sqlx::query("SELECT a.document,a.principal,r.definition FROM app_records a JOIN app_resources r ON r.id=a.resource_id WHERE a.document::text LIKE '%'||$1||'%'")
            .bind(&url).fetch_all(&mut *conn).await?;
        for row in records {
            let d: Definition =
                serde_json::from_value(row.get("definition")).map_err(|_| bad("Invalid source"))?;
            let input: Input =
                serde_json::from_value(row.get("document")).map_err(|_| bad("Invalid record"))?;
            if (d.scope != "own" || row.get::<String, _>("principal") == who)
                && crate::structured::assets(&d, &input)
                    .iter()
                    .any(|(asset, _)| asset == &url)
            {
                return Ok(());
            }
        }
        let visible_profile:bool=sqlx::query_scalar("SELECT EXISTS(SELECT 1 FROM people_profiles p WHERE p.resource_id=$1 AND p.image_url=$2 AND p.discoverable AND (p.principal='legacy-owner' OR EXISTS(SELECT 1 FROM accounts WHERE id::text=p.principal AND active)) AND NOT EXISTS(SELECT 1 FROM people_decisions d WHERE d.resource_id=p.resource_id AND d.choice='block' AND ((d.actor=$3 AND d.target=p.principal) OR (d.target=$3 AND d.actor=p.principal))))")
            .bind(source).bind(url).bind(who).fetch_one(&mut *conn).await?;
        if !visible_profile {
            return Err(ApiError(
                StatusCode::FORBIDDEN,
                "This upload is private to its author".into(),
            ));
        }
    }
    Ok(())
}
pub async fn attach_asset(
    conn: &mut sqlx::PgConnection,
    table: &str,
    id: Uuid,
    a: &accounts::Actor,
) -> ApiResult<()> {
    asset_access(conn, table, id, Some(a)).await.map_err(|e| {
        if e.0 == StatusCode::NOT_FOUND {
            bad("Upload media before attaching it")
        } else {
            e
        }
    })
}
pub(crate) async fn locked_source(
    s: &AppState,
    h: &HeaderMap,
    site: &str,
    resource: Uuid,
    write: bool,
) -> ApiResult<(
    sqlx::Transaction<'static, sqlx::Postgres>,
    Definition,
    Option<accounts::Actor>,
    i64,
)> {
    if write {
        origin(s, h)?;
    }
    let actor = crate::document_access::require(s, h, site, false)
        .await
        .ok();
    if write && actor.is_none() {
        return Err(ApiError(
            StatusCode::UNAUTHORIZED,
            "Sign in to participate".into(),
        ));
    }
    let mut tx = s.pool.begin().await?;
    let row = sqlx::query(
        "SELECT definition,rank_revision FROM app_resources WHERE id=$1 AND site_id=$2 FOR UPDATE",
    )
    .bind(resource)
    .bind(site)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or_else(missing)?;
    let definition: Definition =
        serde_json::from_value(row.get("definition")).map_err(|_| bad("Invalid source"))?;
    if actor.is_none() {
        let published = site_builder::shared_definition(&mut *tx, site).await?;
        if definition.read != "public"
            || !published
                .is_some_and(|v| site_builder::resource_reachable(v, resource).unwrap_or(false))
        {
            return Err(ApiError(
                StatusCode::UNAUTHORIZED,
                "Sign in to read this entry".into(),
            ));
        }
    }
    Ok((tx, definition, actor, row.get("rank_revision")))
}

/// Atomic initial content for a newly created source; uses ordinary record/media contracts.
pub(crate) async fn seed_records(
    tx: &mut sqlx::Transaction<'_, sqlx::Postgres>,
    site: &str,
    id: Uuid,
    d: &Definition,
    records: Vec<Input>,
    record_ids: Vec<Uuid>,
    actor: &accounts::Actor,
) -> ApiResult<()> {
    require(records.len() <= 100, "Seed at most 100 entries per source")?;
    let count = records.len();
    require(
        record_ids.is_empty()
            || (record_ids.len() == count
                && record_ids.iter().collect::<HashSet<_>>().len() == count),
        "Record identities must be distinct and match the seed entries",
    )?;
    for (index, input) in records.into_iter().enumerate() {
        validate(d, &input)?;
        crate::projects::unique_path(tx, id, d, &input, None).await?;
        media(tx, site, d, &input, actor).await?;
        let record = record_ids.get(index).copied().unwrap_or_else(Uuid::new_v4);
        sqlx::query("INSERT INTO app_records(id,resource_id,document,principal,author,source_url) VALUES($1,$2,$3,$4,$5,$6)").bind(record).bind(id).bind(serde_json::to_value(&input).unwrap()).bind(principal(actor)).bind(&actor.name).bind(&input.source_url).execute(&mut **tx).await?;
        if d.features
            .as_ref()
            .is_some_and(|v| v.iter().any(|f| f == "ranking"))
        {
            sqlx::query(
                "INSERT INTO app_rankings(record_id,resource_id,position) VALUES($1,$2,$3)",
            )
            .bind(record)
            .bind(id)
            .bind((count - index) as i64)
            .execute(&mut **tx)
            .await?;
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn shared_contracts() {
        let cases: Vec<Value> =
            serde_json::from_str(include_str!("../../tests/fixtures/app-record-cases.json"))
                .unwrap();
        for c in cases {
            let valid = serde_json::from_value::<Definition>(c["definition"].clone())
                .ok()
                .and_then(|d| definition(&d).ok().map(|_| d))
                .and_then(|d| {
                    serde_json::from_value::<Input>(c["record"].clone())
                        .ok()
                        .and_then(|i| validate(&d, &i).ok())
                })
                .is_some();
            assert_eq!(valid, c["valid"].as_bool().unwrap(), "{}", c["name"]);
        }
    }
}
