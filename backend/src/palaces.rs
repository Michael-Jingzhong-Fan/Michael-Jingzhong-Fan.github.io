use crate::*;
use axum::extract::Path;
use records::{authorize, principal, require};
use sqlx::Row;
#[derive(Serialize, Deserialize, Clone)]
#[serde(deny_unknown_fields)]
pub struct Room {
    pub id: String,
    pub name: String,
    pub width: f64,
    pub depth: f64,
    pub style: String,
}
#[derive(Serialize, Deserialize, Clone)]
#[serde(deny_unknown_fields)]
pub struct Door {
    pub from: String,
    pub to: String,
}
#[derive(Serialize, Deserialize, Clone)]
#[serde(deny_unknown_fields)]
pub struct Placement {
    pub room: String,
    pub x: f64,
    pub z: f64,
    pub yaw: f64,
}
#[derive(Serialize, Deserialize, Clone)]
#[serde(deny_unknown_fields)]
pub struct Layout {
    pub rooms: Vec<Room>,
    pub doors: Vec<Door>,
    pub placements: std::collections::BTreeMap<Uuid, Placement>,
}
pub(crate) fn validate(l: &Layout) -> ApiResult<()> {
    let ids = l
        .rooms
        .iter()
        .map(|r| r.id.as_str())
        .collect::<std::collections::HashSet<_>>();
    let doors = l
        .doors
        .iter()
        .map(|d| {
            if d.from < d.to {
                (&d.from, &d.to)
            } else {
                (&d.to, &d.from)
            }
        })
        .collect::<std::collections::HashSet<_>>();
    require(
        !l.rooms.is_empty()
            && l.rooms.len() <= 12
            && ids.len() == l.rooms.len()
            && l.doors.len() <= 24
            && doors.len() == l.doors.len()
            && l.placements.len() <= 500
            && l.rooms.iter().all(|r| {
                content::address(&r.id)
                    && !r.name.trim().is_empty()
                    && r.name.chars().count() <= 80
                    && !r.name.contains('\0')
                    && (6.0..=20.0).contains(&r.width)
                    && (6.0..=20.0).contains(&r.depth)
                    && ["gallery", "garden", "library"].contains(&r.style.as_str())
            })
            && l.doors.iter().all(|d| {
                d.from != d.to && ids.contains(d.from.as_str()) && ids.contains(d.to.as_str())
            })
            && l.placements.values().all(|p| {
                ids.contains(p.room.as_str())
                    && p.x.is_finite()
                    && p.z.is_finite()
                    && p.yaw.is_finite()
                    && p.x.abs() <= 9.0
                    && p.z.abs() <= 9.0
                    && p.yaw.abs() <= std::f64::consts::TAU
                    && l.rooms.iter().find(|r| r.id == p.room).is_some_and(|r| {
                        p.x.abs() <= r.width / 2.0 - 0.5 && p.z.abs() <= r.depth / 2.0 - 0.5
                    })
            }),
        "Use up to 12 rooms, 24 valid doorways and 500 bounded memory placements",
    )
}
pub fn routes() -> Router<AppState> {
    Router::new()
        .route(
            "/api/sites/{site}/resources/{resource}/palace",
            get(read).put(save),
        )
        .route(
            "/api/sites/{site}/resources/{resource}/palace/publish",
            post(publish),
        )
}
fn key(d: &records::Definition, a: &Option<accounts::Actor>) -> String {
    if d.scope == "own" {
        a.as_ref().map(principal).unwrap_or_default()
    } else {
        String::new()
    }
}
fn can_edit(d: &records::Definition, a: &Option<accounts::Actor>) -> bool {
    a.as_ref().is_some_and(|a| {
        records::writable(d, a) && (d.scope == "own" || a.role == "owner" || a.role == "editor")
    })
}
async fn read(
    State(s): State<AppState>,
    h: HeaderMap,
    Path((site, resource)): Path<(String, Uuid)>,
) -> ApiResult<Json<Value>> {
    let (mut tx, d, a, _) = records::locked_source(&s, &h, &site, resource, false).await?;
    let k = key(&d, &a);
    let row = sqlx::query("SELECT * FROM palace_layouts WHERE resource_id=$1 AND principal=$2")
        .bind(resource)
        .bind(k)
        .fetch_optional(&mut *tx)
        .await?;
    let edit = can_edit(&d, &a);
    let (layout, revision, draft) = if let Some(row) = row {
        let live: Option<Value> = row.get("published");
        let document: Value = row.get("document");
        (
            if edit {
                Some(document.clone())
            } else {
                live.clone()
            },
            row.get::<i64, _>("revision"),
            edit && live.as_ref() != Some(&document),
        )
    } else {
        (None, 0, false)
    };
    Ok(Json(
        json!({"layout":layout,"revision":revision,"canEdit":edit,"draft":draft}),
    ))
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Save {
    revision: i64,
    layout: Layout,
}
async fn save(
    State(s): State<AppState>,
    h: HeaderMap,
    Path((site, resource)): Path<(String, Uuid)>,
    ApiJson(mut input): ApiJson<Save>,
) -> ApiResult<Json<Value>> {
    origin(&s, &h)?;
    let (mut tx, d, a, _) = records::locked_source(&s, &h, &site, resource, true).await?;
    authorize(can_edit(&d, &a))?;
    validate(&input.layout)?;
    let k = key(&d, &a);
    let old: Option<i64> = sqlx::query_scalar(
        "SELECT revision FROM palace_layouts WHERE resource_id=$1 AND principal=$2 FOR UPDATE",
    )
    .bind(resource)
    .bind(&k)
    .fetch_optional(&mut *tx)
    .await?;
    records::conflict(old.unwrap_or(0), input.revision)?;
    let rows = sqlx::query("SELECT id,principal FROM app_records WHERE resource_id=$1")
        .bind(resource)
        .fetch_all(&mut *tx)
        .await?;
    let allowed = rows
        .iter()
        .filter(|r| d.scope != "own" || r.get::<String, _>("principal") == k)
        .map(|r| r.get::<Uuid, _>("id"))
        .collect::<std::collections::HashSet<_>>();
    input.layout.placements.retain(|id, _| allowed.contains(id));
    sqlx::query("INSERT INTO palace_layouts(resource_id,principal,document) VALUES($1,$2,$3) ON CONFLICT(resource_id,principal) DO UPDATE SET document=excluded.document,revision=palace_layouts.revision+1").bind(resource).bind(k).bind(serde_json::to_value(&input.layout).unwrap()).execute(&mut *tx).await?;
    tx.commit().await?;
    Ok(Json(
        json!({"revision":input.revision+1,"layout":input.layout}),
    ))
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Revision {
    revision: i64,
}
async fn publish(
    State(s): State<AppState>,
    h: HeaderMap,
    Path((site, resource)): Path<(String, Uuid)>,
    ApiJson(input): ApiJson<Revision>,
) -> ApiResult<StatusCode> {
    origin(&s, &h)?;
    let (mut tx, d, a, _) = records::locked_source(&s, &h, &site, resource, true).await?;
    authorize(can_edit(&d, &a))?;
    let changed=sqlx::query("UPDATE palace_layouts SET published=document,revision=revision+1 WHERE resource_id=$1 AND principal=$2 AND revision=$3").bind(resource).bind(key(&d,&a)).bind(input.revision).execute(&mut *tx).await?;
    records::conflict(changed.rows_affected() as i64, 1)?;
    tx.commit().await?;
    Ok(StatusCode::NO_CONTENT)
}
