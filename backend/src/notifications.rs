use crate::network::public_ip;
use crate::*;
use axum::{extract::Path, routing::get};
use base64::{Engine, engine::general_purpose::URL_SAFE_NO_PAD as B64};
use sqlx::Row;
use web_push::{ContentEncoding, SubscriptionInfo, VapidSignatureBuilder, WebPushMessageBuilder};
pub struct Push {
    key: Option<String>,
    public: Option<String>,
    subject: String,
}
impl Push {
    pub fn from_env() -> Result<Self, Box<dyn std::error::Error>> {
        Self::new(
            std::env::var("VAPID_PRIVATE_KEY")
                .ok()
                .filter(|s| !s.is_empty()),
            std::env::var("VAPID_SUBJECT")
                .ok()
                .filter(|s| !s.is_empty()),
        )
    }
    pub fn new(
        key: Option<String>,
        subject: Option<String>,
    ) -> Result<Self, Box<dyn std::error::Error>> {
        match (key, subject) {
            (None, None) => Ok(Self {
                key: None,
                public: None,
                subject: String::new(),
            }),
            (Some(key), Some(subject)) => {
                let url = url::Url::parse(&subject)?;
                if !matches!(url.scheme(), "mailto" | "https")
                    || subject.chars().any(|c| c.is_control() || c == ' ')
                    || subject.len() > 300
                    || !url.username().is_empty()
                    || url.password().is_some()
                    || (url.scheme() == "mailto" && !url.path().contains('@'))
                {
                    return Err("Invalid VAPID contact".into());
                }
                let public =
                    B64.encode(VapidSignatureBuilder::from_base64_no_sub(&key)?.get_public_key());
                Ok(Self {
                    key: Some(key),
                    public: Some(public),
                    subject,
                })
            }
            _ => Err("Set both VAPID_PRIVATE_KEY and VAPID_SUBJECT, or neither".into()),
        }
    }
    pub fn enabled(&self) -> bool {
        self.key.is_some()
    }
    fn require(&self) -> ApiResult<()> {
        if self.enabled() {
            Ok(())
        } else {
            Err(ApiError(
                StatusCode::SERVICE_UNAVAILABLE,
                "Web Push is not configured".into(),
            ))
        }
    }
}
pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/api/notifications/config", get(config))
        .route("/api/notifications/subscriptions", post(subscribe))
        .route(
            "/api/notifications/subscriptions/{id}",
            axum::routing::delete(unsubscribe),
        )
        .route("/api/notifications/subscriptions/{id}/test", post(test))
        .route("/api/admin/notifications", post(broadcast))
        .route(
            "/api/notifications/devices/{id}/personal/status",
            post(personal_status),
        )
        .route(
            "/api/notifications/devices/{id}/personal",
            axum::routing::put(personal_set),
        )
        .route(
            "/api/admin/notifications/devices/{id}/status",
            post(owner_status),
        )
        .route(
            "/api/admin/notifications/devices/{id}",
            axum::routing::put(owner_set),
        )
}
async fn config(State(s): State<AppState>) -> Json<Value> {
    Json(json!({"enabled":s.push.enabled(),"publicKey":s.push.public}))
}
pub fn endpoint(raw: &str) -> ApiResult<url::Url> {
    let url = url::Url::parse(raw).map_err(|_| bad("Invalid push endpoint"))?;
    let host = url.host_str().unwrap_or("");
    let windows = host.ends_with(".notify.windows.com");
    if raw.len() > 2048
        || url.as_str().len() > 2048
        || url.scheme() != "https"
        || url.port_or_known_default() != Some(443)
        || !(matches!(
            host,
            "fcm.googleapis.com" | "updates.push.services.mozilla.com" | "web.push.apple.com"
        ) || windows)
        || !url.username().is_empty()
        || url.password().is_some()
        || url.fragment().is_some()
        || (!windows && url.query().is_some())
        || (url.path() == "/" && !(windows && url.query().is_some()))
    {
        return Err(bad("Unsupported push provider endpoint"));
    }
    Ok(url)
}
fn subscription(mut value: Value) -> ApiResult<SubscriptionInfo> {
    let url = endpoint(
        value["endpoint"]
            .as_str()
            .ok_or_else(|| bad("Missing push endpoint"))?,
    )?;
    value["endpoint"] = json!(url.as_str());
    for (key, length) in [("p256dh", 65), ("auth", 16)] {
        let bytes = B64
            .decode(value["keys"][key].as_str().unwrap_or(""))
            .map_err(|_| bad("Invalid browser key"))?;
        if bytes.len() != length || (key == "p256dh" && bytes[0] != 4) {
            return Err(bad("Invalid browser key"));
        }
    }
    let sub: SubscriptionInfo =
        serde_json::from_value(value).map_err(|_| bad("Invalid subscription"))?;
    let mut builder = WebPushMessageBuilder::new(&sub);
    builder.set_payload(ContentEncoding::Aes128Gcm, b"validation");
    builder
        .build()
        .map_err(|_| bad("Invalid encryption point"))?;
    Ok(sub)
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Registration {
    subscription: Value,
    token: Option<String>,
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Capability {
    token: String,
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Preference {
    token: String,
    enabled: bool,
}
fn capability(value: &str, digest: &str) -> ApiResult<()> {
    if value.len() != 64
        || !value.bytes().all(|b| b.is_ascii_hexdigit())
        || hash(value).as_bytes().ct_eq(digest.as_bytes()).unwrap_u8() != 1
    {
        Err(ApiError(
            StatusCode::FORBIDDEN,
            "This subscription belongs to another browser".into(),
        ))
    } else {
        Ok(())
    }
}
async fn subscribe(
    State(s): State<AppState>,
    h: HeaderMap,
    ApiJson(input): ApiJson<Registration>,
) -> ApiResult<Json<Value>> {
    origin(&s, &h)?;
    s.push.require()?;
    if input
        .subscription
        .get("expirationTime")
        .is_some_and(|v| !v.is_null() && !v.is_i64())
    {
        return Err(bad("expirationTime must be null or integer milliseconds"));
    }
    let expires = input.subscription["expirationTime"].as_i64();
    let sub = subscription(input.subscription)?;
    let now = chrono::Utc::now();
    let default = now + chrono::Duration::days(180);
    let expires = match expires {
        Some(v) => chrono::DateTime::from_timestamp_millis(v)
            .filter(|d| *d > now)
            .ok_or_else(|| bad("Subscription expired"))?
            .min(default),
        None => default,
    };
    let mut tx = s.pool.begin().await?;
    sqlx::query("SELECT pg_advisory_xact_lock(783130)")
        .execute(&mut *tx)
        .await?;
    sqlx::query("DELETE FROM push_subscriptions WHERE expires_at<=now()")
        .execute(&mut *tx)
        .await?;
    let row = sqlx::query("SELECT id,token_hash FROM push_subscriptions WHERE endpoint=$1")
        .bind(&sub.endpoint)
        .fetch_optional(&mut *tx)
        .await?;
    let (id, key) = if let Some(row) = row {
        let key = input.token.ok_or_else(|| {
            ApiError(
                StatusCode::CONFLICT,
                "Disable and re-enable the old browser subscription".into(),
            )
        })?;
        capability(&key, &row.get::<String, _>("token_hash"))?;
        (row.get::<Uuid, _>("id"), key)
    } else {
        let count: i64 = sqlx::query_scalar("SELECT count(*) FROM push_subscriptions")
            .fetch_one(&mut *tx)
            .await?;
        let recent: i64 = sqlx::query_scalar(
            "SELECT count(*) FROM push_subscriptions WHERE created_at>now()-interval '1 minute'",
        )
        .fetch_one(&mut *tx)
        .await?;
        if count >= 500 || recent >= 20 {
            return Err(ApiError(
                StatusCode::TOO_MANY_REQUESTS,
                "Subscription capacity reached; retry later".into(),
            ));
        }
        (Uuid::new_v4(), token())
    };
    sqlx::query("INSERT INTO push_subscriptions(id,endpoint,subscription,token_hash,expires_at) VALUES($1,$2,$3,$4,$5) ON CONFLICT(endpoint) DO UPDATE SET subscription=excluded.subscription,expires_at=excluded.expires_at").bind(id).bind(&sub.endpoint).bind(serde_json::to_value(&sub).unwrap()).bind(hash(&key)).bind(expires).execute(&mut *tx).await?;
    tx.commit().await?;
    Ok(Json(json!({"id":id,"token":key})))
}
async fn unsubscribe(
    State(s): State<AppState>,
    h: HeaderMap,
    Path(id): Path<Uuid>,
    ApiJson(c): ApiJson<Capability>,
) -> ApiResult<StatusCode> {
    origin(&s, &h)?;
    let digest: Option<String> =
        sqlx::query_scalar("SELECT token_hash FROM push_subscriptions WHERE id=$1")
            .bind(id)
            .fetch_optional(&s.pool)
            .await?;
    if let Some(d) = digest {
        capability(&c.token, &d)?;
        sqlx::query("DELETE FROM push_subscriptions WHERE id=$1")
            .bind(id)
            .execute(&s.pool)
            .await?;
    }
    Ok(StatusCode::NO_CONTENT)
}
pub async fn lock(c: &mut sqlx::PgConnection) -> ApiResult<()> {
    sqlx::query("SELECT pg_advisory_xact_lock(783131)")
        .execute(c)
        .await?;
    Ok(())
}
async fn capacity(c: &mut sqlx::PgConnection, additional: usize) -> ApiResult<()> {
    let n: i64 = sqlx::query_scalar("SELECT count(*) FROM push_outbox WHERE finished_at IS NULL")
        .fetch_one(c)
        .await?;
    if n + additional as i64 > 2000 {
        Err(ApiError(
            StatusCode::TOO_MANY_REQUESTS,
            "Notification queue is full; retry later".into(),
        ))
    } else {
        Ok(())
    }
}
async fn enqueue(
    c: &mut sqlx::PgConnection,
    ids: &[Uuid],
    payload: Value,
    audience: &str,
) -> ApiResult<usize> {
    capacity(c, ids.len()).await?;
    for id in ids {
        sqlx::query(
            "INSERT INTO push_outbox(id,subscription_id,payload,audience) VALUES($1,$2,$3,$4)",
        )
        .bind(Uuid::new_v4())
        .bind(id)
        .bind(&payload)
        .bind(audience)
        .execute(&mut *c)
        .await?;
    }
    Ok(ids.len())
}
async fn test(
    State(s): State<AppState>,
    h: HeaderMap,
    Path(id): Path<Uuid>,
    ApiJson(c): ApiJson<Capability>,
) -> ApiResult<Json<Value>> {
    origin(&s, &h)?;
    s.push.require()?;
    let mut tx = s.pool.begin().await?;
    lock(&mut tx).await?;
    let row=sqlx::query("SELECT token_hash,last_test_at FROM push_subscriptions WHERE id=$1 AND expires_at>now() FOR UPDATE").bind(id).fetch_optional(&mut *tx).await?.ok_or_else(missing)?;
    capability(&c.token, &row.get::<String, _>("token_hash"))?;
    if row
        .get::<Option<chrono::DateTime<chrono::Utc>>, _>("last_test_at")
        .is_some_and(|d| d > chrono::Utc::now() - chrono::Duration::minutes(1))
    {
        return Err(ApiError(
            StatusCode::TOO_MANY_REQUESTS,
            "Wait a minute before another test".into(),
        ));
    }
    enqueue(&mut tx,&[id],json!({"title":"The In-Between","body":"Your browser is ready to receive updates.","url":"/observatory"}),"public").await?;
    sqlx::query("UPDATE push_subscriptions SET last_test_at=now() WHERE id=$1")
        .bind(id)
        .execute(&mut *tx)
        .await?;
    tx.commit().await?;
    Ok(Json(json!({"queued":1})))
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Announcement {
    title: String,
    body: String,
    url: String,
}
pub fn local_path(path: &str) -> bool {
    path.starts_with('/')
        && !path.starts_with("//")
        && !path.contains('\\')
        && path.len() <= 500
        && !path.chars().any(|c| c <= ' ' || c == '\u{7f}')
}
async fn broadcast(
    State(s): State<AppState>,
    h: HeaderMap,
    ApiJson(input): ApiJson<Announcement>,
) -> ApiResult<Json<Value>> {
    origin(&s, &h)?;
    auth(&s, &h).await?;
    s.push.require()?;
    if input.title.trim().is_empty()
        || input.title.chars().count() > 100
        || input.body.chars().count() > 300
        || input.title.contains('\0')
        || input.body.contains('\0')
        || !local_path(&input.url)
    {
        return Err(bad(
            "Use a title up to 100 characters, body up to 300, and an internal path",
        ));
    }
    let mut tx = s.pool.begin().await?;
    lock(&mut tx).await?;
    let ids: Vec<Uuid> =
        sqlx::query_scalar("SELECT id FROM push_subscriptions WHERE expires_at>now()")
            .fetch_all(&mut *tx)
            .await?;
    let n = enqueue(
        &mut tx,
        &ids,
        json!({"title":input.title,"body":input.body,"url":input.url}),
        "public",
    )
    .await?;
    tx.commit().await?;
    Ok(Json(json!({"queued":n})))
}
async fn owner_status(
    State(s): State<AppState>,
    h: HeaderMap,
    Path(id): Path<Uuid>,
    ApiJson(c): ApiJson<Capability>,
) -> ApiResult<Json<Value>> {
    origin(&s, &h)?;
    let actor = accounts::owner(&s, &h).await?;
    let row = sqlx::query(
        "SELECT token_hash,owner_digest,owner_account_id FROM push_subscriptions WHERE id=$1 AND expires_at>now()",
    )
    .bind(id)
    .fetch_optional(&s.pool)
    .await?
    .ok_or_else(missing)?;
    capability(&c.token, &row.get::<String, _>("token_hash"))?;
    Ok(Json(
        json!({"ownerEnabled":row.get::<Option<String>,_>("owner_digest").as_deref()==Some(hash(&s.config.admin_key).as_str()) && row.get::<Option<Uuid>,_>("owner_account_id")==actor.account_id}),
    ))
}
async fn owner_set(
    State(s): State<AppState>,
    h: HeaderMap,
    Path(id): Path<Uuid>,
    ApiJson(input): ApiJson<Preference>,
) -> ApiResult<Json<Value>> {
    origin(&s, &h)?;
    let actor = accounts::owner(&s, &h).await?;
    if input.enabled {
        s.push.require()?;
    }
    let mut tx = s.pool.begin().await?;
    lock(&mut tx).await?;
    let row = sqlx::query(
        "SELECT token_hash FROM push_subscriptions WHERE id=$1 AND expires_at>now() FOR UPDATE",
    )
    .bind(id)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or_else(missing)?;
    capability(&input.token, &row.get::<String, _>("token_hash"))?;
    let digest = hash(&s.config.admin_key);
    if input.enabled {
        let n:i64=sqlx::query_scalar("SELECT count(*) FROM push_subscriptions WHERE owner_digest=$1 AND id<>$2 AND expires_at>now()").bind(&digest).bind(id).fetch_one(&mut *tx).await?;
        if n >= 10 {
            return Err(ApiError(
                StatusCode::TOO_MANY_REQUESTS,
                "At most ten owner browsers may opt in".into(),
            ));
        }
    }
    sqlx::query("UPDATE push_subscriptions SET owner_digest=$2,owner_account_id=$3 WHERE id=$1")
        .bind(id)
        .bind(input.enabled.then_some(digest))
        .bind(if input.enabled {
            actor.account_id
        } else {
            None
        })
        .execute(&mut *tx)
        .await?;
    if !input.enabled {
        sqlx::query("DELETE FROM push_outbox WHERE subscription_id=$1 AND audience='owner' AND finished_at IS NULL").bind(id).execute(&mut *tx).await?;
    }
    tx.commit().await?;
    Ok(Json(json!({"ownerEnabled":input.enabled})))
}
async fn personal_status(
    State(s): State<AppState>,
    h: HeaderMap,
    Path(id): Path<Uuid>,
    ApiJson(input): ApiJson<Capability>,
) -> ApiResult<Json<Value>> {
    origin(&s, &h)?;
    let actor = accounts::actor(&s, &h).await?;
    let row = sqlx::query("SELECT token_hash,personal_principal,personal_digest FROM push_subscriptions WHERE id=$1 AND expires_at>now()")
        .bind(id).fetch_optional(&s.pool).await?.ok_or_else(missing)?;
    capability(&input.token, &row.get::<String, _>("token_hash"))?;
    let enabled = row
        .get::<Option<String>, _>("personal_principal")
        .as_deref()
        == Some(records::principal(&actor).as_str())
        && (actor.account_id.is_some()
            || row.get::<Option<String>, _>("personal_digest").as_deref()
                == Some(hash(&s.config.admin_key).as_str()));
    Ok(Json(json!({"enabled":enabled})))
}
async fn personal_set(
    State(s): State<AppState>,
    h: HeaderMap,
    Path(id): Path<Uuid>,
    ApiJson(input): ApiJson<Preference>,
) -> ApiResult<Json<Value>> {
    origin(&s, &h)?;
    let actor = accounts::actor(&s, &h).await?;
    if input.enabled {
        s.push.require()?;
    }
    let who = records::principal(&actor);
    let mut tx = s.pool.begin().await?;
    lock(&mut tx).await?;
    let row = sqlx::query(
        "SELECT token_hash FROM push_subscriptions WHERE id=$1 AND expires_at>now() FOR UPDATE",
    )
    .bind(id)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or_else(missing)?;
    capability(&input.token, &row.get::<String, _>("token_hash"))?;
    if input.enabled {
        let count:i64=sqlx::query_scalar("SELECT count(*) FROM push_subscriptions WHERE personal_principal=$1 AND id<>$2 AND expires_at>now()")
            .bind(&who).bind(id).fetch_one(&mut *tx).await?;
        records::require(count < 10, "At most ten browsers per account")?;
    }
    // A shared browser can belong to only one personal inbox. Never deliver a previous account's queued alerts.
    sqlx::query("DELETE FROM push_outbox WHERE subscription_id=$1 AND audience='personal' AND finished_at IS NULL").bind(id).execute(&mut *tx).await?;
    sqlx::query(
        "UPDATE push_subscriptions SET personal_principal=$2,personal_digest=$3 WHERE id=$1",
    )
    .bind(id)
    .bind(input.enabled.then_some(who))
    .bind((input.enabled && actor.account_id.is_none()).then(|| hash(&s.config.admin_key)))
    .execute(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Json(json!({"enabled":input.enabled})))
}
pub async fn queue_personal(
    c: &mut sqlx::PgConnection,
    who: &str,
    digest: &str,
) -> ApiResult<usize> {
    lock(c).await?;
    let ids:Vec<Uuid>=sqlx::query_scalar("SELECT id FROM push_subscriptions WHERE personal_principal=$1 AND expires_at>now() AND (($1='legacy-owner' AND personal_digest=$2) OR EXISTS(SELECT 1 FROM accounts WHERE id::text=$1 AND active))")
        .bind(who).bind(digest).fetch_all(&mut *c).await?;
    // Personal alert delivery must not roll back an authored entry or a due reminder when the transport is busy.
    let remaining: i64 = sqlx::query_scalar(
        "SELECT GREATEST(0,2000-count(*)) FROM push_outbox WHERE finished_at IS NULL",
    )
    .fetch_one(&mut *c)
    .await?;
    let ids = &ids[..ids.len().min(remaining as usize)];
    enqueue(c,ids,json!({"title":"Your personal inbox","body":"An update is waiting in your website.","url":"/studio/write"}),"personal").await?;
    sqlx::query("UPDATE push_outbox SET recipient=$2 WHERE subscription_id=ANY($1) AND audience='personal' AND recipient IS NULL")
        .bind(ids).bind(who).execute(&mut *c).await?;
    Ok(ids.len())
}
pub async fn queue_owner(c: &mut sqlx::PgConnection, digest: &str) -> ApiResult<usize> {
    lock(c).await?;
    let ids: Vec<Uuid> = sqlx::query_scalar(
        "SELECT id FROM push_subscriptions WHERE owner_digest=$1 AND expires_at>now() AND (owner_account_id IS NULL OR EXISTS(SELECT 1 FROM accounts WHERE id=owner_account_id AND active AND role='owner'))",
    )
    .bind(digest)
    .fetch_all(&mut *c)
    .await?;
    enqueue(c,&ids,json!({"title":"Your private inbox","body":"An update is waiting in your Studio.","url":"/studio"}),"owner").await
}
async fn deliver(push: &Push, sub: SubscriptionInfo, payload: &Value) -> u16 {
    let Ok(url) = endpoint(&sub.endpoint) else {
        return 400;
    };
    let host = url.host_str().unwrap();
    let Ok(Ok(addresses)) =
        tokio::time::timeout(Duration::from_secs(3), tokio::net::lookup_host((host, 443))).await
    else {
        return 503;
    };
    let Some(address) = addresses.into_iter().find(|a| public_ip(a.ip())) else {
        return 503;
    };
    let Ok(client) = reqwest::Client::builder()
        .no_proxy()
        .https_only(true)
        .redirect(reqwest::redirect::Policy::none())
        .resolve(host, address)
        .timeout(Duration::from_secs(8))
        .build()
    else {
        return 503;
    };
    let Ok(message) = encrypted(push, &sub, payload) else {
        return 400;
    };
    let request = web_push::request_builder::build_request::<Vec<u8>>(message);
    let mut out = client.post(request.uri().to_string());
    for (k, v) in request.headers() {
        out = out.header(k.as_str(), v.as_bytes());
    }
    match out.body(request.into_body()).send().await {
        Ok(r) => r.status().as_u16(),
        Err(_) => 503,
    }
}
fn encrypted(
    push: &Push,
    sub: &SubscriptionInfo,
    payload: &Value,
) -> Result<web_push::WebPushMessage, web_push::WebPushError> {
    let key = push
        .key
        .as_deref()
        .ok_or(web_push::WebPushError::InvalidCryptoKeys)?;
    let mut sig = VapidSignatureBuilder::from_base64(key, sub)?;
    sig.add_claim("sub", push.subject.as_str());
    let bytes = serde_json::to_vec(payload).expect("JSON payload");
    let mut builder = WebPushMessageBuilder::new(sub);
    builder.set_payload(ContentEncoding::Aes128Gcm, &bytes);
    builder.set_ttl(3600);
    builder.set_vapid_signature(sig.build()?);
    builder.build()
}
pub fn spawn_worker(s: AppState) -> tokio::task::JoinHandle<()> {
    tokio::spawn(async move {
        let mut tick = tokio::time::interval(Duration::from_secs(5));
        loop {
            tick.tick().await;
            if run_batch(&s).await.is_err() {
                tracing::warn!("notification maintenance or delivery failed");
            }
        }
    })
}
async fn claim(pool: &PgPool) -> Result<Vec<sqlx::postgres::PgRow>, sqlx::Error> {
    sqlx::query("UPDATE push_outbox SET attempts=attempts+1,available_at=now()+interval '60 seconds' WHERE id IN(SELECT id FROM push_outbox WHERE finished_at IS NULL AND attempts<5 AND available_at<=now() ORDER BY available_at LIMIT 8 FOR UPDATE SKIP LOCKED) RETURNING *").fetch_all(pool).await
}
async fn run_batch(s: &AppState) -> ApiResult<()> {
    sqlx::query("DELETE FROM sessions WHERE expires_at<now()")
        .execute(&s.pool)
        .await?;
    sqlx::query("DELETE FROM push_subscriptions WHERE expires_at<=now()")
        .execute(&s.pool)
        .await?;
    sqlx::query("DELETE FROM push_outbox WHERE created_at<now()-interval '7 days'")
        .execute(&s.pool)
        .await?;
    sqlx::query("UPDATE push_outbox SET finished_at=now(),outcome='failed' WHERE finished_at IS NULL AND (attempts>=5 OR created_at<now()-interval '1 day') AND available_at<=now()").execute(&s.pool).await?;
    if !s.push.enabled() {
        return Ok(());
    }
    let jobs = claim(&s.pool).await?;
    let mut tasks = tokio::task::JoinSet::new();
    for row in jobs {
        let s = s.clone();
        tasks.spawn(async move {
            let id:Uuid=row.get("id");
            let sid:Uuid=row.get("subscription_id");
            let audience:String=row.get("audience");
            let attempt:i32=row.get("attempts");
            let recipient:Option<String>=row.get("recipient");
            let sub=sqlx::query("SELECT subscription,owner_digest,personal_principal,personal_digest,EXISTS(SELECT 1 FROM accounts WHERE id::text=personal_principal AND active) AS personal_active,(owner_account_id IS NULL OR EXISTS(SELECT 1 FROM accounts WHERE id=owner_account_id AND active AND role='owner')) AS owner_allowed FROM push_subscriptions WHERE id=$1 AND expires_at>now()")
                .bind(sid).fetch_optional(&s.pool).await?;
            let status=match sub {
                None=>410,
                Some(sub)=> {
                    let revoked_owner=audience=="owner"&&(!sub.get::<bool,_>("owner_allowed")||sub.get::<Option<String>,_>("owner_digest").as_deref()!=Some(hash(&s.config.admin_key).as_str()));
                    let revoked_personal=audience=="personal" && (recipient.is_none() || sub.get::<Option<String>,_>("personal_principal")!=recipient || !(sub.get::<bool,_>("personal_active") || (recipient.as_deref()==Some("legacy-owner") && sub.get::<Option<String>,_>("personal_digest").as_deref()==Some(hash(&s.config.admin_key).as_str()))));
                    if revoked_owner||revoked_personal {400} else {
                        match serde_json::from_value::<SubscriptionInfo>(sub.get("subscription")) {
                            Ok(sub)=>deliver(&s.push,sub,&row.get("payload")).await,
                            Err(_)=>400,
                        }
                    }
                }
            };
            if matches!(status,404|410) {
                sqlx::query("DELETE FROM push_subscriptions WHERE id=$1").bind(sid).execute(&s.pool).await?;
            } else if (status==408||status==429||status>=500)&&attempt<5 {
                sqlx::query("UPDATE push_outbox SET available_at=now()+make_interval(secs=>$2) WHERE id=$1").bind(id).bind(30.0*2_f64.powi(attempt)).execute(&s.pool).await?;
            } else {
                sqlx::query("UPDATE push_outbox SET finished_at=now(),outcome=$2 WHERE id=$1").bind(id).bind(if (200..300).contains(&status){"delivered"}else{"failed"}).execute(&s.pool).await?;
            }
            Ok::<(),sqlx::Error>(())
        });
    }
    while let Some(result) = tasks.join_next().await {
        if !matches!(result, Ok(Ok(()))) {
            tracing::warn!("push bookkeeping failed; lease permits retry");
        }
    }
    Ok(())
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn rejects_ssrf_and_unsafe_navigation() {
        for url in [
            "http://fcm.googleapis.com/a",
            "https://127.0.0.1/a",
            "https://fcm.googleapis.com.evil/a",
            "https://user@fcm.googleapis.com/a",
        ] {
            assert!(endpoint(url).is_err());
        }
        assert!(endpoint("https://example.notify.windows.com/w/?token=a").is_ok());
        for ip in [
            "127.0.0.1",
            "10.0.0.1",
            "169.254.169.254",
            "::1",
            "fc00::1",
            "2001:db8::1",
        ] {
            assert!(!public_ip(ip.parse().unwrap()));
        }
        assert!(!local_path("//evil.test"));
        assert!(local_path("/studio"));
    }
    #[test]
    fn vapid_and_payload_round_trip_and_tamper_detection() {
        let push = Push::new(
            Some("IQ9Ur0ykXoHS9gzfYX0aBjy9lvdrjx_PFUXmie9YRcY".into()),
            Some("mailto:test@example.com".into()),
        )
        .unwrap();
        let (key, auth) = ece::generate_keypair_and_auth_secret().unwrap();
        let sub = SubscriptionInfo::new(
            "https://fcm.googleapis.com/test".to_string(),
            B64.encode(key.pub_as_raw().unwrap()),
            B64.encode(auth),
        );
        let payload = json!({"title":"A rose 🌹", "body":"Private body", "url":"/studio"});
        let message = encrypted(&push, &sub, &payload).unwrap();
        let request = web_push::request_builder::build_request::<Vec<u8>>(message);
        assert_eq!(request.headers()["content-encoding"], "aes128gcm");
        assert!(
            request.headers()["authorization"]
                .to_str()
                .unwrap()
                .starts_with("vapid t=")
        );
        let components = key.raw_components().unwrap();
        let bytes = request.into_body();
        let decoded = ece::decrypt(&components, &auth, &bytes).unwrap();
        assert_eq!(serde_json::from_slice::<Value>(&decoded).unwrap(), payload);
        let mut corrupt = bytes;
        let n = corrupt.len();
        corrupt[n - 1] ^= 1;
        assert!(ece::decrypt(&components, &auth, &corrupt).is_err());
        assert!(Push::new(Some("bad".into()), Some("mailto:test@example.com".into())).is_err());
        assert!(Push::new(None, Some("mailto:test@example.com".into())).is_err());
    }
    #[sqlx::test(migrations = "./migrations")]
    async fn claims_are_bounded_exclusive_and_recover_after_a_lease(pool: PgPool) {
        let sid = Uuid::new_v4();
        sqlx::query("INSERT INTO push_subscriptions(id,endpoint,subscription,token_hash,expires_at) VALUES($1,'https://fcm.googleapis.com/test','{}','test',now()+interval '1 day')").bind(sid).execute(&pool).await.unwrap();
        sqlx::query("INSERT INTO push_outbox(id,subscription_id,payload) SELECT gen_random_uuid(),$1,'{}'::jsonb FROM generate_series(1,10)").bind(sid).execute(&pool).await.unwrap();
        let (a, b) = tokio::join!(claim(&pool), claim(&pool));
        let a = a.unwrap();
        let b = b.unwrap();
        assert!(a.len() <= 8 && b.len() <= 8);
        assert_eq!(a.len() + b.len(), 10);
        let ids: std::collections::HashSet<Uuid> =
            a.iter().chain(b.iter()).map(|r| r.get("id")).collect();
        assert_eq!(ids.len(), 10);
        assert!(claim(&pool).await.unwrap().is_empty());
        let attempts: i32 = sqlx::query_scalar("SELECT max(attempts) FROM push_outbox")
            .fetch_one(&pool)
            .await
            .unwrap();
        assert_eq!(attempts, 1);
        sqlx::query("UPDATE push_outbox SET available_at=now()-interval '1 second'")
            .execute(&pool)
            .await
            .unwrap();
        let again = claim(&pool).await.unwrap();
        assert_eq!(again.len(), 8);
        assert!(again.iter().all(|r| r.get::<i32, _>("attempts") == 2));
    }
    #[sqlx::test(migrations = "./migrations")]
    async fn disabled_push_still_expires_subscriptions_sessions_and_abandoned_jobs(pool: PgPool) {
        let sid = Uuid::new_v4();
        let expired = Uuid::new_v4();
        for (id, days) in [(sid, 1), (expired, -1)] {
            sqlx::query("INSERT INTO push_subscriptions(id,endpoint,subscription,token_hash,expires_at) VALUES($1,$2,'{}','test',now()+make_interval(days=>$3))").bind(id).bind(format!("https://fcm.googleapis.com/{id}")).bind(days).execute(&pool).await.unwrap();
        }
        sqlx::query("INSERT INTO sessions VALUES('expired',now()-interval '1 day')")
            .execute(&pool)
            .await
            .unwrap();
        sqlx::query("INSERT INTO push_outbox(id,subscription_id,payload,created_at,available_at) VALUES(gen_random_uuid(),$1,'{}',now()-interval '2 days',now()-interval '1 day')").bind(sid).execute(&pool).await.unwrap();
        let dir = std::env::temp_dir().join(format!("push-test-{}", Uuid::new_v4()));
        let state = AppState {
            mail: Arc::new(crate::mailing::Mailer::new(None, None, false).unwrap()),
            pool: pool.clone(),
            config: Arc::new(Config {
                database_url: String::new(),
                admin_key: "test".into(),
                integration_key: None,
                origin: "http://localhost:3000".into(),
                upload_dir: dir,
                bind: String::new(),
                seed: false,
            }),
            push: Arc::new(Push::new(None, None).unwrap()),
            image_slots: Arc::new(tokio::sync::Semaphore::new(1)),
            attempts: Arc::new(Mutex::new((Instant::now(), 0))),
            member_attempts: Arc::new(Mutex::new((Instant::now(), 0))),
            auth_slots: Arc::new(tokio::sync::Semaphore::new(2)),
        };
        run_batch(&state).await.unwrap();
        assert_eq!(
            sqlx::query_scalar::<_, i64>("SELECT count(*) FROM sessions")
                .fetch_one(&pool)
                .await
                .unwrap(),
            0
        );
        assert_eq!(
            sqlx::query_scalar::<_, i64>("SELECT count(*) FROM push_subscriptions")
                .fetch_one(&pool)
                .await
                .unwrap(),
            1
        );
        assert_eq!(
            sqlx::query_scalar::<_, String>("SELECT outcome FROM push_outbox")
                .fetch_one(&pool)
                .await
                .unwrap(),
            "failed"
        );
        assert_eq!(
            sqlx::query_scalar::<_, i32>("SELECT attempts FROM push_outbox")
                .fetch_one(&pool)
                .await
                .unwrap(),
            0
        );
    }
}
