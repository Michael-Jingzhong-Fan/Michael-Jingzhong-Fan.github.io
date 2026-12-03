//! Resource-scoped interactions. Personal state never grants access to a record.
use crate::*;
use axum::extract::Path;
use records::{Definition, authorize, conflict, principal, require};
use sqlx::{Row, postgres::PgRow};
fn enabled(d: &Definition, feature: &str) -> bool {
    d.features
        .as_ref()
        .is_some_and(|v| v.iter().any(|f| f == feature))
}
struct Access {
    definition: Definition,
    actor: Option<accounts::Actor>,
    record: PgRow,
}
async fn access(
    s: &AppState,
    h: &HeaderMap,
    site: &str,
    resource: Uuid,
    record: Uuid,
    write: bool,
) -> ApiResult<(sqlx::Transaction<'static, sqlx::Postgres>, Access)> {
    let (mut tx, definition, actor, _) =
        records::locked_source(s, h, site, resource, write).await?;
    let row = sqlx::query("SELECT * FROM app_records WHERE id=$1 AND resource_id=$2 FOR UPDATE")
        .bind(record)
        .bind(resource)
        .fetch_optional(&mut *tx)
        .await?
        .ok_or_else(missing)?;
    if definition.scope == "own"
        && !actor
            .as_ref()
            .is_some_and(|a| a.role == "owner" || principal(a) == row.get::<String, _>("principal"))
    {
        return Err(missing());
    }
    Ok((
        tx,
        Access {
            definition,
            actor,
            record: row,
        },
    ))
}
pub fn routes() -> Router<AppState> {
    Router::new()
        .route(
            "/api/sites/{site}/resources/{resource}/records/{record}/activity",
            get(read),
        )
        .route(
            "/api/admin/sites/{site}/resources/{resource}/records/{record}/state",
            axum::routing::put(state),
        )
        .route(
            "/api/admin/sites/{site}/resources/{resource}/records/{record}/comments",
            post(comment),
        )
        .route(
            "/api/admin/sites/{site}/resources/{resource}/records/{record}/comments/{comment}",
            axum::routing::delete(remove_comment),
        )
        .route(
            "/api/admin/sites/{site}/resources/{resource}/records/{record}/comments/{comment}/vote",
            axum::routing::put(vote),
        )
        .route(
            "/api/admin/sites/{site}/resources/{resource}/records/{record}/discussion",
            axum::routing::put(discussion),
        )
}
#[derive(Default, Deserialize)]
#[serde(default, deny_unknown_fields)]
struct Page {
    offset: i64,
}
async fn read(
    State(s): State<AppState>,
    h: HeaderMap,
    Path((site, resource, record)): Path<(String, Uuid, Uuid)>,
    ApiQuery(page): ApiQuery<Page>,
) -> ApiResult<Json<Value>> {
    require((0..=1000).contains(&page.offset), "Invalid discussion page")?;
    let (mut tx, a) = access(&s, &h, &site, resource, record, false).await?;
    let principal = a.actor.as_ref().map(principal);
    let moderator = a
        .actor
        .as_ref()
        .is_some_and(|a| a.role == "owner" || a.role == "editor");
    let manage = a.actor.as_ref().is_some_and(|actor| {
        records::editable(
            &a.definition,
            actor,
            &a.record.get::<String, _>("principal"),
        )
    });
    let mut comments = vec![];
    let mut total = 0i64;
    let mut accepted: Option<Uuid> = None;
    if enabled(&a.definition, "discussion") {
        let rows=sqlx::query("SELECT c.*,COALESCE((SELECT sum(vote) FROM app_comment_votes v WHERE v.comment_id=c.id),0)::bigint AS votes,COALESCE((SELECT vote FROM app_comment_votes v WHERE v.comment_id=c.id AND v.principal=$2),0)::smallint AS own_vote FROM app_comments c WHERE record_id=$1 ORDER BY created_at,id LIMIT 100 OFFSET $3").bind(record).bind(&principal).bind(page.offset).fetch_all(&mut *tx).await?;
        for row in rows {
            comments.push(json!({"id":row.get::<Uuid,_>("id"),"parentId":row.get::<Option<Uuid>,_>("parent_id"),"author":row.get::<String,_>("author"),"body":row.get::<String,_>("body"),"quote":row.get::<Option<String>,_>("quote"),"anchor":row.get::<Option<Value>,_>("anchor"),"timestampMs":if enabled(&a.definition,"timestamps"){row.get::<Option<i32>,_>("timestamp_ms")}else{None},"depth":row.get::<i16,_>("depth"),"deleted":row.get::<bool,_>("deleted"),"revision":row.get::<i64,_>("revision"),"createdAt":row.get::<chrono::DateTime<chrono::Utc>,_>("created_at"),"votes":if enabled(&a.definition,"voting"){row.get::<i64,_>("votes")}else{0},"ownVote":if enabled(&a.definition,"voting"){row.get::<i16,_>("own_vote")}else{0},"canDelete":a.actor.is_some() && (moderator || principal.as_deref()==Some(row.get::<String,_>("principal").as_str()))}));
        }
        total = sqlx::query_scalar("SELECT count(*) FROM app_comments WHERE record_id=$1")
            .bind(record)
            .fetch_one(&mut *tx)
            .await?;
        if enabled(&a.definition, "answers") {
            accepted =
                sqlx::query_scalar("SELECT comment_id FROM app_record_answers WHERE record_id=$1")
                    .bind(record)
                    .fetch_optional(&mut *tx)
                    .await?;
        }
    }
    let own = if let Some(p) = &principal {
        sqlx::query("SELECT * FROM app_record_states WHERE record_id=$1 AND principal=$2")
            .bind(record)
            .bind(p)
            .fetch_optional(&mut *tx)
            .await?
    } else {
        None
    };
    let personal=own.map(|r|json!({"revision":r.get::<i64,_>("revision"),"notes":if enabled(&a.definition,"tracking"){r.get::<String,_>("notes")}else{String::new()},"saved":enabled(&a.definition,"tracking") && r.get::<bool,_>("saved"),"status":if enabled(&a.definition,"tracking"){r.get::<String,_>("status")}else{String::new()},"progress":if enabled(&a.definition,"tracking"){r.get::<i32,_>("progress")}else{0},"rating":if enabled(&a.definition,"tracking"){r.get::<Option<f64>,_>("rating")}else{None},"vote":if enabled(&a.definition,"voting"){r.get::<i16,_>("vote")}else{0},"rsvp":enabled(&a.definition,"rsvp") && r.get::<bool,_>("rsvp")})).unwrap_or(json!({"revision":0,"notes":"","saved":false,"status":"","progress":0,"rating":null,"vote":0,"rsvp":false}));
    let totals=sqlx::query("SELECT COALESCE(sum(vote),0)::bigint AS votes,count(*) FILTER(WHERE rsvp) AS attendees,count(rating) AS ratings,avg(rating) AS rating FROM app_record_states WHERE record_id=$1").bind(record).fetch_one(&mut *tx).await?;
    tx.commit().await?;
    Ok(Json(
        json!({"features":a.definition.features.clone().unwrap_or_default(),"comments":comments,"total":total,"personal":personal,"canParticipate":a.actor.is_some(),"canManage":manage,"closed":a.record.get::<bool,_>("discussion_closed"),"revision":a.record.get::<i64,_>("discussion_revision"),"acceptedCommentId":accepted,"votes":if enabled(&a.definition,"voting"){totals.get::<i64,_>("votes")}else{0},"attendees":if enabled(&a.definition,"rsvp"){totals.get::<i64,_>("attendees")}else{0},"ratingCount":if enabled(&a.definition,"tracking"){totals.get::<i64,_>("ratings")}else{0},"averageRating":if enabled(&a.definition,"tracking"){totals.get::<Option<f64>,_>("rating")}else{None}}),
    ))
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Personal {
    notes: Option<String>,
    revision: i64,
    saved: bool,
    status: String,
    progress: i32,
    rating: Option<f64>,
    vote: i16,
    rsvp: bool,
}
async fn state(
    State(s): State<AppState>,
    h: HeaderMap,
    Path((site, resource, record)): Path<(String, Uuid, Uuid)>,
    ApiJson(input): ApiJson<Personal>,
) -> ApiResult<Json<Value>> {
    require(
        (0..=1000000).contains(&input.progress)
            && (-1..=1).contains(&input.vote)
            && [
                "",
                "planned",
                "in-progress",
                "completed",
                "on-hold",
                "dropped",
            ]
            .contains(&input.status.as_str())
            && input
                .rating
                .is_none_or(|v| v.is_finite() && (0.0..=10.0).contains(&v)),
        "Invalid personal state",
    )?;
    require(
        input
            .notes
            .as_ref()
            .is_none_or(|v| v.chars().count() <= 2000 && !v.contains('\0')),
        "Keep personal notes under 2,000 characters",
    )?;
    let (mut tx, a) = access(&s, &h, &site, resource, record, true).await?;
    let p = principal(a.actor.as_ref().unwrap());
    let old = sqlx::query("SELECT * FROM app_record_states WHERE record_id=$1 AND principal=$2")
        .bind(record)
        .bind(&p)
        .fetch_optional(&mut *tx)
        .await?;
    conflict(
        old.as_ref().map(|r| r.get("revision")).unwrap_or(0),
        input.revision,
    )?;
    // Disabled features preserve their stored values and cannot be manipulated through this endpoint.
    let tracking = enabled(&a.definition, "tracking");
    let voting = enabled(&a.definition, "voting");
    let rsvp = enabled(&a.definition, "rsvp");
    require(
        tracking || voting || rsvp,
        "No personal interactions enabled",
    )?;
    let notes = if tracking {
        input
            .notes
            .unwrap_or_else(|| old.as_ref().map(|r| r.get("notes")).unwrap_or_default())
    } else {
        old.as_ref().map(|r| r.get("notes")).unwrap_or_default()
    };
    let saved = if tracking {
        input.saved
    } else {
        old.as_ref().is_some_and(|r| r.get("saved"))
    };
    let status = if tracking {
        input.status
    } else {
        old.as_ref().map(|r| r.get("status")).unwrap_or_default()
    };
    let progress = if tracking {
        input.progress
    } else {
        old.as_ref().map(|r| r.get("progress")).unwrap_or(0)
    };
    let rating = if tracking {
        input.rating
    } else {
        old.as_ref().and_then(|r| r.get::<Option<f64>, _>("rating"))
    };
    let vote = if voting {
        input.vote
    } else {
        old.as_ref().map(|r| r.get("vote")).unwrap_or(0)
    };
    let going = if rsvp {
        input.rsvp
    } else {
        old.as_ref().is_some_and(|r| r.get("rsvp"))
    };
    sqlx::query("INSERT INTO app_record_states(record_id,principal,saved,status,progress,rating,vote,rsvp,notes) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT(record_id,principal) DO UPDATE SET saved=$3,status=$4,progress=$5,rating=$6,vote=$7,rsvp=$8,notes=$9,revision=app_record_states.revision+1").bind(record).bind(p).bind(saved).bind(status).bind(progress).bind(rating).bind(vote).bind(going).bind(notes).execute(&mut *tx).await?;
    tx.commit().await?;
    Ok(Json(json!({"revision":input.revision+1})))
}
#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct TextAnchor {
    source: String,
    start: usize,
    exact: String,
    prefix: String,
    suffix: String,
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
struct Comment {
    anchor: Option<TextAnchor>,
    timestamp_ms: Option<i32>,
    body: String,
    parent_id: Option<Uuid>,
    quote: Option<String>,
}
async fn comment(
    State(s): State<AppState>,
    h: HeaderMap,
    Path((site, resource, record)): Path<(String, Uuid, Uuid)>,
    ApiJson(input): ApiJson<Comment>,
) -> ApiResult<Json<Value>> {
    require(
        !input.body.trim().is_empty()
            && input.body.chars().count() <= 5000
            && !input.body.contains('\0'),
        "Write a comment under 5,000 characters",
    )?;
    let (mut tx, a) = access(&s, &h, &site, resource, record, true).await?;
    require(
        enabled(&a.definition, "discussion"),
        "Discussion is disabled",
    )?;
    if a.record.get::<bool, _>("discussion_closed") {
        return Err(ApiError(
            StatusCode::CONFLICT,
            "This discussion is closed".into(),
        ));
    }
    if let Some(q) = &input.quote {
        let doc: Value = a.record.get("document");
        require(
            enabled(&a.definition, "annotations")
                && !q.is_empty()
                && q.chars().count() <= 2000
                && (doc["body"].as_str().is_some_and(|body| body.contains(q))
                    || a.definition.fields.iter().any(|f| {
                        f.id == "lyrics"
                            && f.r#type == "longtext"
                            && doc["values"][&f.id]
                                .as_str()
                                .is_some_and(|lyrics| lyrics.contains(q))
                    })),
            "Quote a passage from this entry",
        )?;
    }
    if let Some(anchor) = &input.anchor {
        let doc: Value = a.record.get("document");
        require(
            ["body", "lyrics"].contains(&anchor.source.as_str())
                && anchor.start <= 100000
                && anchor.prefix.chars().count() <= 32
                && anchor.suffix.chars().count() <= 32
                && input.quote.as_ref() == Some(&anchor.exact),
            "Invalid annotation anchor",
        )?;
        let value = if anchor.source == "body" {
            doc["body"].as_str()
        } else {
            doc["values"]["lyrics"].as_str()
        }
        .unwrap_or("");
        let chars: Vec<char> = value.chars().collect();
        let end = anchor.start.saturating_add(anchor.exact.chars().count());
        require(
            end <= chars.len()
                && chars[anchor.start.min(chars.len())..end.min(chars.len())]
                    .iter()
                    .collect::<String>()
                    == anchor.exact
                && chars[anchor.start.saturating_sub(32)..anchor.start.min(chars.len())]
                    .iter()
                    .collect::<String>()
                    == anchor.prefix
                && chars[end.min(chars.len())..(end + 32).min(chars.len())]
                    .iter()
                    .collect::<String>()
                    == anchor.suffix,
            "The passage changed; select it again before posting",
        )?;
    }
    if let Some(ms) = input.timestamp_ms {
        require(
            enabled(&a.definition, "timestamps") && (0..=86400000).contains(&ms),
            "Timestamped comments are disabled or out of range",
        )?;
    }
    let depth = if let Some(parent) = input.parent_id {
        let row =
            sqlx::query("SELECT depth,deleted FROM app_comments WHERE id=$1 AND record_id=$2")
                .bind(parent)
                .bind(record)
                .fetch_optional(&mut *tx)
                .await?
                .ok_or_else(missing)?;
        require(
            !row.get::<bool, _>("deleted"),
            "Cannot reply to a removed comment",
        )?;
        row.get::<i16, _>("depth") + 1
    } else {
        0
    };
    require(
        depth <= 4,
        "Reply limit reached; start a new top-level comment",
    )?;
    let actor = a.actor.as_ref().unwrap();
    let p = principal(actor);
    let count: i64 = sqlx::query_scalar("SELECT count(*) FROM app_comments WHERE record_id=$1")
        .bind(record)
        .fetch_one(&mut *tx)
        .await?;
    require(
        count < 1000,
        "This discussion has reached its comment limit",
    )?;
    // Serialize the per-account rate check across different sources as well.
    sqlx::query("SELECT pg_advisory_xact_lock(hashtextextended($1,31))")
        .bind(&p)
        .execute(&mut *tx)
        .await?;
    let recent:i64=sqlx::query_scalar("SELECT count(*) FROM app_comments WHERE principal=$1 AND created_at>now()-interval '1 hour'").bind(&p).fetch_one(&mut *tx).await?;
    if recent >= 100 {
        return Err(ApiError(
            StatusCode::TOO_MANY_REQUESTS,
            "Comment limit reached; try again later".into(),
        ));
    }
    let id = Uuid::new_v4();
    sqlx::query("INSERT INTO app_comments(id,record_id,parent_id,principal,author,body,quote,depth,timestamp_ms,anchor) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)").bind(id).bind(record).bind(input.parent_id).bind(&p).bind(&actor.name).bind(input.body.trim()).bind(input.quote).bind(depth).bind(input.timestamp_ms).bind(input.anchor.as_ref().map(|a| serde_json::to_value(a).expect("serializable anchor"))).execute(&mut *tx).await?;
    crate::personal_events::changed(&s, &mut tx, record, &p).await?;
    tx.commit().await?;
    Ok(Json(json!({"id":id})))
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Revision {
    revision: i64,
}
async fn remove_comment(
    State(s): State<AppState>,
    h: HeaderMap,
    Path((site, resource, record, comment)): Path<(String, Uuid, Uuid, Uuid)>,
    ApiQuery(input): ApiQuery<Revision>,
) -> ApiResult<Json<Value>> {
    let (mut tx, a) = access(&s, &h, &site, resource, record, true).await?;
    let row =
        sqlx::query("SELECT principal,revision FROM app_comments WHERE id=$1 AND record_id=$2")
            .bind(comment)
            .bind(record)
            .fetch_optional(&mut *tx)
            .await?
            .ok_or_else(missing)?;
    let actor = a.actor.as_ref().unwrap();
    authorize(
        actor.role == "owner"
            || actor.role == "editor"
            || principal(actor) == row.get::<String, _>("principal"),
    )?;
    conflict(row.get("revision"), input.revision)?;
    sqlx::query(
        "UPDATE app_comments SET body='',quote=NULL,anchor=NULL,timestamp_ms=NULL,deleted=true,revision=revision+1 WHERE id=$1",
    )
    .bind(comment)
    .execute(&mut *tx)
    .await?;
    sqlx::query("DELETE FROM app_record_answers WHERE comment_id=$1")
        .bind(comment)
        .execute(&mut *tx)
        .await?;
    sqlx::query("UPDATE app_records SET discussion_revision=discussion_revision+1 WHERE id=$1")
        .bind(record)
        .execute(&mut *tx)
        .await?;
    tx.commit().await?;
    Ok(Json(json!({"removed":true})))
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Vote {
    vote: i16,
}
async fn vote(
    State(s): State<AppState>,
    h: HeaderMap,
    Path((site, resource, record, comment)): Path<(String, Uuid, Uuid, Uuid)>,
    ApiJson(input): ApiJson<Vote>,
) -> ApiResult<Json<Value>> {
    require((-1..=1).contains(&input.vote), "Invalid vote")?;
    let (mut tx, a) = access(&s, &h, &site, resource, record, true).await?;
    require(
        enabled(&a.definition, "discussion") && enabled(&a.definition, "voting"),
        "Voting is disabled",
    )?;
    let exists: bool = sqlx::query_scalar(
        "SELECT EXISTS(SELECT 1 FROM app_comments WHERE id=$1 AND record_id=$2 AND NOT deleted)",
    )
    .bind(comment)
    .bind(record)
    .fetch_one(&mut *tx)
    .await?;
    require(exists, "Comment is unavailable")?;
    let p = principal(a.actor.as_ref().unwrap());
    if input.vote == 0 {
        sqlx::query("DELETE FROM app_comment_votes WHERE comment_id=$1 AND principal=$2")
            .bind(comment)
            .bind(p)
            .execute(&mut *tx)
            .await?;
    } else {
        sqlx::query("INSERT INTO app_comment_votes(comment_id,principal,vote) VALUES($1,$2,$3) ON CONFLICT(comment_id,principal) DO UPDATE SET vote=$3").bind(comment).bind(p).bind(input.vote).execute(&mut *tx).await?;
    }
    tx.commit().await?;
    Ok(Json(json!({"voted":true})))
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
struct Discussion {
    revision: i64,
    closed: bool,
    accepted_comment_id: Option<Uuid>,
}
async fn discussion(
    State(s): State<AppState>,
    h: HeaderMap,
    Path((site, resource, record)): Path<(String, Uuid, Uuid)>,
    ApiJson(input): ApiJson<Discussion>,
) -> ApiResult<Json<Value>> {
    let (mut tx, a) = access(&s, &h, &site, resource, record, true).await?;
    let actor = a.actor.as_ref().unwrap();
    authorize(
        enabled(&a.definition, "discussion")
            && records::editable(
                &a.definition,
                actor,
                &a.record.get::<String, _>("principal"),
            ),
    )?;
    conflict(a.record.get("discussion_revision"), input.revision)?;
    if let Some(comment) = input.accepted_comment_id {
        require(
            enabled(&a.definition, "answers"),
            "Accepted answers are disabled",
        )?;
        let exists:bool=sqlx::query_scalar("SELECT EXISTS(SELECT 1 FROM app_comments WHERE id=$1 AND record_id=$2 AND parent_id IS NULL AND NOT deleted)").bind(comment).bind(record).fetch_one(&mut *tx).await?;
        require(
            exists,
            "Choose an available top-level answer from this entry",
        )?;
        sqlx::query("INSERT INTO app_record_answers(record_id,comment_id) VALUES($1,$2) ON CONFLICT(record_id) DO UPDATE SET comment_id=$2").bind(record).bind(comment).execute(&mut *tx).await?;
    } else if enabled(&a.definition, "answers") {
        sqlx::query("DELETE FROM app_record_answers WHERE record_id=$1")
            .bind(record)
            .execute(&mut *tx)
            .await?;
    }
    sqlx::query("UPDATE app_records SET discussion_closed=$2,discussion_revision=discussion_revision+1 WHERE id=$1").bind(record).bind(input.closed).execute(&mut *tx).await?;
    tx.commit().await?;
    Ok(Json(json!({"revision":input.revision+1})))
}
