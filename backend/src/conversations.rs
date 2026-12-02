//! Participant-scoped rooms. Workspace roles alone never grant message access.
use crate::*;
use axum::extract::{Path, Query};
use records::{authorize, principal, require};
use sqlx::Row;
type Scope = (String, Uuid);
type RoomScope = (String, Uuid, Uuid);
pub fn routes() -> Router<AppState> {
    Router::new()
        .route(
            "/api/sites/{site}/resources/{resource}/conversations",
            get(list).post(create),
        )
        .route(
            "/api/sites/{site}/resources/{resource}/conversations/people",
            get(people),
        )
        .route(
            "/api/sites/{site}/resources/{resource}/conversations/{room}",
            get(messages).post(send),
        )
        .route(
            "/api/sites/{site}/resources/{resource}/conversations/{room}/read",
            post(read),
        )
        .route(
            "/api/sites/{site}/resources/{resource}/conversations/{room}/{message}",
            axum::routing::delete(remove),
        )
}
async fn source(s: &AppState, site: &str, id: Uuid) -> ApiResult<()> {
    let value: Value =
        sqlx::query_scalar("SELECT definition FROM app_resources WHERE site_id=$1 AND id=$2")
            .bind(site)
            .bind(id)
            .fetch_optional(&s.pool)
            .await?
            .ok_or_else(missing)?;
    authorize(
        (value["conversations"] == true || value["people"] == true)
            && value["read"] == "workspace"
            && value["scope"] == "all",
    )
}
async fn member(s: &AppState, scope: &RoomScope, a: &accounts::Actor) -> ApiResult<()> {
    source(s, &scope.0, scope.1).await?;
    let yes: bool = sqlx::query_scalar("SELECT EXISTS(SELECT 1 FROM conversation_rooms r JOIN conversation_members m ON m.room_id=r.id WHERE r.id=$1 AND r.resource_id=$2 AND m.principal=$3)")
        .bind(scope.2).bind(scope.1).bind(principal(a)).fetch_one(&s.pool).await?;
    if !yes {
        return Err(missing());
    }
    Ok(())
}
async fn people(
    State(s): State<AppState>,
    h: HeaderMap,
    Path((site, id)): Path<Scope>,
) -> ApiResult<Json<Value>> {
    let a = accounts::actor(&s, &h).await?;
    source(&s, &site, id).await?;
    let rows = sqlx::query(
        "SELECT id,display_name FROM accounts WHERE active ORDER BY display_name,id LIMIT 200",
    )
    .fetch_all(&s.pool)
    .await?;
    let mut people = rows
        .iter()
        .map(|r| json!({"id":r.get::<Uuid,_>("id"),"name":r.get::<String,_>("display_name")}))
        .collect::<Vec<_>>();
    // The recovery owner is a stable principal, independent of cookie/key rotation.
    people.push(json!({"id":"legacy-owner","name":"Owner (recovery login)"}));
    Ok(Json(json!({"people":people,"self":principal(&a)})))
}
async fn list(
    State(s): State<AppState>,
    h: HeaderMap,
    Path((site, id)): Path<Scope>,
) -> ApiResult<Json<Value>> {
    let a = accounts::actor(&s, &h).await?;
    source(&s, &site, id).await?;
    let rows=sqlx::query("SELECT r.id,r.title,(SELECT count(*) FROM conversation_members WHERE room_id=r.id) participants,(SELECT count(*) FROM conversation_messages WHERE room_id=r.id AND sequence>m.seen AND principal<>$2) unread FROM conversation_rooms r JOIN conversation_members m ON m.room_id=r.id WHERE r.resource_id=$1 AND m.principal=$2 ORDER BY r.created_at DESC,r.id LIMIT 100")
        .bind(id).bind(principal(&a)).fetch_all(&s.pool).await?;
    Ok(Json(
        json!({"rooms":rows.iter().map(|r|json!({"id":r.get::<Uuid,_>("id"),"title":r.get::<String,_>("title"),"participants":r.get::<i64,_>("participants"),"unread":r.get::<i64,_>("unread")})).collect::<Vec<_>>()}),
    ))
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Create {
    title: String,
    participants: Vec<String>,
}
async fn create(
    State(s): State<AppState>,
    h: HeaderMap,
    Path((site, id)): Path<Scope>,
    ApiJson(input): ApiJson<Create>,
) -> ApiResult<Json<Value>> {
    origin(&s, &h)?;
    let a = accounts::actor(&s, &h).await?;
    source(&s, &site, id).await?;
    require(
        !input.title.trim().is_empty()
            && input.title.chars().count() <= 100
            && !input.title.contains('\0'),
        "Use a room name up to 100 characters",
    )?;
    let mut members = input.participants;
    members.push(principal(&a));
    members.sort();
    members.dedup();
    require(
        (2..=20).contains(&members.len()),
        "Choose between 2 and 20 participants including yourself",
    )?;
    let mut tx = s.pool.begin().await?;
    let mode: Value =
        sqlx::query_scalar("SELECT definition FROM app_resources WHERE id=$1 FOR UPDATE")
            .bind(id)
            .fetch_optional(&mut *tx)
            .await?
            .ok_or_else(missing)?;
    authorize(
        mode["conversations"] == true && mode["read"] == "workspace" && mode["scope"] == "all",
    )?;
    for p in &members {
        if p == "legacy-owner" {
            continue;
        }
        let uid = Uuid::parse_str(p).map_err(|_| bad("Choose invited accounts"))?;
        let active: bool =
            sqlx::query_scalar("SELECT EXISTS(SELECT 1 FROM accounts WHERE id=$1 AND active)")
                .bind(uid)
                .fetch_one(&mut *tx)
                .await?;
        require(active, "Choose active invited accounts")?;
    }
    let count: i64 =
        sqlx::query_scalar("SELECT count(*) FROM conversation_rooms WHERE resource_id=$1")
            .bind(id)
            .fetch_one(&mut *tx)
            .await?;
    require(count < 100, "This source has reached its 100-room limit")?;
    let room = Uuid::new_v4();
    sqlx::query("INSERT INTO conversation_rooms(id,resource_id,title,creator) VALUES($1,$2,$3,$4)")
        .bind(room)
        .bind(id)
        .bind(input.title.trim())
        .bind(principal(&a))
        .execute(&mut *tx)
        .await?;
    for p in members {
        sqlx::query("INSERT INTO conversation_members(room_id,principal) VALUES($1,$2)")
            .bind(room)
            .bind(p)
            .execute(&mut *tx)
            .await?;
    }
    tx.commit().await?;
    Ok(Json(json!({"id":room})))
}
#[derive(Deserialize, Default)]
struct Page {
    before: Option<i64>,
}
async fn messages(
    State(s): State<AppState>,
    h: HeaderMap,
    Path(scope): Path<RoomScope>,
    Query(page): Query<Page>,
) -> ApiResult<Json<Value>> {
    let a = accounts::actor(&s, &h).await?;
    member(&s, &scope, &a).await?;
    let rows=sqlx::query("SELECT * FROM conversation_messages WHERE room_id=$1 AND ($2::bigint IS NULL OR sequence<$2) ORDER BY sequence DESC LIMIT 51").bind(scope.2).bind(page.before).fetch_all(&s.pool).await?;
    let more = rows.len() > 50;
    let mut data=rows.iter().take(50).map(|r|json!({"id":r.get::<Uuid,_>("id"),"sequence":r.get::<i64,_>("sequence"),"author":r.get::<String,_>("author"),"body":r.get::<String,_>("body"),"removed":r.get::<bool,_>("removed"),"mine":r.get::<String,_>("principal")==principal(&a),"createdAt":r.get::<chrono::DateTime<chrono::Utc>,_>("created_at")})).collect::<Vec<_>>();
    data.reverse();
    let participants=sqlx::query("SELECT m.principal, a.display_name,a.active FROM conversation_members m LEFT JOIN accounts a ON a.id::text=m.principal WHERE m.room_id=$1 ORDER BY m.principal").bind(scope.2).fetch_all(&s.pool).await?;
    let participants = participants
        .iter()
        .map(|r| {
            let id = r.get::<String, _>("principal");
            let name = if id == "legacy-owner" {
                "Owner (recovery login)".to_string()
            } else {
                r.get::<Option<String>, _>("display_name")
                    .unwrap_or_else(|| "Former member".into())
            };
            let active =
                id == "legacy-owner" || r.get::<Option<bool>, _>("active").unwrap_or(false);
            json!({"id":id,"name":name,"active":active})
        })
        .collect::<Vec<_>>();
    Ok(Json(
        json!({"messages":data,"more":more,"participants":participants}),
    ))
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Message {
    id: Uuid,
    body: String,
}
async fn send(
    State(s): State<AppState>,
    h: HeaderMap,
    Path(scope): Path<RoomScope>,
    ApiJson(input): ApiJson<Message>,
) -> ApiResult<Json<Value>> {
    origin(&s, &h)?;
    let a = accounts::actor(&s, &h).await?;
    member(&s, &scope, &a).await?;
    require(
        !input.body.trim().is_empty()
            && input.body.chars().count() <= 5000
            && !input.body.contains('\0'),
        "Messages need 1–5000 characters",
    )?;
    let mut tx = s.pool.begin().await?;
    sqlx::query("SELECT id FROM app_resources WHERE id=$1 FOR UPDATE")
        .bind(scope.1)
        .fetch_one(&mut *tx)
        .await?;
    let blocked:bool=sqlx::query_scalar("SELECT EXISTS(SELECT 1 FROM people_decisions d JOIN conversation_members m ON m.room_id=$2 WHERE d.resource_id=$1 AND d.choice='block' AND ((d.actor=$3 AND d.target=m.principal) OR (d.target=$3 AND d.actor=m.principal)))").bind(scope.1).bind(scope.2).bind(principal(&a)).fetch_one(&mut *tx).await?;
    authorize(!blocked)?;
    // Serialise per principal before per room; limits and retries are transactional.
    sqlx::query("SELECT pg_advisory_xact_lock(hashtextextended($1,783155))")
        .bind(principal(&a))
        .execute(&mut *tx)
        .await?;
    sqlx::query("SELECT id FROM conversation_rooms WHERE id=$1 FOR UPDATE")
        .bind(scope.2)
        .fetch_one(&mut *tx)
        .await?;
    let old = sqlx::query("SELECT room_id,principal,body FROM conversation_messages WHERE id=$1")
        .bind(input.id)
        .fetch_optional(&mut *tx)
        .await?;
    if let Some(old) = old {
        require(
            old.get::<Uuid, _>("room_id") == scope.2
                && old.get::<String, _>("principal") == principal(&a)
                && old.get::<String, _>("body") == input.body,
            "Message identity was already used",
        )?;
        return Ok(Json(json!({"id":input.id})));
    }
    let count:i64=sqlx::query_scalar("SELECT count(*) FROM conversation_messages WHERE principal=$1 AND created_at>now()-interval '1 hour'").bind(principal(&a)).fetch_one(&mut *tx).await?;
    require(count < 100, "Wait before sending more messages")?;
    let count: i64 =
        sqlx::query_scalar("SELECT count(*) FROM conversation_messages WHERE room_id=$1")
            .bind(scope.2)
            .fetch_one(&mut *tx)
            .await?;
    require(count < 10000, "This room has reached its message limit")?;
    let seq:i64=sqlx::query_scalar("INSERT INTO conversation_messages(id,room_id,principal,author,body) VALUES($1,$2,$3,$4,$5) RETURNING sequence").bind(input.id).bind(scope.2).bind(principal(&a)).bind(&a.name).bind(input.body).fetch_one(&mut *tx).await?;
    sqlx::query(
        "UPDATE conversation_members SET seen=GREATEST(seen,$3) WHERE room_id=$1 AND principal=$2",
    )
    .bind(scope.2)
    .bind(principal(&a))
    .bind(seq)
    .execute(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Json(json!({"id":input.id})))
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Read {
    sequence: i64,
}
async fn read(
    State(s): State<AppState>,
    h: HeaderMap,
    Path(scope): Path<RoomScope>,
    ApiJson(input): ApiJson<Read>,
) -> ApiResult<StatusCode> {
    origin(&s, &h)?;
    let a = accounts::actor(&s, &h).await?;
    member(&s, &scope, &a).await?;
    require(input.sequence >= 0, "Invalid read position")?;
    sqlx::query("UPDATE conversation_members SET seen=GREATEST(seen,LEAST($3,COALESCE((SELECT max(sequence) FROM conversation_messages WHERE room_id=$1),0))) WHERE room_id=$1 AND principal=$2").bind(scope.2).bind(principal(&a)).bind(input.sequence).execute(&s.pool).await?;
    Ok(StatusCode::NO_CONTENT)
}
async fn remove(
    State(s): State<AppState>,
    h: HeaderMap,
    Path((site, resource, room, message)): Path<(String, Uuid, Uuid, Uuid)>,
) -> ApiResult<StatusCode> {
    origin(&s, &h)?;
    let a = accounts::actor(&s, &h).await?;
    member(&s, &(site, resource, room), &a).await?;
    let changed=sqlx::query("UPDATE conversation_messages SET body='',removed=true WHERE id=$1 AND room_id=$2 AND principal=$3").bind(message).bind(room).bind(principal(&a)).execute(&s.pool).await?;
    if changed.rows_affected() == 0 {
        return Err(missing());
    }
    Ok(StatusCode::NO_CONTENT)
}
