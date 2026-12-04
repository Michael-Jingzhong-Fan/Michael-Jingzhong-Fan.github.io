//! Explicit, owner-reviewed content transport. Installation always creates a new private site.
use crate::*;
use axum::extract::{Path, Query};
use base64::Engine;
use sqlx::Row;
use std::collections::BTreeSet;
pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/api/admin/sites/{site}/content-package", get(export))
        .route(
            "/api/admin/content-packages/install",
            post(install).layer(DefaultBodyLimit::max(4 * 1024 * 1024)),
        )
}
#[derive(Default, Deserialize)]
#[serde(default, deny_unknown_fields)]
struct Options {
    entries: bool,
}
fn references(v: &Value, result: &mut BTreeSet<String>) {
    match v {
        Value::String(s) => {
            // Uploaded assets can occur inside Markdown, not only in dedicated image fields.
            for prefix in ["/api/media/", "/api/assets/"] {
                for (offset, _) in s.match_indices(prefix) {
                    let end = offset + prefix.len() + 36;
                    if let Some(url) = s.get(offset..end) {
                        let raw = &url[prefix.len()..];
                        if Uuid::parse_str(raw).is_ok_and(|id| id.to_string() == raw) {
                            result.insert(url.to_owned());
                        }
                    }
                }
            }
        }
        Value::Array(a) => {
            for v in a {
                references(v, result)
            }
        }
        Value::Object(o) => {
            for v in o.values() {
                references(v, result)
            }
        }
        _ => {}
    }
}
async fn export(
    State(s): State<AppState>,
    h: HeaderMap,
    Path(site): Path<String>,
    Query(options): Query<Options>,
) -> ApiResult<Json<Value>> {
    let actor = accounts::owner(&s, &h).await?;
    let document: Value = sqlx::query_scalar("SELECT draft FROM site_projects WHERE id=$1")
        .bind(&site)
        .fetch_optional(&s.pool)
        .await?
        .ok_or_else(missing)?;
    let rows = sqlx::query("SELECT id,definition FROM app_resources WHERE site_id=$1 ORDER BY id")
        .bind(&site)
        .fetch_all(&s.pool)
        .await?;
    let mut resources = Vec::new();
    let mut imported = BTreeSet::new();
    let mut palaces = Vec::new();
    for row in rows {
        let id: Uuid = row.get("id");
        let definition: Value = row.get("definition");
        let rows = if options.entries {
            sqlx::query("SELECT id,document FROM app_records WHERE resource_id=$1 AND ($2=false OR principal=$3) ORDER BY created_at,id LIMIT 101").bind(id).bind(definition["scope"]=="own").bind(records::principal(&actor)).fetch_all(&s.pool).await?
        } else {
            vec![]
        };
        records::require(
            rows.len() <= 100,
            "This source has more than 100 entries. Export design only or split the source before transferring it.",
        )?;
        let ids = rows
            .iter()
            .map(|r| r.get::<Uuid, _>("id"))
            .collect::<Vec<_>>();
        for id in &ids {
            imported.insert(*id);
        }
        let mut source = json!({"id":id,"definition":definition,"recordIds":ids,"records":rows.iter().map(|r|r.get::<Value,_>("document")).collect::<Vec<_>>()});
        if definition["telemetry"] == true {
            let config: Option<Value> =
                sqlx::query_scalar("SELECT document FROM telemetry_settings WHERE resource_id=$1")
                    .bind(id)
                    .fetch_optional(&s.pool)
                    .await?;
            source["telemetryConfig"] = config
                .unwrap_or_else(|| serde_json::to_value(crate::telemetry::defaults()).unwrap());
        }
        resources.push(source);
        let key = if definition["scope"] == "own" {
            records::principal(&actor)
        } else {
            String::new()
        };
        let layout: Option<Value> = sqlx::query_scalar(
            "SELECT document FROM palace_layouts WHERE resource_id=$1 AND principal=$2",
        )
        .bind(id)
        .bind(key)
        .fetch_optional(&s.pool)
        .await?;
        if let Some(mut layout) = layout {
            if let Some(p) = layout["placements"].as_object_mut() {
                p.retain(|id, _| Uuid::parse_str(id).is_ok_and(|id| imported.contains(&id)));
            }
            palaces.push(json!({"resourceId":id,"layout":layout}));
        }
    }
    let mut links = Vec::new();
    if options.entries {
        let rows = sqlx::query(
            "SELECT from_record,to_record,label FROM record_links WHERE from_record=ANY($1)",
        )
        .bind(imported.iter().copied().collect::<Vec<_>>())
        .fetch_all(&s.pool)
        .await?;
        for row in rows {
            let to: Uuid = row.get("to_record");
            if imported.contains(&to) {
                links.push(json!({"from":row.get::<Uuid,_>("from_record"),"to":to,"label":row.get::<String,_>("label")}));
            }
        }
    }
    records::require(
        links.len() <= 500,
        "Select fewer connected entries for one content package",
    )?;
    let mut urls = BTreeSet::new();
    references(&document, &mut urls);
    references(&json!(resources), &mut urls);
    records::require(
        urls.len() <= 100,
        "At most 100 uploaded assets per content package",
    )?;
    let mut assets = Vec::new();
    let mut bytes = 0;
    for url in urls {
        let id = url
            .rsplit('/')
            .next()
            .and_then(|v| Uuid::parse_str(v).ok())
            .ok_or_else(|| bad("Use canonical uploaded media references"))?;
        let image = url.starts_with("/api/media/");
        records::private_asset(&s, &h, if image { "media" } else { "video_assets" }, id).await?;
        let mime = if image {
            "image/jpeg".to_string()
        } else {
            sqlx::query_scalar("SELECT mime FROM video_assets WHERE id=$1")
                .bind(id)
                .fetch_optional(&s.pool)
                .await?
                .ok_or_else(missing)?
        };
        let extension = if image {
            "jpg"
        } else {
            assets::extension(&mime)
        };
        let data = tokio::fs::read(s.config.upload_dir.join(format!("{id}.{extension}")))
            .await
            .map_err(|_| bad("A referenced upload is unavailable"))?;
        bytes += data.len();
        records::require(
            bytes <= 8 * 1024 * 1024,
            "This content package exceeds 8 MiB of uploaded media. Transfer a smaller website or use a database/upload backup for a full installation copy.",
        )?;
        assets.push(json!({"url":url,"mime":mime,"data":base64::engine::general_purpose::STANDARD.encode(data)}));
    }
    let package = json!({"format":"in-between-content","schemaVersion":1,"site":document,"resources":resources,"links":links,"palaces":palaces,"assets":assets});
    records::require(
        serde_json::to_vec(&package).unwrap().len() <= 14 * 1024 * 1024,
        "Content package is too large",
    )?;
    Ok(Json(package))
}
async fn install(
    State(s): State<AppState>,
    h: HeaderMap,
    ApiJson(input): ApiJson<Value>,
) -> ApiResult<Json<Value>> {
    accounts::owner(&s, &h).await?;
    origin(&s, &h)?;
    let mut value = input;
    records::require(
        value["resources"].is_array(),
        "Choose a reviewed content package",
    )?;
    if let Some(resources) = value["resources"].as_array_mut() {
        for r in resources {
            r["definition"]["read"] = json!("workspace");
        }
    }
    let kit: site_builder::SiteKit =
        serde_json::from_value(value).map_err(|_| bad("Invalid content package structure"))?;
    site_builder::create_kit(State(s), h, ApiJson(kit)).await
}
