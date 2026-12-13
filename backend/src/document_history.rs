//! Human-readable editing sessions. Optimistic revisions remain independent.
use crate::*;
use sqlx::Row;
pub fn managed(id: &str) -> bool {
    !["main", "studio-interface"].contains(&id)
}
fn shape(v: &Value) -> Value {
    match v {
        Value::Array(a) => Value::Array(a.iter().map(shape).collect()),
        Value::Object(o) => Value::Object(
            o.iter()
                .filter(|(k, _)| {
                    ![
                        "title",
                        "text",
                        "imageUrl",
                        "href",
                        "description",
                        "presentation",
                    ]
                    .contains(&k.as_str())
                })
                .map(|(k, v)| (k.clone(), shape(v)))
                .collect(),
        ),
        _ => v.clone(),
    }
}
fn change(before: &Value, after: &Value) -> (String, String, String) {
    for (key, label) in [
        ("theme", "Changed appearance"),
        ("navigation", "Changed navigation"),
        ("templates", "Changed reusable designs"),
        ("snippets", "Changed reusable components"),
        ("pagePalace", "Arranged pages"),
    ] {
        if before[key] != after[key] {
            return (key.into(), key.into(), label.into());
        }
    }
    for key in ["pages", "collections"] {
        let empty = Vec::new();
        let a = before[key].as_array().unwrap_or(&empty);
        let b = after[key].as_array().unwrap_or(&empty);
        let changed: Vec<_> = b
            .iter()
            .filter(|page| {
                a.iter().find(|p| p["id"] == page["id"]).is_none_or(|old| {
                    let mut old = old.clone();
                    let mut next = (*page).clone();
                    if old["spatial"].is_null() || next["spatial"].is_null() {
                        if let Some(o) = old.as_object_mut() {
                            o.remove("spatial");
                        }
                        if let Some(o) = next.as_object_mut() {
                            o.remove("spatial");
                        }
                    }
                    old != next
                })
            })
            .collect();
        let same_ids = a.len() == b.len() && a.iter().zip(b).all(|(x, y)| x["id"] == y["id"]);
        if !same_ids || changed.len() > 1 {
            return (key.into(), "structure".into(), format!("Reorganised {key}"));
        }
        if let Some(page) = changed.first() {
            let old = a.iter().find(|p| p["id"] == page["id"]).unwrap();
            let mut old_shape = old.clone();
            let mut new_shape = (*page).clone();
            if old["spatial"].is_null() || page["spatial"].is_null() {
                if let Some(o) = old_shape.as_object_mut() {
                    o.remove("spatial");
                }
                if let Some(o) = new_shape.as_object_mut() {
                    o.remove("spatial");
                }
            }
            // Entry values are content. Field/schema edits remain structural.
            if key == "collections" {
                if let Some(o) = old_shape.as_object_mut() {
                    o.remove("items");
                }
                if let Some(o) = new_shape.as_object_mut() {
                    o.remove("items");
                }
            }
            let kind = if shape(&old_shape) == shape(&new_shape) {
                "writing"
            } else {
                "layout"
            };
            let title = page["title"]
                .as_str()
                .or_else(|| page["name"].as_str())
                .unwrap_or("page");
            return (
                format!("{key}/{}", page["id"].as_str().unwrap_or("")),
                kind.into(),
                format!(
                    "{} {}",
                    if kind == "writing" {
                        "Edited"
                    } else {
                        "Updated layout of"
                    },
                    title
                ),
            );
        }
    }
    (
        "document".into(),
        "details".into(),
        "Updated document details".into(),
    )
}
/// The caller holds the project row lock. An author/task change, two-minute pause
/// or ten-minute session cap creates a boundary. Initial and restored versions
/// remain immutable; returning to old work always starts a fresh editing session.
pub async fn save(
    tx: &mut sqlx::PgConnection,
    id: &str,
    revision: i64,
    value: &Value,
    author: Option<Uuid>,
) -> ApiResult<()> {
    if !managed(id) {
        return Ok(());
    }
    let previous=sqlx::query("SELECT h.*,p.history_restored FROM site_projects p LEFT JOIN document_history h ON h.site_id=p.id AND h.revision=p.history_revision WHERE p.id=$1").bind(id).fetch_one(&mut *tx).await?;
    let old: Option<Value> = previous.try_get("definition").ok();
    // Normalise optional fields/defaults through the same contract as the editor.
    let equal = old
        .as_ref()
        .is_some_and(|old| site_builder::equivalent(old, value));
    if equal {
        return Ok(());
    }
    let (scope, kind, label) = old
        .as_ref()
        .map(|old| {
            change(
                &site_builder::normalised(old).unwrap_or_else(|_| old.clone()),
                &site_builder::normalised(value).unwrap_or_else(|_| value.clone()),
            )
        })
        .unwrap_or((String::new(), "created".into(), "Initial version".into()));
    let current: Option<i64> = previous.try_get("revision").ok();
    let within = previous
        .try_get::<chrono::DateTime<chrono::Utc>, _>("updated_at")
        .ok()
        .is_some_and(|t| chrono::Utc::now() - t < chrono::Duration::minutes(2))
        && previous
            .try_get::<chrono::DateTime<chrono::Utc>, _>("created_at")
            .ok()
            .is_some_and(|t| chrono::Utc::now() - t < chrono::Duration::minutes(10));
    let group = current.is_some()
        && within
        && !previous.get::<bool, _>("history_restored")
        && previous.get::<Option<Uuid>, _>("author_id") == author
        && previous.get::<String, _>("scope") == scope
        && previous.get::<String, _>("kind") == kind;
    let pointer = if group { current.unwrap() } else { revision };
    if group {
        sqlx::query("UPDATE document_history SET last_revision=$3,definition=$4,label=$5,updated_at=now() WHERE site_id=$1 AND revision=$2").bind(id).bind(pointer).bind(revision).bind(value).bind(label).execute(&mut *tx).await?;
    } else {
        sqlx::query("INSERT INTO document_history(site_id,revision,last_revision,definition,author_id,scope,kind,label) VALUES($1,$2,$2,$3,$4,$5,$6,$7)").bind(id).bind(revision).bind(value).bind(author).bind(scope).bind(kind).bind(label).execute(&mut *tx).await?;
    }
    sqlx::query("UPDATE site_projects SET history_revision=$2,history_restored=false WHERE id=$1")
        .bind(id)
        .bind(pointer)
        .execute(&mut *tx)
        .await?;
    sqlx::query("DELETE FROM document_history WHERE site_id=$1 AND revision NOT IN(SELECT revision FROM document_history WHERE site_id=$1 ORDER BY revision DESC LIMIT 50) AND revision<>$2 AND revision<>(SELECT min(revision) FROM document_history WHERE site_id=$1)").bind(id).bind(pointer).execute(&mut *tx).await?;
    Ok(())
}
pub async fn versions(s: &AppState, id: &str) -> ApiResult<Value> {
    let rows=sqlx::query("SELECT h.*,coalesce(a.display_name,'Owner') AS author,h.revision=p.history_revision AS current,p.history_restored AND h.revision=p.history_revision AS history_restored FROM document_history h JOIN site_projects p ON p.id=h.site_id LEFT JOIN accounts a ON a.id=h.author_id WHERE h.site_id=$1 ORDER BY h.revision DESC").bind(id).fetch_all(&s.pool).await?;
    Ok(
        json!({"versions":rows.iter().map(|r|json!({"revision":r.get::<i64,_>("revision"),"savedRevision":r.get::<i64,_>("last_revision"),"createdAt":r.get::<chrono::DateTime<chrono::Utc>,_>("created_at"),"updatedAt":r.get::<chrono::DateTime<chrono::Utc>,_>("updated_at"),"author":r.get::<String,_>("author"),"label":r.get::<String,_>("label"),"current":r.get::<bool,_>("current"),"restored":r.get::<bool,_>("history_restored")})).collect::<Vec<_>>() }),
    )
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn initial_generated_positions_do_not_turn_writing_into_a_layout_session() {
        let a = json!({"pages":[{"id":"home","title":"Home","blocks":[{"id":"note","kind":"markdown","text":"Old"}]},{"id":"other","title":"Other","blocks":[]}]});
        let mut b = a.clone();
        b["pages"][0]["blocks"][0]["text"] = json!("New");
        for page in b["pages"].as_array_mut().unwrap() {
            page["spatial"] = json!({"x":0,"z":0,"ports":{}});
        }
        assert_eq!(change(&a, &b).0, "pages/home");
        assert_eq!(change(&a, &b).1, "writing");
    }
    #[test]
    fn editing_tasks_separate_writing_layout_and_appearance() {
        let a = json!({"pages":[{"id":"home","title":"Home","blocks":[{"id":"text","kind":"markdown","text":"old","children":[]}]}]});
        let mut b = a.clone();
        b["pages"][0]["blocks"][0]["text"] = json!("new");
        assert_eq!(change(&a, &b).1, "writing");
        b["pages"][0]["blocks"]
            .as_array_mut()
            .unwrap()
            .push(json!({"id":"image","kind":"image"}));
        assert_eq!(change(&a, &b).1, "layout");
        b["theme"] = json!({"background":"#123456"});
        assert_eq!(change(&a, &b).0, "theme");
    }
}
