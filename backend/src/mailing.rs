//! Mailing consent, recipient privacy and delivery are independent of page records.
use crate::records::{authorize, require};
use crate::*;
use axum::{
    extract::{Path, Query},
    routing::get,
};
use sqlx::Row;

pub struct Mailer {
    key: Option<String>,
    from: String,
    deliver: bool,
    endpoint: String,
}
impl Mailer {
    pub fn new(
        key: Option<String>,
        from: Option<String>,
        deliver: bool,
    ) -> Result<Self, Box<dyn std::error::Error>> {
        match (key, from) {
            (None, None) => Ok(Self {
                key: None,
                from: String::new(),
                deliver: false,
                endpoint: "https://api.resend.com/emails".into(),
            }),
            (Some(key), Some(from)) if !key.trim().is_empty() && email(&from).is_ok() => Ok(Self {
                key: Some(key),
                from,
                deliver,
                endpoint: "https://api.resend.com/emails".into(),
            }),
            _ => Err("Set RESEND_API_KEY and MAIL_FROM (a plain email address), or neither".into()),
        }
    }
    pub fn from_env() -> Result<Self, Box<dyn std::error::Error>> {
        Self::new(
            std::env::var("RESEND_API_KEY")
                .ok()
                .filter(|s| !s.is_empty()),
            std::env::var("MAIL_FROM").ok().filter(|s| !s.is_empty()),
            std::env::var("MAIL_DELIVERY_ENABLED").as_deref() != Ok("false"),
        )
    }
    fn enabled(&self) -> bool {
        self.key.is_some()
    }
    fn require(&self) -> ApiResult<()> {
        if self.enabled() {
            Ok(())
        } else {
            Err(ApiError(
                StatusCode::SERVICE_UNAVAILABLE,
                "Email delivery is not configured yet".into(),
            ))
        }
    }
}
fn email(raw: &str) -> ApiResult<String> {
    let value = raw.trim().to_ascii_lowercase();
    let Some((local, domain)) = value.split_once('@') else {
        return Err(bad("Enter a valid email address"));
    };
    require(
        value.is_ascii()
            && value.len() <= 254
            && !local.is_empty()
            && local.len() <= 64
            && !local.starts_with('.')
            && !local.ends_with('.')
            && !local.contains("..")
            && local
                .bytes()
                .all(|c| c.is_ascii_alphanumeric() || b".!#$%&'*+/=?^_`{|}~-".contains(&c))
            && domain.contains('.')
            && domain.split('.').all(|p| {
                !p.is_empty()
                    && p.len() <= 63
                    && !p.starts_with('-')
                    && !p.ends_with('-')
                    && p.bytes().all(|c| c.is_ascii_alphanumeric() || c == b'-')
            }),
        "Enter a valid email address",
    )?;
    Ok(value)
}
fn token() -> String {
    format!("{}{}", Uuid::new_v4().simple(), Uuid::new_v4().simple())
}
fn check_token(t: &str) -> ApiResult<()> {
    require(
        t.len() == 64 && t.bytes().all(|c| c.is_ascii_hexdigit()),
        "This email link is invalid or has expired",
    )
}
fn text(value: &str, max: usize) -> ApiResult<()> {
    require(
        !value.trim().is_empty() && value.chars().count() <= max && !value.contains('\0'),
        "Check the length of your email content",
    )
}
fn action_url(s: &AppState, action: &str, token: &str) -> String {
    format!("{}/studio/mailing/{action}#token={token}", s.config.origin)
}
async fn owner(s: &AppState, h: &HeaderMap) -> ApiResult<()> {
    let a = accounts::actor(s, h).await?;
    authorize(a.role == "owner")
}
async fn list(s: &AppState, site: &str, id: Uuid) -> ApiResult<String> {
    sqlx::query_scalar("SELECT name FROM mailing_lists WHERE site_id=$1 AND id=$2")
        .bind(site)
        .bind(id)
        .fetch_optional(&s.pool)
        .await?
        .ok_or_else(missing)
}
async fn published(s: &AppState, site: &str, id: Uuid) -> ApiResult<bool> {
    site_builder::published_mailing_list(&s.pool, site, id).await
}
pub fn routes() -> Router<AppState> {
    Router::new()
        .route(
            "/api/admin/sites/{site}/mailing-lists",
            get(lists).post(create),
        )
        .route("/api/admin/sites/{site}/mailing-lists/{id}", get(manage))
        .route(
            "/api/admin/sites/{site}/mailing-lists/{id}/campaigns",
            post(campaign),
        )
        .route(
            "/api/sites/{site}/mailing-lists/{id}",
            get(info).post(subscribe),
        )
        .route(
            "/api/admin/sites/{site}/mailing-lists/{id}/subscribers/{subscriber}",
            axum::routing::delete(remove_subscriber),
        )
        .route("/api/mailing/confirm", post(confirm))
        .route("/api/mailing/unsubscribe", post(unsubscribe))
}
async fn lists(
    State(s): State<AppState>,
    h: HeaderMap,
    Path(site): Path<String>,
) -> ApiResult<Json<Value>> {
    let actor = accounts::actor(&s, &h).await?;
    let rows =
        sqlx::query("SELECT id,name FROM mailing_lists WHERE site_id=$1 ORDER BY created_at")
            .bind(site)
            .fetch_all(&s.pool)
            .await?;
    Ok(Json(
        json!({"lists":rows.iter().map(|r|json!({"id":r.get::<Uuid,_>("id"),"name":r.get::<String,_>("name")})).collect::<Vec<_>>(),"configured":s.mail.enabled(),"canManage":actor.role=="owner"}),
    ))
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct NewList {
    name: String,
}
async fn create(
    State(s): State<AppState>,
    h: HeaderMap,
    Path(site): Path<String>,
    ApiJson(i): ApiJson<NewList>,
) -> ApiResult<Json<Value>> {
    origin(&s, &h)?;
    owner(&s, &h).await?;
    text(&i.name, 100)?;
    require(
        !i.name.chars().any(char::is_control),
        "Keep the list name on one line",
    )?;
    let mut tx = s.pool.begin().await?;
    sqlx::query("SELECT id FROM site_projects WHERE id=$1 FOR UPDATE")
        .bind(&site)
        .fetch_optional(&mut *tx)
        .await?
        .ok_or_else(missing)?;
    let count: i64 = sqlx::query_scalar("SELECT count(*) FROM mailing_lists WHERE site_id=$1")
        .bind(&site)
        .fetch_one(&mut *tx)
        .await?;
    require(count < 10, "This website already has ten mailing lists")?;
    let id = Uuid::new_v4();
    sqlx::query("INSERT INTO mailing_lists(id,site_id,name) VALUES($1,$2,$3)")
        .bind(id)
        .bind(site)
        .bind(i.name.trim())
        .execute(&mut *tx)
        .await?;
    tx.commit().await?;
    Ok(Json(json!({"id":id,"name":i.name.trim()})))
}
async fn info(
    State(s): State<AppState>,
    h: HeaderMap,
    Path((site, id)): Path<(String, Uuid)>,
) -> ApiResult<Json<Value>> {
    let name = list(&s, &site, id).await?;
    let actor = accounts::actor(&s, &h).await.ok();
    let live = published(&s, &site, id).await?;
    if !live && actor.is_none() {
        return Err(missing());
    }
    Ok(Json(
        json!({"name":name,"configured":s.mail.enabled(),"accepting":live && s.mail.enabled(),"canManage":actor.is_some_and(|a|a.role=="owner")}),
    ))
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Signup {
    email: String,
    consent: bool,
    #[serde(default)]
    company: String,
}
async fn subscribe(
    State(s): State<AppState>,
    h: HeaderMap,
    Path((site, id)): Path<(String, Uuid)>,
    ApiJson(i): ApiJson<Signup>,
) -> ApiResult<(StatusCode, Json<Value>)> {
    origin(&s, &h)?;
    let name = list(&s, &site, id).await?;
    if !published(&s, &site, id).await? {
        return Err(missing());
    }
    s.mail.require()?;
    require(i.consent, "Please agree to receive this mailing list")?;
    let address = email(&i.email)?;
    if !i.company.is_empty() {
        return Ok((StatusCode::ACCEPTED, Json(json!({"accepted":true}))));
    }
    let mut tx = s.pool.begin().await?;
    sqlx::query("SELECT pg_advisory_xact_lock(783141)")
        .execute(&mut *tx)
        .await?;
    // Serialize signup and campaign snapshots for one list, including duplicate requests.
    sqlx::query("SELECT id FROM mailing_lists WHERE id=$1 FOR UPDATE")
        .bind(id)
        .fetch_one(&mut *tx)
        .await?;
    let existing=sqlx::query("SELECT id,status,requested_at>now()-interval '10 minutes' AS recent,CASE WHEN request_day=CURRENT_DATE THEN requests ELSE 0 END AS requests FROM mailing_subscribers WHERE list_id=$1 AND email=$2 FOR UPDATE").bind(id).bind(&address).fetch_optional(&mut *tx).await?;
    if existing.as_ref().is_some_and(|r| {
        r.get::<String, _>("status") == "active"
            || (r.get::<String, _>("status") == "pending" && r.get::<bool, _>("recent"))
            || r.get::<i32, _>("requests") >= 3
    }) {
        return Ok((StatusCode::ACCEPTED, Json(json!({"accepted":true}))));
    }
    let pending: i64 = sqlx::query_scalar(
        "SELECT count(*) FROM mailing_outbox WHERE kind='confirm' AND created_at>now()-interval '1 hour'",
    )
    .fetch_one(&mut *tx)
    .await?;
    if pending >= 100 {
        return Ok((StatusCode::ACCEPTED, Json(json!({"accepted":true}))));
    }
    let total: i64 =
        sqlx::query_scalar("SELECT count(*) FROM mailing_subscribers WHERE list_id=$1")
            .bind(id)
            .fetch_one(&mut *tx)
            .await?;
    if existing.is_none() && total >= 2000 {
        return Ok((StatusCode::ACCEPTED, Json(json!({"accepted":true}))));
    }
    let sid = existing
        .as_ref()
        .map(|r| r.get("id"))
        .unwrap_or_else(Uuid::new_v4);
    let confirm = token();
    let unsub = token();
    sqlx::query("INSERT INTO mailing_subscribers(id,list_id,email,status,confirm_hash,confirm_until,unsubscribe_hash) VALUES($1,$2,$3,'pending',$4,now()+interval '48 hours',$5) ON CONFLICT(list_id,email) DO UPDATE SET status='pending',confirm_hash=$4,confirm_until=now()+interval '48 hours',unsubscribe_hash=$5,requested_at=now(),requests=CASE WHEN mailing_subscribers.request_day=CURRENT_DATE THEN mailing_subscribers.requests+1 ELSE 1 END,request_day=CURRENT_DATE,confirmed_at=NULL,unsubscribed_at=NULL").bind(sid).bind(id).bind(&address).bind(hash(&confirm)).bind(hash(&unsub)).execute(&mut *tx).await?;
    sqlx::query("DELETE FROM mailing_unsubscribe_tokens WHERE subscriber_id=$1")
        .bind(sid)
        .execute(&mut *tx)
        .await?;
    sqlx::query("UPDATE mailing_outbox SET status='cancelled',body='' WHERE subscriber_id=$1 AND status IN ('queued','sending')").bind(sid).execute(&mut *tx).await?;
    let body = format!(
        "Confirm your subscription to {name}:\n{}\n\nThis link expires in 48 hours. If you did not request this, ignore this email.\n\nUnsubscribe or cancel this request:\n{}",
        action_url(&s, "confirm", &confirm),
        action_url(&s, "unsubscribe", &unsub)
    );
    sqlx::query("INSERT INTO mailing_outbox(id,subscriber_id,kind,subject,body,expires_at) VALUES($1,$2,'confirm',$3,$4,now()+interval '12 hours')").bind(Uuid::new_v4()).bind(sid).bind(format!("Confirm your subscription: {name}")).bind(body).execute(&mut *tx).await?;
    tx.commit().await?;
    Ok((StatusCode::ACCEPTED, Json(json!({"accepted":true}))))
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Token {
    token: String,
}
async fn confirm(
    State(s): State<AppState>,
    h: HeaderMap,
    ApiJson(i): ApiJson<Token>,
) -> ApiResult<StatusCode> {
    origin(&s, &h)?;
    check_token(&i.token)?;
    let mut tx = s.pool.begin().await?;
    let list_id: Option<Uuid> =
        sqlx::query_scalar("SELECT list_id FROM mailing_subscribers WHERE confirm_hash=$1")
            .bind(hash(&i.token))
            .fetch_optional(&mut *tx)
            .await?;
    if let Some(list_id) = list_id {
        sqlx::query("SELECT id FROM mailing_lists WHERE id=$1 FOR UPDATE")
            .bind(list_id)
            .fetch_optional(&mut *tx)
            .await?;
    }
    let changed=sqlx::query("UPDATE mailing_subscribers SET status='active',confirmed_at=now(),confirm_hash=NULL,confirm_until=NULL WHERE confirm_hash=$1 AND status='pending' AND confirm_until>now()").bind(hash(&i.token)).execute(&mut *tx).await?;
    tx.commit().await?;
    require(
        changed.rows_affected() == 1,
        "This confirmation link is invalid or has expired",
    )?;
    Ok(StatusCode::NO_CONTENT)
}
async fn unsubscribe(
    State(s): State<AppState>,
    h: HeaderMap,
    ApiJson(i): ApiJson<Token>,
) -> ApiResult<StatusCode> {
    origin(&s, &h)?;
    check_token(&i.token)?;
    let mut tx = s.pool.begin().await?;
    let list_id:Option<Uuid>=sqlx::query_scalar("SELECT list_id FROM mailing_subscribers WHERE unsubscribe_hash=$1 OR id IN (SELECT subscriber_id FROM mailing_unsubscribe_tokens WHERE hash=$1)").bind(hash(&i.token)).fetch_optional(&mut *tx).await?;
    if let Some(list_id) = list_id {
        sqlx::query("SELECT id FROM mailing_lists WHERE id=$1 FOR UPDATE")
            .bind(list_id)
            .fetch_optional(&mut *tx)
            .await?;
    }
    let sid:Option<Uuid>=sqlx::query_scalar("UPDATE mailing_subscribers SET status='unsubscribed',unsubscribed_at=now(),confirm_hash=NULL,confirm_until=NULL WHERE unsubscribe_hash=$1 OR id IN (SELECT subscriber_id FROM mailing_unsubscribe_tokens WHERE hash=$1) RETURNING id").bind(hash(&i.token)).fetch_optional(&mut *tx).await?;
    if let Some(sid) = sid {
        sqlx::query("UPDATE mailing_outbox SET status='cancelled',body='' WHERE subscriber_id=$1 AND status IN ('queued','sending')").bind(sid).execute(&mut *tx).await?;
    }
    tx.commit().await?;
    Ok(StatusCode::NO_CONTENT)
}
#[derive(Deserialize, Default)]
struct Page {
    #[serde(default)]
    offset: i64,
}
async fn manage(
    State(s): State<AppState>,
    h: HeaderMap,
    Path((site, id)): Path<(String, Uuid)>,
    Query(q): Query<Page>,
) -> ApiResult<Json<Value>> {
    owner(&s, &h).await?;
    list(&s, &site, id).await?;
    require((0..=2000).contains(&q.offset), "Invalid subscriber page")?;
    let rows=sqlx::query("SELECT id,email,status,confirmed_at FROM mailing_subscribers WHERE list_id=$1 ORDER BY requested_at DESC,id LIMIT 100 OFFSET $2").bind(id).bind(q.offset).fetch_all(&s.pool).await?;
    let counts=sqlx::query("SELECT count(*) AS total,count(*) FILTER(WHERE status='active') AS active,count(*) FILTER(WHERE status='pending') AS pending FROM mailing_subscribers WHERE list_id=$1").bind(id).fetch_one(&s.pool).await?;
    let campaigns=sqlx::query("SELECT c.id,c.subject,c.recipients,c.created_at,count(*) FILTER(WHERE o.status='sent') AS sent,count(*) FILTER(WHERE o.status='failed') AS failed,count(*) FILTER(WHERE o.status='cancelled') AS cancelled,count(*) FILTER(WHERE o.status IN ('queued','sending')) AS queued FROM mailing_campaigns c LEFT JOIN mailing_outbox o ON o.campaign_id=c.id WHERE c.list_id=$1 GROUP BY c.id ORDER BY c.created_at DESC LIMIT 20").bind(id).fetch_all(&s.pool).await?;
    Ok(Json(
        json!({"configured":s.mail.enabled(),"deliveryEnabled":s.mail.deliver,"total":counts.get::<i64,_>("total"),"active":counts.get::<i64,_>("active"),"pending":counts.get::<i64,_>("pending"),"subscribers":rows.iter().map(|r|json!({"id":r.get::<Uuid,_>("id"),"email":r.get::<String,_>("email"),"status":r.get::<String,_>("status"),"confirmedAt":r.get::<Option<chrono::DateTime<chrono::Utc>>,_>("confirmed_at")})).collect::<Vec<_>>(),"campaigns":campaigns.iter().map(|r|json!({"id":r.get::<Uuid,_>("id"),"subject":r.get::<String,_>("subject"),"recipients":r.get::<i32,_>("recipients"),"sent":r.get::<i64,_>("sent"),"failed":r.get::<i64,_>("failed"),"cancelled":r.get::<i64,_>("cancelled"),"queued":r.get::<i64,_>("queued"),"createdAt":r.get::<chrono::DateTime<chrono::Utc>,_>("created_at")})).collect::<Vec<_>>()}),
    ))
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Campaign {
    id: Uuid,
    subject: String,
    body: String,
    recipients: i64,
}
async fn campaign(
    State(s): State<AppState>,
    h: HeaderMap,
    Path((site, id)): Path<(String, Uuid)>,
    ApiJson(i): ApiJson<Campaign>,
) -> ApiResult<Json<Value>> {
    origin(&s, &h)?;
    owner(&s, &h).await?;
    list(&s, &site, id).await?;
    s.mail.require()?;
    require(
        published(&s, &site, id).await?,
        "Publish a page containing this mailing list before sending",
    )?;
    text(&i.subject, 180)?;
    text(&i.body, 10000)?;
    require(
        !i.subject.chars().any(char::is_control),
        "Keep the email subject on one line",
    )?;
    let mut tx = s.pool.begin().await?;
    sqlx::query("SELECT pg_advisory_xact_lock(783141)")
        .execute(&mut *tx)
        .await?;
    sqlx::query("SELECT id FROM mailing_lists WHERE id=$1 FOR UPDATE")
        .bind(id)
        .fetch_one(&mut *tx)
        .await?;
    if let Some(old) = sqlx::query("SELECT list_id,subject,body FROM mailing_campaigns WHERE id=$1")
        .bind(i.id)
        .fetch_optional(&mut *tx)
        .await?
    {
        require(
            old.get::<Uuid, _>("list_id") == id
                && old.get::<String, _>("subject") == i.subject
                && old.get::<String, _>("body") == i.body,
            "This send identifier was already used for another email",
        )?;
        return Ok(Json(json!({"id":i.id,"duplicate":true})));
    }
    let recipients: i64 = sqlx::query_scalar(
        "SELECT count(*) FROM mailing_subscribers WHERE list_id=$1 AND status='active'",
    )
    .bind(id)
    .fetch_one(&mut *tx)
    .await?;
    require(
        recipients > 0 && recipients <= 2000,
        "There are no confirmed subscribers to send to",
    )?;
    if recipients != i.recipients {
        return Err(ApiError(
            StatusCode::CONFLICT,
            "Subscriber count changed. Review the email again".into(),
        ));
    }
    let queued: i64 = sqlx::query_scalar(
        "SELECT count(*) FROM mailing_outbox WHERE status IN ('queued','sending')",
    )
    .fetch_one(&mut *tx)
    .await?;
    require(
        queued + recipients <= 5000,
        "Email queue is full; try again after it drains",
    )?;
    sqlx::query(
        "INSERT INTO mailing_campaigns(id,list_id,subject,body,recipients) VALUES($1,$2,$3,$4,$5)",
    )
    .bind(i.id)
    .bind(id)
    .bind(&i.subject)
    .bind(&i.body)
    .bind(recipients as i32)
    .execute(&mut *tx)
    .await?;
    // Keep each campaign's unsubscribe link valid until a new consent cycle.
    let rows = sqlx::query(
        "SELECT id FROM mailing_subscribers WHERE list_id=$1 AND status='active' FOR UPDATE",
    )
    .bind(id)
    .fetch_all(&mut *tx)
    .await?;
    for row in rows {
        let sid: Uuid = row.get("id");
        let unsub = token();
        sqlx::query("INSERT INTO mailing_unsubscribe_tokens(subscriber_id,hash) VALUES($1,$2)")
            .bind(sid)
            .bind(hash(&unsub))
            .execute(&mut *tx)
            .await?;
        let body = format!(
            "{}\n\nUnsubscribe from this mailing list:\n{}",
            i.body,
            action_url(&s, "unsubscribe", &unsub)
        );
        sqlx::query("INSERT INTO mailing_outbox(id,subscriber_id,campaign_id,kind,subject,body) VALUES($1,$2,$3,'campaign',$4,$5)").bind(Uuid::new_v4()).bind(sid).bind(i.id).bind(&i.subject).bind(body).execute(&mut *tx).await?;
    }
    tx.commit().await?;
    Ok(Json(json!({"id":i.id,"duplicate":false})))
}

pub fn spawn_worker(s: AppState) -> tokio::task::JoinHandle<()> {
    tokio::spawn(async move {
        loop {
            if s.mail.deliver
                && let Err(e) = deliver_one(&s).await
            {
                tracing::warn!(error=%e,"Mailing worker retrying");
            }
            tokio::time::sleep(Duration::from_secs(2)).await;
        }
    })
}
async fn deliver_one(s: &AppState) -> ApiResult<()> {
    sqlx::query("UPDATE mailing_outbox SET status='failed',body='',error='Email expired before delivery' WHERE status IN ('queued','sending') AND (expires_at<=now() OR (attempts>=6 AND next_at<=now()))").execute(&s.pool).await?;
    let row=sqlx::query("UPDATE mailing_outbox SET status='sending',attempts=attempts+1,next_at=now()+interval '60 seconds' WHERE id=(SELECT id FROM mailing_outbox WHERE status IN ('queued','sending') AND next_at<=now() AND attempts<6 AND expires_at>now() ORDER BY next_at FOR UPDATE SKIP LOCKED LIMIT 1) RETURNING *").fetch_optional(&s.pool).await?;
    let Some(row) = row else {
        return Ok(());
    };
    let id: Uuid = row.get("id");
    let sid: Uuid = row.get("subscriber_id");
    let attempt: i32 = row.get("attempts");
    let sub=sqlx::query("SELECT s.email,s.status,l.site_id,l.id AS list_id FROM mailing_subscribers s JOIN mailing_lists l ON l.id=s.list_id WHERE s.id=$1").bind(sid).fetch_one(&s.pool).await?;
    let kind: String = row.get("kind");
    if !published(s, &sub.get::<String, _>("site_id"), sub.get("list_id")).await?
        || (kind == "campaign" && sub.get::<String, _>("status") != "active")
        || (kind == "confirm" && sub.get::<String, _>("status") != "pending")
    {
        sqlx::query("UPDATE mailing_outbox SET status='cancelled',body='' WHERE id=$1")
            .bind(id)
            .execute(&s.pool)
            .await?;
        return Ok(());
    }
    let payload = json!({"from":s.mail.from,"to":[sub.get::<String,_>("email")],"subject":row.get::<String,_>("subject"),"text":row.get::<String,_>("body")});
    let response = reqwest::Client::builder()
        .timeout(Duration::from_secs(15))
        .redirect(reqwest::redirect::Policy::none())
        .build()
        .map_err(|_| bad("Email client unavailable"))?
        .post(&s.mail.endpoint)
        .bearer_auth(
            s.mail
                .key
                .as_ref()
                .ok_or_else(|| bad("Email provider unavailable"))?,
        )
        .header("Idempotency-Key", id.to_string())
        .header("content-type", "application/json")
        .body(payload.to_string())
        .send()
        .await;
    let (sent, retry) = match response {
        Ok(r) => (
            r.status().is_success(),
            r.status().is_server_error() || r.status().as_u16() == 429,
        ),
        Err(_) => (false, true),
    };
    let status = if sent {
        "sent"
    } else if retry && attempt < 6 {
        "queued"
    } else {
        "failed"
    };
    sqlx::query("UPDATE mailing_outbox SET status=$2,next_at=now()+make_interval(secs => $3),body=CASE WHEN $2 IN ('sent','failed') THEN '' ELSE body END,error=CASE WHEN $2='sent' THEN NULL ELSE 'Delivery failed; check provider configuration and logs' END WHERE id=$1 AND status='sending'").bind(id).bind(status).bind((30*2_i32.pow(attempt as u32)) as f64).execute(&s.pool).await?;
    sqlx::query("UPDATE mailing_outbox SET status='failed',body='',error='Email expired before delivery' WHERE status IN ('queued','sending') AND (expires_at<=now() OR (attempts>=6 AND next_at<=now()))").execute(&s.pool).await?;
    Ok(())
}
async fn remove_subscriber(
    State(s): State<AppState>,
    h: HeaderMap,
    Path((site, id, subscriber)): Path<(String, Uuid, Uuid)>,
) -> ApiResult<StatusCode> {
    origin(&s, &h)?;
    owner(&s, &h).await?;
    list(&s, &site, id).await?;
    sqlx::query("DELETE FROM mailing_subscribers WHERE id=$1 AND list_id=$2")
        .bind(subscriber)
        .bind(id)
        .execute(&s.pool)
        .await?;
    Ok(StatusCode::NO_CONTENT)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn email_and_tokens_are_bounded() {
        for v in ["a+b@example.com", "Hello@Example.dev"] {
            assert!(email(v).is_ok());
        }
        for v in [
            "x\r\nb@example.com",
            "..a@example.com",
            "a@-host.com",
            "a@localhost",
            "a@@x.test",
        ] {
            assert!(email(v).is_err());
        }
        let t = token();
        assert!(check_token(&t).is_ok());
        assert_eq!(hash(&t).len(), 64);
        assert!(Mailer::new(None, None, true).unwrap().key.is_none());
    }
}

#[cfg(test)]
mod delivery_tests {
    use super::*;
    use tokio::io::{AsyncReadExt, AsyncWriteExt};
    #[tokio::test]
    async fn provider_retry_uses_the_same_idempotency_key_and_unsubscribed_jobs_are_cancelled() {
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let endpoint = format!("http://{}/emails", listener.local_addr().unwrap());
        let server = tokio::spawn(async move {
            let mut requests = Vec::new();
            for code in [429, 200] {
                let (mut stream, _) = listener.accept().await.unwrap();
                let mut bytes = Vec::new();
                loop {
                    let mut b = [0u8; 4096];
                    let n = stream.read(&mut b).await.unwrap();
                    if n == 0 {
                        break;
                    }
                    bytes.extend_from_slice(&b[..n]);
                    if let Some(end) = bytes.windows(4).position(|w| w == b"\r\n\r\n") {
                        let headers = String::from_utf8_lossy(&bytes[..end]);
                        let length = headers
                            .lines()
                            .find_map(|l| {
                                l.to_ascii_lowercase()
                                    .strip_prefix("content-length:")
                                    .and_then(|v| v.trim().parse::<usize>().ok())
                            })
                            .unwrap();
                        if bytes.len() >= end + 4 + length {
                            break;
                        }
                    }
                }
                requests.push(String::from_utf8(bytes).unwrap());
                let response = format!(
                    "HTTP/1.1 {code} Test\r\nContent-Length: 2\r\nConnection: close\r\n\r\n{{}}"
                );
                stream.write_all(response.as_bytes()).await.unwrap();
            }
            requests
        });
        let base_url = std::env::var("TEST_DATABASE_URL").expect("Use disposable PostgreSQL");
        let base = PgPool::connect(&base_url).await.unwrap();
        let name = format!("mail_test_{}", Uuid::new_v4().simple());
        sqlx::query(&format!("CREATE DATABASE {name}"))
            .execute(&base)
            .await
            .unwrap();
        let mut url = url::Url::parse(&base_url).unwrap();
        url.set_path(&name);
        let dir = std::env::temp_dir().join(&name);
        let config = Config {
            database_url: url.to_string(),
            admin_key: "test-only-mail-worker-owner-key-32-characters".into(),
            integration_key: None,
            origin: "http://localhost:3000".into(),
            upload_dir: dir.clone(),
            bind: "127.0.0.1:0".into(),
            seed: false,
        };
        let mut mail = Mailer::new(
            Some("test-key".into()),
            Some("hello@example.test".into()),
            true,
        )
        .unwrap();
        mail.endpoint = endpoint;
        let s = crate::connect_with_services(
            config,
            notifications::Push::new(None, None).unwrap(),
            mail,
        )
        .await
        .unwrap();
        let id = Uuid::new_v4();
        let sid = Uuid::new_v4();
        let job = Uuid::new_v4();
        sqlx::query("INSERT INTO mailing_lists(id,site_id,name) VALUES($1,'main','Updates')")
            .bind(id)
            .execute(&s.pool)
            .await
            .unwrap();
        let mut definition: Value =
            sqlx::query_scalar("SELECT draft FROM site_projects WHERE id='main'")
                .fetch_one(&s.pool)
                .await
                .unwrap();
        definition["pages"][0]["blocks"].as_array_mut().unwrap().push(json!({"id":"mail","kind":"mailing-list","title":"Updates","text":"","href":"","imageUrl":null,"collectionId":"","feature":"home","layout":"grid","settings":{"mailingListId":id},"children":[]}));
        sqlx::query("UPDATE site_projects SET published=$1 WHERE id='main'")
            .bind(definition)
            .execute(&s.pool)
            .await
            .unwrap();
        sqlx::query("INSERT INTO mailing_subscribers(id,list_id,email,status,unsubscribe_hash) VALUES($1,$2,'reader@example.test','active',$3)").bind(sid).bind(id).bind(hash(&token())).execute(&s.pool).await.unwrap();
        sqlx::query("INSERT INTO mailing_outbox(id,subscriber_id,kind,subject,body) VALUES($1,$2,'campaign','A note','Hello — a safe local fixture')").bind(job).bind(sid).execute(&s.pool).await.unwrap();
        deliver_one(&s).await.unwrap();
        let r = sqlx::query("SELECT status,attempts FROM mailing_outbox WHERE id=$1")
            .bind(job)
            .fetch_one(&s.pool)
            .await
            .unwrap();
        assert_eq!(r.get::<String, _>("status"), "queued");
        assert_eq!(r.get::<i32, _>("attempts"), 1);
        sqlx::query("UPDATE mailing_outbox SET next_at=now() WHERE id=$1")
            .bind(job)
            .execute(&s.pool)
            .await
            .unwrap();
        deliver_one(&s).await.unwrap();
        let r = sqlx::query("SELECT status,body,attempts FROM mailing_outbox WHERE id=$1")
            .bind(job)
            .fetch_one(&s.pool)
            .await
            .unwrap();
        assert_eq!(r.get::<String, _>("status"), "sent");
        assert_eq!(r.get::<String, _>("body"), "");
        assert_eq!(r.get::<i32, _>("attempts"), 2);
        let requests = server.await.unwrap();
        for r in requests {
            assert!(
                r.to_ascii_lowercase()
                    .contains(&format!("idempotency-key: {job}"))
            );
            assert!(r.contains("reader@example.test"));
            assert!(r.contains("Hello — a safe local fixture"));
        }
        sqlx::query("UPDATE mailing_subscribers SET status='unsubscribed' WHERE id=$1")
            .bind(sid)
            .execute(&s.pool)
            .await
            .unwrap();
        let cancelled = Uuid::new_v4();
        sqlx::query("INSERT INTO mailing_outbox(id,subscriber_id,kind,subject,body) VALUES($1,$2,'campaign','Skip','Never send')").bind(cancelled).bind(sid).execute(&s.pool).await.unwrap();
        deliver_one(&s).await.unwrap();
        assert_eq!(
            sqlx::query_scalar::<_, String>("SELECT status FROM mailing_outbox WHERE id=$1")
                .bind(cancelled)
                .fetch_one(&s.pool)
                .await
                .unwrap(),
            "cancelled"
        );
        s.pool.close().await;
        sqlx::query(&format!("DROP DATABASE {name} WITH (FORCE)"))
            .execute(&base)
            .await
            .unwrap();
        base.close().await;
        std::fs::remove_dir_all(dir).unwrap();
    }
}
