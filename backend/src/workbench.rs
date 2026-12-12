//! Permission-aware discovery, links and reusable media; no private record is a search result by accident.
use crate::*;
use axum::extract::{Path, Query};
use records::{authorize, principal, require};
use sqlx::Row;
pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/api/explore", get(search))
        .route(
            "/api/sites/{site}/resources/{resource}/records/{record}/links",
            get(links).post(link),
        )
        .route(
            "/api/sites/{site}/resources/{resource}/records/{record}/links/{link}",
            axum::routing::delete(unlink),
        )
        .route("/api/admin/media-library", get(media))
        .route(
            "/api/admin/sites/{site}/publication-review",
            get(publication_review),
        )
        .route("/api/admin/media-library/{id}", axum::routing::put(rename))
}
async fn publication_review(
    State(s): State<AppState>,
    h: HeaderMap,
    Path(site): Path<String>,
) -> ApiResult<Json<Value>> {
    let actor = accounts::actor(&s, &h).await?;
    let mut tx = s.pool.begin().await?;
    sqlx::query("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY")
        .execute(&mut *tx)
        .await?;
    let project = sqlx::query(
        "SELECT draft,published,revision,published_revision FROM site_projects WHERE id=$1",
    )
    .bind(&site)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or_else(missing)?;
    let draft: Value = project.get("draft");
    let published: Option<Value> = project.get("published");
    let rows = sqlx::query("SELECT id,definition,revision FROM app_resources WHERE site_id=$1 ORDER BY created_at,id LIMIT 101")
        .bind(&site).fetch_all(&mut *tx).await?;
    require(
        rows.len() <= 100,
        "Publication review supports up to 100 sections",
    )?;
    let mut sections = Vec::new();
    for row in rows {
        let id: Uuid = row.get("id");
        let definition: records::Definition =
            serde_json::from_value(row.get("definition")).map_err(|_| bad("Invalid section"))?;
        let all = actor.role == "owner" || definition.scope == "all";
        let live: i64 = sqlx::query_scalar(
            "SELECT count(*) FROM app_records WHERE resource_id=$1 AND ($2 OR principal=$3)",
        )
        .bind(id)
        .bind(all)
        .bind(principal(&actor))
        .fetch_one(&mut *tx)
        .await?;
        let can_edit_all = records::editable(&definition, &actor, "~other");
        let pending: i64 = sqlx::query_scalar("SELECT count(*) FROM content_drafts WHERE resource_id=$1 AND $2 AND ($3 OR principal=$4)")
            .bind(id).bind(records::writable(&definition, &actor)).bind(can_edit_all).bind(principal(&actor)).fetch_one(&mut *tx).await?;
        let in_draft = site_builder::resource_reachable(draft.clone(), id)?;
        let palace_key = if definition.scope == "own" {
            principal(&actor)
        } else {
            String::new()
        };
        let palace = sqlx::query("SELECT revision,published IS NOT NULL AS has_published,document IS DISTINCT FROM published AS changed FROM palace_layouts WHERE resource_id=$1 AND principal=$2")
            .bind(id).bind(palace_key).fetch_optional(&mut *tx).await?;
        let palace = palace.map(|p| json!({"revision":p.get::<i64,_>("revision"),"hasPublished":p.get::<bool,_>("has_published"),"changed":p.get::<bool,_>("changed"),"canPublish":records::writable(&definition,&actor) && (definition.scope=="own" || actor.role=="owner" || actor.role=="editor")}));
        let in_published = published
            .clone()
            .map(|p| site_builder::resource_reachable(p, id))
            .transpose()?
            .unwrap_or(false);
        sections.push(json!({"resource":records::resource_json(id,&site,row.get("revision"),&definition),"liveEntries":live,"pendingDrafts":pending,"inDraft":in_draft,"inPublished":in_published,"publicEligible":definition.read=="public" && definition.scope=="all","palace":palace}));
    }
    tx.commit().await?;
    Ok(Json(
        json!({"revision":project.get::<i64,_>("revision"),"publishedRevision":project.get::<Option<i64>,_>("published_revision"),"sections":sections}),
    ))
}
pub(crate) async fn visible(
    s: &AppState,
    h: &HeaderMap,
    site: &str,
    resource: Uuid,
    id: Uuid,
) -> ApiResult<(
    records::Definition,
    Option<accounts::Actor>,
    sqlx::postgres::PgRow,
)> {
    let (mut tx, d, a, _) = records::locked_source(s, h, site, resource, false).await?;
    let row = sqlx::query("SELECT a.*,rs.score AS ranking_rating FROM app_records a LEFT JOIN app_rank_scores rs ON rs.record_id=a.id AND rs.resource_id=a.resource_id WHERE a.resource_id=$1 AND a.id=$2")
        .bind(resource)
        .bind(id)
        .fetch_optional(&mut *tx)
        .await?
        .ok_or_else(missing)?;
    if d.scope == "own" {
        authorize(a.as_ref().is_some_and(|a| {
            a.role == "owner" || principal(a) == row.get::<String, _>("principal")
        }))?;
    }
    Ok((d, a, row))
}
#[derive(Default, Deserialize)]
#[serde(default, deny_unknown_fields)]
struct Search {
    q: String,
    site: Option<String>,
    record: Option<Uuid>,
}
async fn search(
    State(s): State<AppState>,
    h: HeaderMap,
    Query(q): Query<Search>,
) -> ApiResult<Json<Value>> {
    require(q.q.chars().count() <= 200, "Enter 1–200 search characters")?;
    let pattern = format!(
        "%{}%",
        q.q.replace('\\', "\\\\")
            .replace('%', "\\%")
            .replace('_', "\\_")
    );
    // Page discovery follows the exact document (draft for editors, published for visitors).
    let actor = accounts::actor(&s, &h).await.ok();
    let grants = if let Some(a) = &actor {
        document_access::library_grants(&s, a).await?
    } else {
        Default::default()
    };
    // Link sharing is not directory listing. Uninvited readers can search a
    // specific shared document, but cannot enumerate it through global search.
    let sites = sqlx::query(
        "SELECT p.id,p.draft,p.published FROM site_projects p
        LEFT JOIN document_access d ON d.site_id=p.id
        WHERE ($1::text IS NULL OR p.id=$1) AND p.id <> 'studio-interface'
        AND (p.id=ANY($2) OR (d.site_id IS NULL AND p.published IS NOT NULL)
             OR ($1=p.id AND d.visibility='public'))
        ORDER BY p.id",
    )
    .bind(&q.site)
    .bind(grants.keys().collect::<Vec<_>>())
    .fetch_all(&s.pool)
    .await?;
    let rows=sqlx::query("SELECT a.id,a.resource_id,r.site_id,r.revision FROM app_records a JOIN app_resources r ON r.id=a.resource_id WHERE r.site_id=ANY($2) AND ($3::uuid IS NULL OR a.id=$3) AND (a.document->>'title' ILIKE $1 OR a.document->>'body' ILIKE $1 OR (a.document->'values')::text ILIKE $1) ORDER BY a.updated_at DESC,a.id LIMIT 500").bind(&pattern).bind(sites.iter().map(|row|row.get::<&str,_>("id")).collect::<Vec<_>>()).bind(q.record).fetch_all(&s.pool).await?;
    let mut results = Vec::new();
    for row in rows {
        let site: String = row.get("site_id");
        let resource: Uuid = row.get("resource_id");
        let id: Uuid = row.get("id");
        if let Ok((d, a, record)) = visible(&s, &h, &site, resource, id).await {
            results.push(json!({"id":id,"siteId":site,"resourceId":resource,"resource":records::resource_json(resource,&site,row.get("revision"),&d),"source":d.name,"title":record.get::<Value,_>("document")["title"],"record":records::record_json(&record,&d,a.as_ref())}));
            if results.len() >= 50 {
                break;
            }
        }
    }
    let mut pages = Vec::new();
    for site in sites {
        let role = grants.get(site.get::<&str, _>("id"));
        let preview = role.is_some_and(|r| r != "viewer");
        let document = if role.is_some() {
            site.get::<Value, _>("draft")
        } else {
            site.get::<Option<Value>, _>("published")
                .unwrap_or(Value::Null)
        };
        for page in document["pages"].as_array().into_iter().flatten() {
            let hay = format!(
                "{} {} {}",
                page["title"].as_str().unwrap_or(""),
                page["description"].as_str().unwrap_or(""),
                page["path"].as_str().unwrap_or("")
            );
            if q.record.is_none()
                && hay.to_lowercase().contains(&q.q.to_lowercase())
                && pages.len() < 50
            {
                pages.push(json!({"siteId":site.get::<String,_>("id"),"title":page["title"],"path":page["path"],"preview":preview}));
            }
        }
    }
    let legacy = if q.record.is_none() && q.site.as_deref().is_none_or(|id| id == "main") {
        sqlx::query("SELECT kind,id,data FROM documents WHERE data->>'status'='published' AND (data->>'title' ILIKE $1 OR data->>'excerpt' ILIKE $1 OR data->>'body' ILIKE $1 OR data->>'note' ILIKE $1) ORDER BY updated_at DESC,id LIMIT 50")
            .bind(&pattern).fetch_all(&s.pool).await?.iter().map(|r| {
                let data:Value=r.get("data"); let kind:String=r.get("kind");
                json!({"title":data["title"],"summary":if kind=="entries"{&data["excerpt"]}else{&data["subtitle"]},"href":format!("/{}/{}",if kind=="entries"{"journal"}else{"memories"},r.get::<String,_>("id"))})
            }).collect::<Vec<_>>()
    } else {
        vec![]
    };
    Ok(Json(
        json!({"results":results,"pages":pages,"legacy":legacy,"limited":true}),
    ))
}
type Scope = (String, Uuid, Uuid);
async fn links(
    State(s): State<AppState>,
    h: HeaderMap,
    Path((site, resource, id)): Path<Scope>,
) -> ApiResult<Json<Value>> {
    let (d, a, record) = visible(&s, &h, &site, resource, id).await?;
    let rows=sqlx::query("SELECT l.*,a.resource_id FROM record_links l JOIN app_records a ON a.id=CASE WHEN l.from_record=$1 THEN l.to_record ELSE l.from_record END WHERE l.from_record=$1 OR l.to_record=$1 ORDER BY l.created_at LIMIT 100").bind(id).fetch_all(&s.pool).await?;
    let mut result = Vec::new();
    for link in rows {
        let outgoing = link.get::<Uuid, _>("from_record") == id;
        let other = link.get::<Uuid, _>(if outgoing { "to_record" } else { "from_record" });
        let other_resource: Uuid = link.get("resource_id");
        if let Ok((other_def, _, other_row)) = visible(&s, &h, &site, other_resource, other).await {
            let (from_d, from_row) = if outgoing {
                (&d, &record)
            } else {
                (&other_def, &other_row)
            };
            result.push(json!({"id":link.get::<Uuid,_>("id"),"label":link.get::<String,_>("label"),"incoming":!outgoing,"targetId":other,"resourceId":other_resource,"title":other_row.get::<Value,_>("document")["title"],"canRemove":a.as_ref().is_some_and(|a|records::editable(from_d,a,&from_row.get::<String,_>("principal")))}));
        }
    }
    Ok(Json(json!({"links":result})))
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
struct Link {
    resource_id: Uuid,
    record_id: Uuid,
    label: String,
}
async fn link(
    State(s): State<AppState>,
    h: HeaderMap,
    Path((site, resource, id)): Path<Scope>,
    ApiJson(input): ApiJson<Link>,
) -> ApiResult<Json<Value>> {
    origin(&s, &h)?;
    let a = document_access::require(&s, &h, &site, false).await?;
    require(
        id != input.record_id
            && !input.label.trim().is_empty()
            && input.label.chars().count() <= 60
            && !input.label.contains('\0'),
        "Choose another entry and a label up to 60 characters",
    )?;
    let mut tx = s.pool.begin().await?;
    // Match record/source updates' lock order. Sorted source locks also serialize reciprocal links without deadlocks.
    let mut sources = vec![resource, input.resource_id];
    sources.sort();
    sources.dedup();
    let mut definitions = std::collections::BTreeMap::new();
    for source in sources {
        definitions.insert(source, records::load(&mut tx, &site, source).await?.0);
    }
    let d = &definitions[&resource];
    let row = sqlx::query("SELECT principal FROM app_records WHERE id=$1 AND resource_id=$2")
        .bind(id)
        .bind(resource)
        .fetch_optional(&mut *tx)
        .await?
        .ok_or_else(missing)?;
    authorize(records::editable(d, &a, &row.get::<String, _>("principal")))?;
    let other = sqlx::query("SELECT principal FROM app_records WHERE id=$1 AND resource_id=$2")
        .bind(input.record_id)
        .bind(input.resource_id)
        .fetch_optional(&mut *tx)
        .await?
        .ok_or_else(missing)?;
    authorize(
        definitions[&input.resource_id].scope != "own"
            || a.role == "owner"
            || principal(&a) == other.get::<String, _>("principal"),
    )?;
    let n: i64 = sqlx::query_scalar("SELECT count(*) FROM record_links WHERE from_record=$1")
        .bind(id)
        .fetch_one(&mut *tx)
        .await?;
    require(n < 100, "At most 100 links per entry")?;
    let link = Uuid::new_v4();
    sqlx::query("INSERT INTO record_links(id,from_record,to_record,label,created_by) VALUES($1,$2,$3,$4,$5) ON CONFLICT(from_record,to_record,label) DO NOTHING").bind(link).bind(id).bind(input.record_id).bind(input.label.trim()).bind(principal(&a)).execute(&mut *tx).await?;
    tx.commit().await?;
    Ok(Json(json!({"saved":true})))
}
async fn unlink(
    State(s): State<AppState>,
    h: HeaderMap,
    Path((site, resource, record, id)): Path<(String, Uuid, Uuid, Uuid)>,
) -> ApiResult<StatusCode> {
    origin(&s, &h)?;
    visible(&s, &h, &site, resource, record).await?;
    let row=sqlx::query("SELECT l.from_record,a.resource_id FROM record_links l JOIN app_records a ON a.id=l.from_record WHERE l.id=$1 AND (l.from_record=$2 OR l.to_record=$2)").bind(id).bind(record).fetch_optional(&s.pool).await?.ok_or_else(missing)?;
    let (d, a, from) = visible(
        &s,
        &h,
        &site,
        row.get("resource_id"),
        row.get("from_record"),
    )
    .await?;
    let a = a.ok_or_else(missing)?;
    authorize(records::editable(
        &d,
        &a,
        &from.get::<String, _>("principal"),
    ))?;
    sqlx::query("DELETE FROM record_links WHERE id=$1")
        .bind(id)
        .execute(&s.pool)
        .await?;
    Ok(StatusCode::NO_CONTENT)
}
#[derive(Default, Deserialize)]
#[serde(default, deny_unknown_fields)]
struct MediaQuery {
    site: Option<String>,
    q: String,
    offset: i64,
}
async fn media(
    State(s): State<AppState>,
    h: HeaderMap,
    Query(q): Query<MediaQuery>,
) -> ApiResult<Json<Value>> {
    let a = accounts::actor(&s, &h).await?;
    require(
        q.q.chars().count() <= 200 && (0..=20000).contains(&q.offset),
        "Invalid media query",
    )?;
    let rows=sqlx::query("SELECT id,label,site_id,app_principal,app_resource_id FROM media WHERE ($1::text IS NULL OR site_id=$1) AND ($2='' OR label ILIKE '%'||$2||'%') ORDER BY id DESC LIMIT 50 OFFSET $3").bind(&q.site).bind(&q.q).bind(q.offset).fetch_all(&s.pool).await?;
    let has_more = rows.len() == 50;
    let mut result = Vec::new();
    for row in rows {
        let id: Uuid = row.get("id");
        if records::private_asset(&s, &h, "media", id).await.is_ok()
            && accounts::private_media(
                &s,
                &h,
                row.get("site_id"),
                row.get::<Option<Uuid>, _>("app_resource_id").is_some(),
            )
            .await
            .is_ok()
        {
            let uses: i64 = sqlx::query_scalar(
                "SELECT count(*) FROM app_records WHERE document::text LIKE '%'||$1||'%'",
            )
            .bind(format!("/api/media/{id}"))
            .fetch_one(&s.pool)
            .await?;
            result.push(json!({"id":id,"label":row.get::<String,_>("label"),"siteId":row.get::<Option<String>,_>("site_id"),"imageUrl":format!("/api/media/{id}"),"uses":if a.role=="owner"{Some(uses)}else{None},"canRename":a.role=="owner"||row.get::<Option<String>,_>("app_principal").as_deref()==Some(principal(&a).as_str())}));
        }
    }
    Ok(Json(
        json!({"media":result,"offset":q.offset,"hasMore":has_more}),
    ))
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Rename {
    label: String,
}
async fn rename(
    State(s): State<AppState>,
    h: HeaderMap,
    Path(id): Path<Uuid>,
    ApiJson(input): ApiJson<Rename>,
) -> ApiResult<StatusCode> {
    origin(&s, &h)?;
    let a = accounts::actor(&s, &h).await?;
    records::private_asset(&s, &h, "media", id).await?;
    let owner: Option<String> = sqlx::query_scalar("SELECT app_principal FROM media WHERE id=$1")
        .bind(id)
        .fetch_one(&s.pool)
        .await?;
    authorize(a.role == "owner" || owner.as_deref() == Some(principal(&a).as_str()))?;
    require(
        input.label.chars().count() <= 100 && !input.label.contains('\0'),
        "Use a label up to 100 characters",
    )?;
    sqlx::query("UPDATE media SET label=$2 WHERE id=$1")
        .bind(id)
        .bind(input.label.trim())
        .execute(&s.pool)
        .await?;
    Ok(StatusCode::NO_CONTENT)
}
