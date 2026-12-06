//! The editor is a private, versioned site document interpreted by the same component kernel.
use crate::*;
use sqlx::Row;
pub const ID: &str = "studio-interface";
pub(crate) fn kernel() -> &'static Value {
    static KERNEL: std::sync::OnceLock<Value> = std::sync::OnceLock::new();
    KERNEL.get_or_init(|| {
        serde_json::from_str(include_str!("../../lib/studio-kernel.json")).expect("kernel contract")
    })
}
fn builtin() -> Value {
    serde_json::from_str(include_str!("../../lib/studio-interface.json"))
        .expect("bootstrap interface")
}
pub async fn access(s: &AppState, h: &HeaderMap, id: &str) -> ApiResult<()> {
    if id == ID {
        accounts::owner(s, h).await?;
    }
    Ok(())
}
pub fn validate(value: &Value) -> ApiResult<()> {
    site_builder::validate_document(value.clone())?;
    let k = kernel();
    if value["id"] != ID
        || value["collections"]
            .as_array()
            .is_some_and(|v| !v.is_empty())
        || value.get("pagePalace").is_some()
    {
        return Err(bad(
            "Use the private builder interface document without application data",
        ));
    }
    fn expand(site: &Value, blocks: &[Value], depth: usize) -> ApiResult<Vec<Value>> {
        if depth > 6 {
            return Err(bad("Interface nesting limit reached"));
        }
        blocks
            .iter()
            .map(|b| {
                if b["kind"] == "instance" {
                    let s = &b["settings"];
                    let root = site["snippets"]
                        .as_array()
                        .and_then(|ss| ss.iter().find(|v| v["id"] == s["snippetId"]))
                        .and_then(|v| v["versions"].as_array())
                        .and_then(|vs| vs.iter().find(|v| v["version"] == s["snippetVersion"]))
                        .map(|v| v["root"].clone())
                        .ok_or_else(|| bad("Missing interface component version"))?;
                    let mut result = expand(site, &[root], depth + 1)?.remove(0);
                    if let Some(overrides) = s["appearance"].as_object() {
                        let mut appearance = result["settings"]["appearance"]
                            .as_object()
                            .cloned()
                            .unwrap_or_default();
                        appearance.extend(overrides.clone());
                        result["settings"]["appearance"] = json!(appearance);
                    }
                    Ok(result)
                } else {
                    let mut result = b.clone();
                    result["children"] = json!(expand(
                        site,
                        b["children"].as_array().map(Vec::as_slice).unwrap_or(&[]),
                        depth + 1
                    )?);
                    Ok(result)
                }
            })
            .collect()
    }
    fn visit(
        k: &Value,
        items: &[Value],
        frame: &str,
        counts: &mut std::collections::HashMap<String, usize>,
    ) -> ApiResult<()> {
        for b in items {
            if b["settings"]["appearance"]["device"]
                .as_str()
                .is_some_and(|v| v != "all")
            {
                return Err(bad(
                    "Workspace panels must be available on every screen size",
                ));
            }
            match b["kind"].as_str().unwrap_or("") {
                "interface-part" => {
                    let part = b["settings"]["interfacePart"].as_str().unwrap_or("");
                    if !k["frames"][frame]
                        .as_array()
                        .is_some_and(|a| a.iter().any(|v| v == part))
                    {
                        return Err(bad("Choose a panel belonging to its workspace frame"));
                    }
                    *counts.entry(part.into()).or_default() += 1;
                }
                "interface-frame" => {
                    if frame != "canvas" || b["settings"]["interfaceFrame"] != "canvas-panes" {
                        return Err(bad("Workspace frames cannot recursively embed themselves"));
                    }
                    *counts.entry("canvas-panes".into()).or_default() += 1;
                    visit(
                        k,
                        b["children"].as_array().map(Vec::as_slice).unwrap_or(&[]),
                        "canvas-panes",
                        counts,
                    )?;
                }
                "heading" | "markdown" | "quote" | "callout" | "divider" => {
                    if b["children"].as_array().is_some_and(|v| !v.is_empty()) {
                        return Err(bad("Interface writing cannot hide workspace panels"));
                    }
                }
                _ => {
                    return Err(bad(
                        "Use functional workspace panels or simple writing in the interface",
                    ));
                }
            }
        }
        Ok(())
    }
    for (name, contract) in k["surfaces"].as_object().unwrap() {
        let page = value["pages"]
            .as_array()
            .and_then(|ps| ps.iter().find(|p| p["path"] == contract["path"]))
            .ok_or_else(|| bad(&format!("Keep the {name} interface page")))?;
        let mut raw = Vec::new();
        if let Some(t) = value["templates"]
            .as_array()
            .and_then(|ts| ts.iter().find(|t| t["id"] == page["templateId"]))
        {
            raw.extend(t["blocks"].as_array().unwrap().clone());
        }
        raw.extend(page["blocks"].as_array().unwrap().clone());
        let blocks = expand(value, &raw, 0)?;
        if blocks.len() != 1
            || blocks[0]["kind"] != "interface-frame"
            || blocks[0]["settings"]["interfaceFrame"] != contract["frame"]
            || blocks[0]["settings"]["appearance"]["device"]
                .as_str()
                .is_some_and(|v| v != "all")
        {
            return Err(bad(
                "Keep the required root workspace frame on each interface page",
            ));
        }
        let frame = contract["frame"].as_str().unwrap();
        let mut counts = std::collections::HashMap::new();
        visit(
            k,
            blocks[0]["children"]
                .as_array()
                .map(Vec::as_slice)
                .unwrap_or(&[]),
            frame,
            &mut counts,
        )?;
        let mut required = k["frames"][frame].as_array().unwrap().clone();
        if name == "canvas" {
            required.extend(k["frames"]["canvas-panes"].as_array().unwrap().clone());
        }
        if required
            .iter()
            .any(|p| counts.get(p.as_str().unwrap()) != Some(&1))
        {
            return Err(bad("Keep exactly one of every required workspace panel"));
        }
    }
    Ok(())
}
pub async fn seed(s: &AppState) -> ApiResult<()> {
    let value = builtin();
    validate(&value)?;
    let mut tx = s.pool.begin().await?;
    sqlx::query("INSERT INTO site_projects(id,draft) VALUES($1,$2) ON CONFLICT DO NOTHING")
        .bind(ID)
        .bind(&value)
        .execute(&mut *tx)
        .await?;
    sqlx::query("INSERT INTO site_versions(site_id,revision,definition) SELECT id,revision,draft FROM site_projects WHERE id=$1 ON CONFLICT DO NOTHING").bind(ID).execute(&mut *tx).await?;
    sqlx::query("INSERT INTO workspace_interface(site_id,active_revision) SELECT id,revision FROM site_projects WHERE id=$1 ON CONFLICT DO NOTHING").bind(ID).execute(&mut *tx).await?;
    tx.commit().await?;
    Ok(())
}
pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/api/workspace/interface", get(runtime))
        .route("/api/admin/workspace/interface", get(status))
        .route("/api/admin/workspace/interface/activate", post(activate))
        .route("/api/admin/workspace/interface/reset", post(reset))
}
#[derive(Deserialize, Default)]
#[serde(deny_unknown_fields)]
struct Selection {
    revision: Option<i64>,
}
async fn runtime(
    State(s): State<AppState>,
    h: HeaderMap,
    ApiQuery(q): ApiQuery<Selection>,
) -> ApiResult<Json<Value>> {
    accounts::actor(&s, &h).await?;
    if q.revision.is_some() {
        accounts::owner(&s, &h).await?;
    }
    let active: i64 =
        sqlx::query_scalar("SELECT active_revision FROM workspace_interface WHERE singleton")
            .fetch_one(&s.pool)
            .await?;
    let revision = q.revision.unwrap_or(active);
    let value: Value =
        sqlx::query_scalar("SELECT definition FROM site_versions WHERE site_id=$1 AND revision=$2")
            .bind(ID)
            .bind(revision)
            .fetch_optional(&s.pool)
            .await?
            .ok_or_else(missing)?;
    validate(&value)?;
    Ok(Json(
        json!({"definition":value,"revision":revision,"activeRevision":active,"preview":q.revision.is_some()}),
    ))
}
async fn status(State(s): State<AppState>, h: HeaderMap) -> ApiResult<Json<Value>> {
    accounts::owner(&s, &h).await?;
    let row=sqlx::query("SELECT p.revision,p.draft,i.active_revision,i.previous_revision FROM workspace_interface i JOIN site_projects p ON p.id=i.site_id WHERE singleton").fetch_one(&s.pool).await?;
    let draft: Value = row.get("draft");
    let error = validate(&draft).err().map(|e| e.1);
    Ok(Json(
        json!({"record":{"id":ID,"draft":draft,"revision":row.get::<i64,_>("revision"),"publishedRevision":null},"activeRevision":row.get::<i64,_>("active_revision"),"previousRevision":row.get::<Option<i64>,_>("previous_revision"),"error":error}),
    ))
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
struct Activation {
    revision: i64,
    active_revision: i64,
}
async fn activate(
    State(s): State<AppState>,
    h: HeaderMap,
    ApiJson(q): ApiJson<Activation>,
) -> ApiResult<Json<Value>> {
    origin(&s, &h)?;
    accounts::owner(&s, &h).await?;
    let mut tx = s.pool.begin().await?;
    // Same lock order as draft saving; active/previous snapshots cannot be pruned underneath us.
    sqlx::query("SELECT id FROM site_projects WHERE id=$1 FOR UPDATE")
        .bind(ID)
        .fetch_one(&mut *tx)
        .await?;
    let value: Value =
        sqlx::query_scalar("SELECT definition FROM site_versions WHERE site_id=$1 AND revision=$2")
            .bind(ID)
            .bind(q.revision)
            .fetch_optional(&mut *tx)
            .await?
            .ok_or_else(missing)?;
    validate(&value)?;
    let row=sqlx::query("UPDATE workspace_interface SET previous_revision=CASE WHEN active_revision<>$1 THEN active_revision ELSE previous_revision END,active_revision=$1 WHERE singleton AND active_revision=$2 RETURNING active_revision").bind(q.revision).bind(q.active_revision).fetch_optional(&mut *tx).await?;
    if row.is_none() {
        return Err(ApiError(
            StatusCode::CONFLICT,
            "The active interface changed; refresh before activating".into(),
        ));
    }
    tx.commit().await?;
    Ok(Json(json!({"activeRevision":q.revision})))
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Reset {
    revision: i64,
}
async fn reset(
    State(s): State<AppState>,
    h: HeaderMap,
    ApiJson(q): ApiJson<Reset>,
) -> ApiResult<Json<Value>> {
    origin(&s, &h)?;
    let actor = accounts::owner(&s, &h).await?;
    let value = builtin();
    let mut tx = s.pool.begin().await?;
    let row=sqlx::query("UPDATE site_projects SET draft=$3,revision=revision+1,updated_at=now() WHERE id=$1 AND revision=$2 RETURNING revision").bind(ID).bind(q.revision).bind(&value).fetch_optional(&mut *tx).await?.ok_or_else(||ApiError(StatusCode::CONFLICT,"The draft changed; refresh before resetting".into()))?;
    let revision: i64 = row.get("revision");
    site_builder::snapshot(&mut tx, ID, revision, &value, actor.account_id).await?;
    tx.commit().await?;
    Ok(Json(json!({"revision":revision})))
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn shared_activation_contract() {
        let cases: Vec<Value> = serde_json::from_str(include_str!(
            "../../tests/fixtures/interface-contracts.json"
        ))
        .unwrap();
        for case in cases {
            let mut site = builtin();
            for patch in case["patches"].as_array().unwrap() {
                *site.pointer_mut(patch["path"].as_str().unwrap()).unwrap() =
                    patch["value"].clone();
            }
            assert_eq!(
                validate(&site).is_ok(),
                case["valid"].as_bool().unwrap(),
                "{}",
                case["name"]
            );
        }
    }
    #[test]
    fn private_interface_accepts_pinned_workspace_templates() {
        let mut site = builtin();
        let blocks = site["pages"][0]["blocks"].take();
        site["templates"] = json!([{"id":"workspace","name":"Workspace","blocks":blocks,"navigation":[],"navigationStyle":"inherit","composition":"stack"}]);
        site["pages"][0]["blocks"] = json!([]);
        site["pages"][0]["templateId"] = json!("workspace");
        assert!(validate(&site).is_ok());
    }
    #[test]
    fn linked_appearance_cannot_hide_required_panels() {
        let mut site = builtin();
        let root = site["pages"][0]["blocks"][0].clone();
        site["snippets"] = json!([{"id":"workspace","name":"Workspace","description":"","versions":[{"version":1,"root":root,"inputs":[]}]}]);
        let mut instance = root.clone();
        instance["kind"] = json!("instance");
        instance["id"] = json!("linked-workspace");
        instance["children"] = json!([]);
        instance["settings"] = json!({"snippetId":"workspace","snippetVersion":1});
        site["pages"][0]["blocks"] = json!([instance]);
        assert!(validate(&site).is_ok());
        site["pages"][0]["blocks"][0]["settings"]["appearance"] = json!({"device":"mobile"});
        assert!(validate(&site).is_err());
    }
}
