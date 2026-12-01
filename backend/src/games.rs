//! Declarative, server-authoritative per-account games. No client-supplied balances or clocks.
use crate::*;
use axum::extract::Path;
use records::{authorize, conflict, principal, require};
use sqlx::Row;
use std::collections::{BTreeMap, HashSet};
type Amounts = BTreeMap<String, i64>;
#[derive(Clone, Deserialize, Serialize, PartialEq)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct Definition {
    name: String,
    description: String,
    resources: Vec<Resource>,
    actions: Vec<Action>,
    score_resource: String,
}
#[derive(Clone, Deserialize, Serialize, PartialEq)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
struct Resource {
    id: String,
    name: String,
    kind: String,
    initial: i64,
    cap: i64,
    per_hour: i64,
}
#[derive(Clone, Deserialize, Serialize, PartialEq)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
struct Action {
    id: String,
    name: String,
    description: String,
    category: String,
    seconds: i64,
    costs: Amounts,
    rewards: Amounts,
    requires: Amounts,
    #[serde(skip_serializing_if = "Option::is_none")]
    max_completions: Option<i64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    production: Option<Amounts>,
    #[serde(skip_serializing_if = "Option::is_none")]
    image_url: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    position: Option<Position>,
}
#[derive(Clone, Deserialize, Serialize, PartialEq)]
#[serde(deny_unknown_fields)]
struct Position {
    x: i64,
    y: i64,
}
fn text(v: &str, min: usize, max: usize) -> bool {
    !v.contains('\0') && v.trim().chars().count() >= min && v.chars().count() <= max
}
pub fn validate(d: &Definition) -> ApiResult<()> {
    require(
        text(&d.name, 1, 100)
            && text(&d.description, 0, 500)
            && (1..=16).contains(&d.resources.len())
            && (1..=60).contains(&d.actions.len()),
        "Invalid game definition",
    )?;
    let ids: HashSet<_> = d.resources.iter().map(|r| r.id.as_str()).collect();
    require(
        ids.len() == d.resources.len()
            && ids.contains(d.score_resource.as_str())
            && d.actions
                .iter()
                .map(|a| a.id.as_str())
                .collect::<HashSet<_>>()
                .len()
                == d.actions.len(),
        "Use distinct game keys and a valid score resource",
    )?;
    for r in &d.resources {
        require(
            content::address(&r.id)
                && text(&r.name, 1, 60)
                && ["currency", "stat", "item"].contains(&r.kind.as_str())
                && (1..=1000000).contains(&r.cap)
                && (0..=r.cap).contains(&r.initial)
                && (0..=1000000).contains(&r.per_hour),
            "Invalid game resource",
        )?;
    }
    for a in &d.actions {
        require(
            content::address(&a.id)
                && text(&a.name, 1, 80)
                && text(&a.description, 0, 500)
                && ["build", "train", "mission", "work", "shop", "craft"]
                    .contains(&a.category.as_str())
                && (0..=604800).contains(&a.seconds)
                && a.max_completions.is_none_or(|n| (1..=1000).contains(&n))
                && a.position
                    .as_ref()
                    .is_none_or(|p| (0..=9).contains(&p.x) && (0..=9).contains(&p.y))
                && a.image_url.as_deref().is_none_or(|v| {
                    v.strip_prefix("/api/media/")
                        .is_some_and(|v| Uuid::parse_str(v).is_ok_and(|id| id.to_string() == v))
                }),
            "Invalid game action",
        )?;
        for map in [&a.costs, &a.rewards, &a.requires] {
            require(
                map.len() <= 16
                    && map.iter().all(|(k, v)| {
                        d.resources
                            .iter()
                            .any(|r| r.id == *k && (1..=r.cap).contains(v))
                    }),
                "Game amounts must reference resources and fit capacity",
            )?;
        }
        if let Some(production) = &a.production {
            require(
                production.len() <= 16
                    && production
                        .iter()
                        .all(|(k, v)| ids.contains(k.as_str()) && (1..=1000000).contains(v)),
                "Invalid production rate",
            )?;
        }
        require(
            a.production
                .as_ref()
                .is_none_or(|p| p.is_empty() || a.max_completions.is_some()),
            "Production upgrades need a completion limit",
        )?;
    }
    Ok(())
}
pub async fn attach(
    conn: &mut sqlx::PgConnection,
    d: &Definition,
    site: &str,
    actor: &accounts::Actor,
) -> ApiResult<()> {
    for image in d.actions.iter().filter_map(|a| a.image_url.as_deref()) {
        let id = Uuid::parse_str(image.trim_start_matches("/api/media/"))
            .map_err(|_| bad("Invalid game artwork"))?;
        let scope: Option<Option<String>> =
            sqlx::query_scalar("SELECT site_id FROM media WHERE id=$1")
                .bind(id)
                .fetch_optional(&mut *conn)
                .await?;
        require(
            scope.is_some_and(|s| s.is_none_or(|s| s == site)),
            "Game artwork belongs to another website",
        )?;
        records::attach_asset(conn, "media", id, actor).await?;
    }
    Ok(())
}
#[derive(Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
struct Pending {
    action_id: String,
    ends_at: i64,
}
#[derive(Clone, Deserialize, Serialize)]
struct Event {
    at: i64,
    text: String,
}
#[derive(Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
struct Player {
    balances: Amounts,
    completed: Amounts,
    pending: Option<Pending>,
    journal: Vec<Event>,
    last_at: i64,
    remainders: Amounts,
}
impl Player {
    fn new(d: &Definition, now: i64) -> Self {
        Self {
            balances: d
                .resources
                .iter()
                .map(|r| (r.id.clone(), r.initial))
                .collect(),
            completed: Amounts::new(),
            pending: None,
            journal: vec![],
            last_at: now,
            remainders: Amounts::new(),
        }
    }
    fn event(&mut self, now: i64, text: String) {
        self.journal.insert(0, Event { at: now, text });
        self.journal.truncate(40);
    }
    fn accrue(&mut self, d: &Definition, until: i64) {
        let elapsed = (until - self.last_at).max(0) as i128;
        for r in &d.resources {
            let rate = r.per_hour
                + d.actions
                    .iter()
                    .map(|a| {
                        a.production
                            .as_ref()
                            .and_then(|m| m.get(&r.id))
                            .copied()
                            .unwrap_or(0)
                            * self.completed.get(&a.id).copied().unwrap_or(0)
                    })
                    .sum::<i64>();
            let numerator =
                elapsed * rate as i128 + self.remainders.get(&r.id).copied().unwrap_or(0) as i128;
            let current = *self.balances.get(&r.id).unwrap_or(&0);
            let next = (current as i128 + numerator / 3600000).min(r.cap as i128) as i64;
            self.balances.insert(r.id.clone(), next);
            self.remainders.insert(
                r.id.clone(),
                if next == r.cap {
                    0
                } else {
                    (numerator % 3600000) as i64
                },
            );
        }
        self.last_at = self.last_at.max(until);
    }
    fn complete(&mut self, d: &Definition, a: &Action, now: i64) {
        for (key, reward) in &a.rewards {
            let cap = d.resources.iter().find(|r| r.id == *key).unwrap().cap;
            let balance = self.balances.entry(key.clone()).or_default();
            *balance = (*balance + reward).min(cap);
            if *balance == cap {
                self.remainders.insert(key.clone(), 0);
            }
        }
        *self.completed.entry(a.id.clone()).or_default() += 1;
        self.event(now, format!("Completed {}", a.name));
    }
    fn settle(&mut self, d: &Definition, now: i64) {
        if let Some(p) = self.pending.clone().filter(|p| p.ends_at <= now) {
            self.accrue(d, p.ends_at);
            if let Some(a) = d.actions.iter().find(|a| a.id == p.action_id) {
                self.complete(d, a, p.ends_at);
            }
            self.pending = None;
        }
        self.accrue(d, now);
    }
}
pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/api/sites/{site}/resources/{resource}/game", get(read))
        .route(
            "/api/admin/sites/{site}/resources/{resource}/game",
            post(play),
        )
}
async fn snapshot(
    tx: &mut sqlx::Transaction<'_, sqlx::Postgres>,
    d: &Definition,
    resource: Uuid,
    actor: Option<&accounts::Actor>,
    source_revision: i64,
    now: i64,
) -> ApiResult<Value> {
    let player = if let Some(actor) = actor {
        let row = sqlx::query(
            "SELECT state,revision FROM app_game_players WHERE resource_id=$1 AND principal=$2",
        )
        .bind(resource)
        .bind(principal(actor))
        .fetch_optional(&mut **tx)
        .await?;
        row.map(|r| {
            let mut state: Player =
                serde_json::from_value(r.get("state")).expect("stored game state");
            state.settle(d, now);
            json!({"revision":r.get::<i64,_>("revision"),"balances":state.balances,"completed":state.completed,"pending":state.pending,"journal":state.journal})
        })
    } else {
        None
    };
    let rows=sqlx::query("SELECT name,COALESCE((state->'balances'->>$2)::bigint,0) AS score FROM app_game_players WHERE resource_id=$1 ORDER BY score DESC,principal LIMIT 20").bind(resource).bind(&d.score_resource).fetch_all(&mut **tx).await?;
    Ok(
        json!({"definition":d,"sourceRevision":source_revision,"player":player,"serverTime":now,"canPlay":actor.is_some_and(|a|a.role!="viewer"),"leaderboard":rows.iter().map(|r|json!({"name":r.get::<String,_>("name"),"score":r.get::<i64,_>("score")})).collect::<Vec<_>>()}),
    )
}
async fn read(
    State(s): State<AppState>,
    h: HeaderMap,
    Path((site, id)): Path<(String, Uuid)>,
) -> ApiResult<Json<Value>> {
    let (mut tx, source, actor, _) = records::locked_source(&s, &h, &site, id, false).await?;
    let d = source.game.ok_or_else(missing)?;
    let revision: i64 = sqlx::query_scalar("SELECT revision FROM app_resources WHERE id=$1")
        .bind(id)
        .fetch_one(&mut *tx)
        .await?;
    let now: i64 =
        sqlx::query_scalar("SELECT (extract(epoch from clock_timestamp())*1000)::bigint")
            .fetch_one(&mut *tx)
            .await?;
    let result = snapshot(&mut tx, &d, id, actor.as_ref(), revision, now).await?;
    tx.commit().await?;
    Ok(Json(result))
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
struct Play {
    revision: i64,
    source_revision: i64,
    operation: String,
    #[serde(default)]
    action_id: Option<String>,
}
async fn play(
    State(s): State<AppState>,
    h: HeaderMap,
    Path((site, id)): Path<(String, Uuid)>,
    ApiJson(input): ApiJson<Play>,
) -> ApiResult<Json<Value>> {
    let (mut tx, source, actor, _) = records::locked_source(&s, &h, &site, id, true).await?;
    let actor = actor.unwrap();
    authorize(actor.role != "viewer")?;
    let d = source.game.ok_or_else(missing)?;
    let source_revision: i64 = sqlx::query_scalar("SELECT revision FROM app_resources WHERE id=$1")
        .bind(id)
        .fetch_one(&mut *tx)
        .await?;
    conflict(source_revision, input.source_revision)?;
    require(
        ["join", "start", "cancel", "sync"].contains(&input.operation.as_str()),
        "Unknown game operation",
    )?;
    let now: i64 =
        sqlx::query_scalar("SELECT (extract(epoch from clock_timestamp())*1000)::bigint")
            .fetch_one(&mut *tx)
            .await?;
    let key = principal(&actor);
    let row=sqlx::query("SELECT state,revision FROM app_game_players WHERE resource_id=$1 AND principal=$2 FOR UPDATE").bind(id).bind(&key).fetch_optional(&mut *tx).await?;
    let revision = row
        .as_ref()
        .map(|r| r.get::<i64, _>("revision"))
        .unwrap_or(0);
    conflict(revision, input.revision)?;
    require(
        (input.operation == "join") == row.is_none(),
        "Join once before starting actions",
    )?;
    if row.is_none() {
        let count: i64 =
            sqlx::query_scalar("SELECT count(*) FROM app_game_players WHERE resource_id=$1")
                .bind(id)
                .fetch_one(&mut *tx)
                .await?;
        require(count < 20000, "This world is full")?;
    }
    let mut player = if let Some(r) = row {
        serde_json::from_value::<Player>(r.get("state")).map_err(|_| bad("Invalid player state"))?
    } else {
        Player::new(&d, now)
    };
    player.settle(&d, now);
    match input.operation.as_str() {
        "start" => {
            require(
                player.pending.is_none(),
                "Finish or cancel the current action first",
            )?;
            let a = d
                .actions
                .iter()
                .find(|a| Some(&a.id) == input.action_id.as_ref())
                .ok_or_else(|| bad("Choose a known action"))?;
            require(
                a.max_completions
                    .is_none_or(|max| player.completed.get(&a.id).copied().unwrap_or(0) < max),
                "This upgrade is complete",
            )?;
            require(
                a.requires
                    .iter()
                    .all(|(k, v)| player.balances.get(k).copied().unwrap_or(0) >= *v),
                "Requirements are not met",
            )?;
            require(
                a.costs
                    .iter()
                    .all(|(k, v)| player.balances.get(k).copied().unwrap_or(0) >= *v),
                "Not enough resources",
            )?;
            for (k, v) in &a.costs {
                *player.balances.entry(k.clone()).or_default() -= v;
            }
            if a.seconds == 0 {
                player.complete(&d, a, now);
            } else {
                player.pending = Some(Pending {
                    action_id: a.id.clone(),
                    ends_at: now + a.seconds * 1000,
                });
                player.event(now, format!("Started {}", a.name));
            }
        }
        "cancel" => {
            let p = player
                .pending
                .take()
                .ok_or_else(|| bad("No action to cancel"))?;
            player.event(
                now,
                format!(
                    "Cancelled {} (spent resources are not refunded)",
                    d.actions.iter().find(|a| a.id == p.action_id).unwrap().name
                ),
            );
        }
        "join" => player.event(now, "Joined the world".into()),
        _ => {}
    }
    sqlx::query("INSERT INTO app_game_players(resource_id,principal,name,state,revision) VALUES($1,$2,$3,$4,1) ON CONFLICT(resource_id,principal) DO UPDATE SET state=excluded.state,name=excluded.name,revision=app_game_players.revision+1,updated_at=now()").bind(id).bind(key).bind(&actor.name).bind(serde_json::to_value(player).unwrap()).execute(&mut *tx).await?;
    let result = snapshot(&mut tx, &d, id, Some(&actor), source_revision, now).await?;
    tx.commit().await?;
    Ok(Json(result))
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn shared_game_contract_fixtures() {
        let cases: Value =
            serde_json::from_str(include_str!("../../tests/fixtures/game-cases.json")).unwrap();
        for c in cases.as_array().unwrap() {
            let accepted = serde_json::from_value::<Definition>(c["definition"].clone())
                .is_ok_and(|d| validate(&d).is_ok());
            assert_eq!(accepted, c["valid"].as_bool().unwrap(), "{}", c["name"]);
        }
    }
    #[test]
    fn completion_splits_old_and_new_production_and_discards_overflow() {
        let d:Definition=serde_json::from_value(json!({"name":"World","description":"","resources":[{"id":"wood","name":"Wood","kind":"currency","initial":0,"cap":100,"perHour":3600}],"scoreResource":"wood","actions":[{"id":"mill","name":"Mill","description":"","category":"build","seconds":10,"costs":{},"rewards":{"wood":1},"requires":{},"production":{"wood":3600},"maxCompletions":1}]})).unwrap();
        validate(&d).unwrap();
        let mut p = Player::new(&d, 0);
        p.pending = Some(Pending {
            action_id: "mill".into(),
            ends_at: 10000,
        });
        p.settle(&d, 20000);
        assert_eq!(p.balances["wood"], 31);
        assert_eq!(p.completed["mill"], 1);
        p.settle(&d, 21000);
        assert_eq!(p.balances["wood"], 33);
        p.settle(&d, i64::MAX / 2);
        assert_eq!(p.balances["wood"], 100);
        assert!(p.pending.is_none());
    }
}
