//! Closed-workspace discovery: explicit profile visibility and mutual consent before matching.
use crate::*;
use axum::extract::Path;
use records::{authorize, principal, require};
use sqlx::Row;
pub fn routes() -> Router<AppState> {
    Router::new()
        .route(
            "/api/sites/{site}/resources/{resource}/people",
            get(list).put(profile),
        )
        .route(
            "/api/sites/{site}/resources/{resource}/people/decision",
            post(decide),
        )
        .route(
            "/api/sites/{site}/resources/{resource}/people/pair",
            post(pair),
        )
}
async fn access(
    s: &AppState,
    h: &HeaderMap,
    site: &str,
    resource: Uuid,
    write: bool,
) -> ApiResult<(sqlx::Transaction<'static, sqlx::Postgres>, accounts::Actor)> {
    if write {
        origin(s, h)?;
    }
    let (tx, d, a, _) = records::locked_source(s, h, site, resource, write).await?;
    let a =
        a.ok_or_else(|| ApiError(StatusCode::UNAUTHORIZED, "Sign in to this community".into()))?;
    authorize(d.people.unwrap_or(false))?;
    Ok((tx, a))
}
fn active_sql() -> &'static str {
    "(p.principal='legacy-owner' OR EXISTS(SELECT 1 FROM accounts WHERE id::text=p.principal AND active))"
}
async fn list(
    State(s): State<AppState>,
    h: HeaderMap,
    Path((site, resource)): Path<(String, Uuid)>,
) -> ApiResult<Json<Value>> {
    let (mut tx, a) = access(&s, &h, &site, resource, false).await?;
    let own = principal(&a);
    let mine = sqlx::query("SELECT * FROM people_profiles WHERE resource_id=$1 AND principal=$2")
        .bind(resource)
        .bind(&own)
        .fetch_optional(&mut *tx)
        .await?;
    let query = format!(
        "SELECT p.*,EXISTS(SELECT 1 FROM people_decisions d WHERE d.resource_id=p.resource_id AND d.actor=$2 AND d.target=p.principal AND choice='follow') following,EXISTS(SELECT 1 FROM people_decisions d WHERE d.resource_id=p.resource_id AND d.actor=$2 AND d.target=p.principal AND choice='like') liked,EXISTS(SELECT 1 FROM people_decisions d WHERE d.resource_id=p.resource_id AND d.actor=$2 AND d.target=p.principal AND choice='pass') passed FROM people_profiles p WHERE p.resource_id=$1 AND p.principal<>$2 AND discoverable AND {} AND NOT EXISTS(SELECT 1 FROM people_decisions d WHERE d.resource_id=p.resource_id AND choice='block' AND ((actor=$2 AND target=p.principal) OR (target=$2 AND actor=p.principal))) ORDER BY p.name,p.principal LIMIT 100",
        active_sql()
    );
    let rows = sqlx::query(&query)
        .bind(resource)
        .bind(&own)
        .fetch_all(&mut *tx)
        .await?;
    let matches=sqlx::query("SELECT room_id FROM people_matches WHERE resource_id=$1 AND (first_principal=$2 OR second_principal=$2)").bind(resource).bind(&own).fetch_all(&mut *tx).await?;
    Ok(Json(
        json!({"self":own,"profile":mine.map(|r|json!({"name":r.get::<String,_>("name"),"bio":r.get::<String,_>("bio"),"imageUrl":r.get::<Option<String>,_>("image_url"),"discoverable":r.get::<bool,_>("discoverable"),"matching":r.get::<bool,_>("matching"),"revision":r.get::<i64,_>("revision")})),"people":rows.iter().map(|r|json!({"id":r.get::<String,_>("principal"),"name":r.get::<String,_>("name"),"bio":r.get::<String,_>("bio"),"imageUrl":r.get::<Option<String>,_>("image_url"),"matching":r.get::<bool,_>("matching"),"following":r.get::<bool,_>("following"),"liked":r.get::<bool,_>("liked"),"passed":r.get::<bool,_>("passed")})).collect::<Vec<_>>(),"matches":matches.iter().map(|r|r.get::<Uuid,_>("room_id")).collect::<Vec<_>>()}),
    ))
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
struct Profile {
    name: String,
    bio: String,
    discoverable: bool,
    matching: bool,
    revision: i64,
    image_url: Option<String>,
}
async fn profile(
    State(s): State<AppState>,
    h: HeaderMap,
    Path((site, resource)): Path<(String, Uuid)>,
    ApiJson(input): ApiJson<Profile>,
) -> ApiResult<StatusCode> {
    let (mut tx, a) = access(&s, &h, &site, resource, true).await?;
    require(
        !input.name.trim().is_empty()
            && input.name.chars().count() <= 80
            && input.bio.chars().count() <= 2000
            && !input.name.contains('\0')
            && !input.bio.contains('\0')
            && (!input.matching || input.discoverable),
        "Use a name up to 80 characters, a bio up to 2,000 and a visible profile to enable matching",
    )?;
    if let Some(url) = &input.image_url {
        require(
            url.strip_prefix("/api/media/")
                .is_some_and(|v| Uuid::parse_str(v).is_ok_and(|id| id.to_string() == v)),
            "Choose a canonical uploaded profile image",
        )?;
        let mut d: records::Definition = serde_json::from_value(
            sqlx::query_scalar::<_, Value>("SELECT definition FROM app_resources WHERE id=$1")
                .bind(resource)
                .fetch_one(&mut *tx)
                .await?,
        )
        .map_err(|_| bad("Invalid source"))?;
        d.fields = vec![
            serde_json::from_value(
                json!({"id":"photo","label":"Photo","type":"image","required":false}),
            )
            .unwrap(),
        ];
        let input = serde_json::from_value(
            json!({"title":"Profile photo","body":"","values":{"photo":url}}),
        )
        .map_err(|_| bad("Invalid image"))?;
        records::media(&mut tx, &site, &d, &input, &a).await?;
    }
    let p = principal(&a);
    let revision: Option<i64> = sqlx::query_scalar(
        "SELECT revision FROM people_profiles WHERE resource_id=$1 AND principal=$2",
    )
    .bind(resource)
    .bind(&p)
    .fetch_optional(&mut *tx)
    .await?;
    records::conflict(revision.unwrap_or(0), input.revision)?;
    let n: i64 = sqlx::query_scalar("SELECT count(*) FROM people_profiles WHERE resource_id=$1")
        .bind(resource)
        .fetch_one(&mut *tx)
        .await?;
    require(
        revision.is_some() || n < 2000,
        "This community has reached its profile limit",
    )?;
    sqlx::query("INSERT INTO people_profiles(resource_id,principal,name,bio,discoverable,matching,image_url) VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT(resource_id,principal) DO UPDATE SET name=excluded.name,bio=excluded.bio,discoverable=excluded.discoverable,matching=excluded.matching,image_url=excluded.image_url,revision=people_profiles.revision+1").bind(resource).bind(&p).bind(input.name).bind(input.bio).bind(input.discoverable).bind(input.matching).bind(input.image_url).execute(&mut *tx).await?;
    if !input.matching {
        sqlx::query("DELETE FROM people_decisions WHERE resource_id=$1 AND choice IN('like','pass') AND (actor=$2 OR target=$2)").bind(resource).bind(&p).execute(&mut *tx).await?;
        sqlx::query("DELETE FROM people_queue WHERE resource_id=$1 AND principal=$2")
            .bind(resource)
            .bind(&p)
            .execute(&mut *tx)
            .await?;
    }
    tx.commit().await?;
    Ok(StatusCode::NO_CONTENT)
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Decision {
    target: String,
    choice: String,
}
pub(crate) async fn blocked(
    conn: &mut sqlx::PgConnection,
    resource: Uuid,
    first: &str,
    second: &str,
) -> ApiResult<bool> {
    Ok(sqlx::query_scalar("SELECT EXISTS(SELECT 1 FROM people_decisions WHERE resource_id=$1 AND choice='block' AND ((actor=$2 AND target=$3) OR (actor=$3 AND target=$2)))").bind(resource).bind(first).bind(second).fetch_one(conn).await?)
}
async fn room(
    tx: &mut sqlx::Transaction<'_, sqlx::Postgres>,
    resource: Uuid,
    first: &str,
    second: &str,
) -> ApiResult<Uuid> {
    let (a, b) = if first < second {
        (first, second)
    } else {
        (second, first)
    };
    if let Some(id)=sqlx::query_scalar("SELECT room_id FROM people_matches WHERE resource_id=$1 AND first_principal=$2 AND second_principal=$3").bind(resource).bind(a).bind(b).fetch_optional(&mut **tx).await?{return Ok(id);}
    let count: i64 =
        sqlx::query_scalar("SELECT count(*) FROM conversation_rooms WHERE resource_id=$1")
            .bind(resource)
            .fetch_one(&mut **tx)
            .await?;
    require(
        count < 100,
        "This community has reached its private-room limit",
    )?;
    let id = Uuid::new_v4();
    sqlx::query("INSERT INTO conversation_rooms(id,resource_id,title,creator) VALUES($1,$2,'Mutual connection',$3)").bind(id).bind(resource).bind(first).execute(&mut **tx).await?;
    for p in [a, b] {
        sqlx::query("INSERT INTO conversation_members(room_id,principal) VALUES($1,$2)")
            .bind(id)
            .bind(p)
            .execute(&mut **tx)
            .await?;
    }
    sqlx::query("INSERT INTO people_matches(resource_id,first_principal,second_principal,room_id) VALUES($1,$2,$3,$4)").bind(resource).bind(a).bind(b).bind(id).execute(&mut **tx).await?;
    Ok(id)
}
async fn decide(
    State(s): State<AppState>,
    h: HeaderMap,
    Path((site, resource)): Path<(String, Uuid)>,
    ApiJson(input): ApiJson<Decision>,
) -> ApiResult<Json<Value>> {
    let (mut tx, a) = access(&s, &h, &site, resource, true).await?;
    let own = principal(&a);
    if input.choice == "reset-passes" || input.choice == "reset-blocks" {
        sqlx::query("DELETE FROM people_decisions WHERE resource_id=$1 AND actor=$2 AND choice=$3")
            .bind(resource)
            .bind(&own)
            .bind(if input.choice == "reset-passes" {
                "pass"
            } else {
                "block"
            })
            .execute(&mut *tx)
            .await?;
        tx.commit().await?;
        return Ok(Json(json!({"matched":null})));
    }
    require(
        input.target != own
            && ["like", "pass", "follow", "unfollow", "block", "unblock"]
                .contains(&input.choice.as_str()),
        "Choose another person and a supported action",
    )?;
    let target:Option<bool>=sqlx::query_scalar(&format!("SELECT matching FROM people_profiles p WHERE resource_id=$1 AND principal=$2 AND discoverable AND {}",active_sql())).bind(resource).bind(&input.target).fetch_optional(&mut *tx).await?;
    if !["unblock", "unfollow", "block"].contains(&input.choice.as_str()) {
        require(target.is_some(), "This profile is not available")?;
    }
    if input.choice == "block" {
        let known: bool = sqlx::query_scalar(
            "SELECT EXISTS(SELECT 1 FROM people_profiles WHERE resource_id=$1 AND principal=$2)",
        )
        .bind(resource)
        .bind(&input.target)
        .fetch_one(&mut *tx)
        .await?;
        require(known, "Choose a profile from this community")?;
    }
    if input.choice == "unblock" || input.choice == "unfollow" {
        sqlx::query("DELETE FROM people_decisions WHERE resource_id=$1 AND actor=$2 AND target=$3 AND choice=$4").bind(resource).bind(&own).bind(&input.target).bind(if input.choice=="unblock"{"block"}else{"follow"}).execute(&mut *tx).await?;
    } else {
        if input.choice != "block" {
            require(
                !blocked(&mut tx, resource, &own, &input.target).await?,
                "This connection is unavailable",
            )?;
        }
        if input.choice == "like" || input.choice == "pass" {
            let enabled:bool=sqlx::query_scalar("SELECT EXISTS(SELECT 1 FROM people_profiles WHERE resource_id=$1 AND principal=$2 AND discoverable AND matching)").bind(resource).bind(&own).fetch_one(&mut *tx).await?;
            require(
                enabled && target == Some(true),
                "Both people must opt in to matching",
            )?;
            sqlx::query("DELETE FROM people_decisions WHERE resource_id=$1 AND actor=$2 AND target=$3 AND choice IN('like','pass')").bind(resource).bind(&own).bind(&input.target).execute(&mut *tx).await?;
        }
        sqlx::query("INSERT INTO people_decisions(resource_id,actor,target,choice) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING").bind(resource).bind(&own).bind(&input.target).bind(&input.choice).execute(&mut *tx).await?;
        if input.choice == "block" {
            sqlx::query("DELETE FROM people_decisions WHERE resource_id=$1 AND choice<>'block' AND ((actor=$2 AND target=$3) OR (actor=$3 AND target=$2))").bind(resource).bind(&own).bind(&input.target).execute(&mut *tx).await?;
        }
    }
    let mutual:bool=sqlx::query_scalar("SELECT count(*)=2 FROM people_decisions WHERE resource_id=$1 AND choice='like' AND ((actor=$2 AND target=$3) OR (actor=$3 AND target=$2))").bind(resource).bind(&own).bind(&input.target).fetch_one(&mut *tx).await?;
    let matched = if mutual {
        Some(room(&mut tx, resource, &own, &input.target).await?)
    } else {
        None
    };
    tx.commit().await?;
    Ok(Json(json!({"matched":matched})))
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Pair {
    enabled: bool,
}
async fn pair(
    State(s): State<AppState>,
    h: HeaderMap,
    Path((site, resource)): Path<(String, Uuid)>,
    ApiJson(input): ApiJson<Pair>,
) -> ApiResult<Json<Value>> {
    let (mut tx, a) = access(&s, &h, &site, resource, true).await?;
    let own = principal(&a);
    sqlx::query("DELETE FROM people_queue WHERE seen_at<now()-interval '2 minutes'")
        .execute(&mut *tx)
        .await?;
    if !input.enabled {
        sqlx::query("DELETE FROM people_queue WHERE resource_id=$1 AND principal=$2")
            .bind(resource)
            .bind(&own)
            .execute(&mut *tx)
            .await?;
        tx.commit().await?;
        return Ok(Json(json!({"room":null,"queued":false})));
    }
    let enabled:bool=sqlx::query_scalar("SELECT EXISTS(SELECT 1 FROM people_profiles WHERE resource_id=$1 AND principal=$2 AND discoverable AND matching)").bind(resource).bind(&own).fetch_one(&mut *tx).await?;
    require(
        enabled,
        "Create a visible profile and opt in to matching first",
    )?;
    let matched: Option<Uuid> = sqlx::query_scalar(
        "SELECT room_id FROM people_queue WHERE resource_id=$1 AND principal=$2",
    )
    .bind(resource)
    .bind(&own)
    .fetch_optional(&mut *tx)
    .await?
    .flatten();
    if let Some(id) = matched {
        sqlx::query("DELETE FROM people_queue WHERE resource_id=$1 AND principal=$2")
            .bind(resource)
            .bind(&own)
            .execute(&mut *tx)
            .await?;
        tx.commit().await?;
        return Ok(Json(json!({"room":id,"queued":false})));
    }
    let rows=sqlx::query_scalar::<_,String>(&format!("SELECT q.principal FROM people_queue q JOIN people_profiles p ON p.resource_id=q.resource_id AND p.principal=q.principal WHERE q.resource_id=$1 AND q.principal<>$2 AND q.room_id IS NULL AND p.discoverable AND p.matching AND {} ORDER BY random() LIMIT 100",active_sql())).bind(resource).bind(&own).fetch_all(&mut *tx).await?;
    for other in rows {
        if blocked(&mut tx, resource, &own, &other).await? {
            continue;
        }
        let id = room(&mut tx, resource, &own, &other).await?;
        sqlx::query("DELETE FROM people_queue WHERE resource_id=$1 AND principal=$2")
            .bind(resource)
            .bind(&own)
            .execute(&mut *tx)
            .await?;
        sqlx::query("UPDATE people_queue SET room_id=$3 WHERE resource_id=$1 AND principal=$2")
            .bind(resource)
            .bind(other)
            .bind(id)
            .execute(&mut *tx)
            .await?;
        tx.commit().await?;
        return Ok(Json(json!({"room":id,"queued":false})));
    }
    sqlx::query("INSERT INTO people_queue(resource_id,principal) VALUES($1,$2) ON CONFLICT(resource_id,principal) DO UPDATE SET seen_at=now()").bind(resource).bind(own).execute(&mut *tx).await?;
    tx.commit().await?;
    Ok(Json(json!({"room":null,"queued":true})))
}
