use axum::{
    Json, Router,
    extract::{DefaultBodyLimit, FromRequest, FromRequestParts, Request, State},
    http::{HeaderMap, StatusCode, header, request::Parts},
    middleware::{self, Next},
    response::{IntoResponse, Response},
    routing::{get, post},
};
use serde::{Deserialize, Serialize, de::DeserializeOwned};
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use sqlx::{PgPool, postgres::PgPoolOptions};
use std::{
    path::PathBuf,
    sync::{Arc, Mutex},
    time::{Duration, Instant},
};
use subtle::ConstantTimeEq;
use uuid::Uuid;
pub mod accounts;
pub mod assets;
pub mod catalogue;
pub mod content;
pub mod content_packages;
pub mod conversations;
pub mod document_access;
pub mod document_history;
pub mod drafts;
pub mod games;
pub mod integrations;
pub mod mailing;
pub mod media;
pub(crate) mod network;
pub mod notifications;
pub mod palaces;
pub mod people;
pub mod personal_events;
pub mod projects;
pub mod ranking;
pub mod record_activity;
pub mod records;
pub mod site_builder;
pub mod sources;
pub mod structured;
pub mod telemetry;
pub mod themes;
pub mod transcription;
pub mod workbench;
pub mod workspace_interface;
pub mod workspace_library;

#[derive(Clone)]
pub struct Config {
    pub database_url: String,
    pub admin_key: String,
    pub integration_key: Option<String>,
    pub origin: String,
    pub upload_dir: PathBuf,
    pub bind: String,
    pub seed: bool,
}
impl Config {
    pub fn from_env() -> Result<Self, Box<dyn std::error::Error>> {
        let origin = std::env::var("SITE_URL")
            .unwrap_or_else(|_| "http://localhost:3000".into())
            .trim_end_matches('/')
            .to_owned();
        let url = url::Url::parse(&origin)?;
        if url.origin().ascii_serialization() != origin
            || !matches!(url.scheme(), "http" | "https")
            || (url.scheme() == "http"
                && !matches!(url.host_str(), Some("localhost" | "127.0.0.1" | "[::1]")))
        {
            return Err("SITE_URL must be an HTTPS origin (HTTP localhost is allowed)".into());
        }
        let admin_key = std::env::var("ADMIN_KEY").map_err(|_| "ADMIN_KEY is required")?;
        let integration_key = std::env::var("INTEGRATION_KEY")
            .ok()
            .filter(|s| !s.is_empty());
        validate_keys(&admin_key, integration_key.as_deref())?;
        Ok(Self {
            database_url: std::env::var("DATABASE_URL")?,
            admin_key,
            integration_key,
            origin,
            upload_dir: std::env::var_os("UPLOAD_DIR")
                .map(PathBuf::from)
                .unwrap_or_else(|| "data/uploads".into()),
            bind: std::env::var("BIND_ADDRESS").unwrap_or_else(|_| "127.0.0.1:8090".into()),
            seed: std::env::var("SEED_CONTENT").as_deref() != Ok("false"),
        })
    }
}
#[derive(Clone)]
pub struct AppState {
    pub pool: PgPool,
    pub(crate) config: Arc<Config>,
    pub(crate) push: Arc<notifications::Push>,
    pub(crate) mail: Arc<mailing::Mailer>,
    pub(crate) image_slots: Arc<tokio::sync::Semaphore>,
    attempts: Arc<Mutex<(Instant, u32)>>,
    pub(crate) member_attempts: Arc<Mutex<(Instant, u32)>>,
    pub(crate) auth_slots: Arc<tokio::sync::Semaphore>,
}
pub async fn connect(config: Config) -> Result<AppState, Box<dyn std::error::Error>> {
    connect_with_push(config, notifications::Push::from_env()?).await
}
pub async fn connect_with_push(
    config: Config,
    push: notifications::Push,
) -> Result<AppState, Box<dyn std::error::Error>> {
    connect_with_services(config, push, mailing::Mailer::from_env()?).await
}
pub async fn connect_with_services(
    config: Config,
    push: notifications::Push,
    mail: mailing::Mailer,
) -> Result<AppState, Box<dyn std::error::Error>> {
    let push = Arc::new(push);

    let pool = PgPoolOptions::new()
        .max_connections(10)
        .acquire_timeout(Duration::from_secs(5))
        .after_connect(|c, _| {
            Box::pin(async move {
                sqlx::query("SET statement_timeout='10s'")
                    .execute(c)
                    .await?;
                Ok(())
            })
        })
        .connect(&config.database_url)
        .await?;
    sqlx::migrate!("./migrations").run(&pool).await?;
    tokio::fs::create_dir_all(&config.upload_dir).await?;
    let state = AppState {
        pool,
        config: Arc::new(config),
        push,
        mail: Arc::new(mail),
        image_slots: Arc::new(tokio::sync::Semaphore::new(2)),
        attempts: Arc::new(Mutex::new((Instant::now(), 0))),
        member_attempts: Arc::new(Mutex::new((Instant::now(), 0))),
        auth_slots: Arc::new(tokio::sync::Semaphore::new(2)),
    };
    let mut tx = state.pool.begin().await?;
    sqlx::query("SELECT pg_advisory_xact_lock(783126)")
        .execute(&mut *tx)
        .await?;
    sqlx::query("SELECT pg_advisory_xact_lock(783131)")
        .execute(&mut *tx)
        .await?;
    let old: Option<String> =
        sqlx::query_scalar("SELECT value FROM settings WHERE key='admin-key'")
            .fetch_optional(&mut *tx)
            .await?;
    let digest = hash(&state.config.admin_key);
    if old.as_deref() != Some(&digest) {
        sqlx::query("DELETE FROM sessions")
            .execute(&mut *tx)
            .await?;
        sqlx::query("UPDATE push_subscriptions SET owner_digest=NULL,owner_account_id=NULL")
            .execute(&mut *tx)
            .await?;
        sqlx::query("DELETE FROM push_outbox WHERE audience='owner' AND finished_at IS NULL")
            .execute(&mut *tx)
            .await?;
        sqlx::query("INSERT INTO settings(key,value) VALUES('admin-key',$1) ON CONFLICT(key) DO UPDATE SET value=excluded.value").bind(&digest).execute(&mut *tx).await?;
    }
    tx.commit().await?;
    site_builder::seed(&state).await?;
    workspace_interface::seed(&state).await?;
    if state.config.seed {
        content::seed(&state).await?;
    }
    Ok(state)
}
#[derive(Debug)]
pub struct ApiError(pub StatusCode, pub String);
impl std::fmt::Display for ApiError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "{}", self.1)
    }
}
impl std::error::Error for ApiError {}
pub type ApiResult<T> = Result<T, ApiError>;
impl IntoResponse for ApiError {
    fn into_response(self) -> Response {
        (self.0, Json(json!({"error":self.1}))).into_response()
    }
}
impl From<sqlx::Error> for ApiError {
    fn from(error: sqlx::Error) -> Self {
        if error
            .as_database_error()
            .is_some_and(|e| e.is_unique_violation())
        {
            Self(StatusCode::CONFLICT, "This item already exists".into())
        } else {
            tracing::warn!("database operation failed");
            Self(
                StatusCode::SERVICE_UNAVAILABLE,
                "Storage is temporarily unavailable".into(),
            )
        }
    }
}
pub fn bad(s: &str) -> ApiError {
    ApiError(StatusCode::BAD_REQUEST, s.into())
}
pub fn missing() -> ApiError {
    ApiError(StatusCode::NOT_FOUND, "Not found".into())
}
pub fn hash(s: &str) -> String {
    format!("{:x}", Sha256::digest(s.as_bytes()))
}
pub fn token() -> String {
    format!("{}{}", Uuid::new_v4().simple(), Uuid::new_v4().simple())
}
pub fn origin(s: &AppState, h: &HeaderMap) -> ApiResult<()> {
    if h.get(header::ORIGIN).and_then(|v| v.to_str().ok()) != Some(s.config.origin.as_str()) {
        Err(ApiError(
            StatusCode::FORBIDDEN,
            "Request origin is not allowed".into(),
        ))
    } else {
        Ok(())
    }
}
pub fn cookie_name(s: &AppState) -> &'static str {
    if s.config.origin.starts_with("https://") {
        "__Host-in-between"
    } else {
        "in-between"
    }
}
pub async fn auth(s: &AppState, h: &HeaderMap) -> ApiResult<String> {
    Ok(accounts::owner(s, h).await?.digest)
}
pub struct ApiJson<T>(pub T);
impl<S, T> FromRequest<S> for ApiJson<T>
where
    S: Send + Sync,
    T: DeserializeOwned,
{
    type Rejection = ApiError;
    async fn from_request(r: Request, s: &S) -> Result<Self, Self::Rejection> {
        let Json(value) = Json::<T>::from_request(r, s)
            .await
            .map_err(|e| ApiError(e.status(), e.body_text()))?;
        Ok(Self(value))
    }
}
pub struct ApiQuery<T>(pub T);
impl<S, T> FromRequestParts<S> for ApiQuery<T>
where
    S: Send + Sync,
    T: DeserializeOwned,
{
    type Rejection = ApiError;
    async fn from_request_parts(p: &mut Parts, s: &S) -> Result<Self, Self::Rejection> {
        let axum::extract::Query(value) = axum::extract::Query::<T>::from_request_parts(p, s)
            .await
            .map_err(|_| bad("Invalid query parameters"))?;
        Ok(Self(value))
    }
}
async fn headers(request: Request, next: Next) -> Response {
    let mut response = next.run(request).await;
    if (response.status().is_client_error() || response.status().is_server_error())
        && response
            .headers()
            .get(header::CONTENT_TYPE)
            .is_none_or(|v| !v.as_bytes().starts_with(b"application/json"))
    {
        response = ApiError(
            response.status(),
            response
                .status()
                .canonical_reason()
                .unwrap_or("Request failed")
                .into(),
        )
        .into_response();
    }
    for (k, v) in [
        ("cache-control", "no-store"),
        ("x-content-type-options", "nosniff"),
    ] {
        response.headers_mut().insert(k, v.parse().unwrap());
    }
    response
        .headers_mut()
        .insert("x-request-id", Uuid::new_v4().to_string().parse().unwrap());
    response
}
pub fn router(state: AppState) -> Router {
    Router::new()
        .route(
            "/health/live",
            get(|| async { Json(json!({"status":"alive"})) }),
        )
        .route("/health/ready", get(ready))
        .route("/api/auth/login", post(login))
        .route("/api/auth/logout", post(logout))
        .route("/api/auth/session", get(session))
        .merge(content::routes())
        .merge(drafts::routes())
        .merge(content_packages::routes())
        .merge(workbench::routes())
        .merge(workspace_library::routes())
        .merge(workspace_interface::routes())
        .merge(palaces::routes())
        .merge(people::routes())
        .merge(personal_events::routes())
        .merge(catalogue::routes())
        .merge(conversations::routes())
        .merge(transcription::routes())
        .merge(site_builder::routes())
        .merge(document_access::routes())
        .merge(themes::routes())
        .merge(records::routes())
        .merge(projects::routes())
        .merge(ranking::routes())
        .merge(games::routes())
        .merge(record_activity::routes())
        .merge(sources::routes())
        .merge(media::routes())
        .merge(assets::routes())
        .merge(accounts::routes())
        .merge(mailing::routes())
        .merge(notifications::routes())
        .merge(integrations::routes())
        .merge(telemetry::routes())
        .fallback(|| async { missing() })
        .layer(middleware::from_fn_with_state(
            state.clone(),
            document_access::guard,
        ))
        .layer(DefaultBodyLimit::max(1024 * 1024))
        .layer(tower_http::timeout::TimeoutLayer::with_status_code(
            StatusCode::REQUEST_TIMEOUT,
            Duration::from_secs(25),
        ))
        .layer(tower_http::catch_panic::CatchPanicLayer::new())
        .layer(middleware::from_fn(headers))
        .with_state(state)
}
async fn ready(State(s): State<AppState>) -> ApiResult<Json<Value>> {
    sqlx::query("SELECT 1").execute(&s.pool).await?;
    let path = s
        .config
        .upload_dir
        .join(format!(".ready-{}", Uuid::new_v4()));
    tokio::fs::write(&path, []).await.map_err(|_| {
        ApiError(
            StatusCode::SERVICE_UNAVAILABLE,
            "Image storage unavailable".into(),
        )
    })?;
    let _ = tokio::fs::remove_file(path).await;
    Ok(Json(json!({"status":"ready"})))
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Login {
    key: String,
}
async fn login(
    State(s): State<AppState>,
    h: HeaderMap,
    ApiJson(input): ApiJson<Login>,
) -> ApiResult<Response> {
    origin(&s, &h)?;
    {
        let mut rate = s.attempts.lock().map_err(|_| {
            ApiError(
                StatusCode::SERVICE_UNAVAILABLE,
                "Sign-in unavailable".into(),
            )
        })?;
        if rate.0.elapsed() > Duration::from_secs(60) {
            *rate = (Instant::now(), 0);
        }
        // Check the budget before verifying a key: once exhausted, every guess is blocked.
        // Successful sign-ins do not consume the failed-guess budget.
        if rate.1 >= 10 {
            return Err(ApiError(
                StatusCode::TOO_MANY_REQUESTS,
                "Try signing in again in a minute".into(),
            ));
        }
        let valid = input.key.len() <= 512
            && hash(&input.key)
                .as_bytes()
                .ct_eq(hash(&s.config.admin_key).as_bytes())
                .unwrap_u8()
                == 1;
        if !valid {
            rate.1 += 1;
            return Err(ApiError(
                StatusCode::UNAUTHORIZED,
                "Invalid publishing key".into(),
            ));
        }
    }
    let value = token();
    sqlx::query("DELETE FROM sessions WHERE expires_at<now()")
        .execute(&s.pool)
        .await?;
    sqlx::query("INSERT INTO sessions(token_hash,expires_at) VALUES($1,now()+interval '12 hours')")
        .bind(hash(&value))
        .execute(&s.pool)
        .await?;
    let mut response = Json(json!({"authenticated":true})).into_response();
    response.headers_mut().insert(
        header::SET_COOKIE,
        format!(
            "{}={}; HttpOnly; SameSite=Strict; Path=/; Max-Age=43200{}",
            cookie_name(&s),
            value,
            if s.config.origin.starts_with("https://") {
                "; Secure"
            } else {
                ""
            }
        )
        .parse()
        .unwrap(),
    );
    Ok(response)
}
async fn session(State(s): State<AppState>, h: HeaderMap) -> ApiResult<Json<Value>> {
    auth(&s, &h).await?;
    Ok(Json(json!({"authenticated":true})))
}
async fn logout(State(s): State<AppState>, h: HeaderMap) -> ApiResult<Response> {
    origin(&s, &h)?;
    let digest = auth(&s, &h).await?;
    sqlx::query("DELETE FROM sessions WHERE token_hash=$1")
        .bind(digest)
        .execute(&s.pool)
        .await?;
    let mut r = StatusCode::NO_CONTENT.into_response();
    r.headers_mut().insert(
        header::SET_COOKIE,
        format!(
            "{}=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0{}",
            cookie_name(&s),
            if s.config.origin.starts_with("https://") {
                "; Secure"
            } else {
                ""
            }
        )
        .parse()
        .unwrap(),
    );
    Ok(r)
}

fn validate_keys(admin: &str, integration: Option<&str>) -> Result<(), &'static str> {
    if !(8..=512).contains(&admin.chars().count()) {
        return Err("ADMIN_KEY must contain 8–512 characters");
    }
    if integration.is_some_and(|key| !(32..=512).contains(&key.len())) {
        return Err("INTEGRATION_KEY must contain 32–512 bytes");
    }
    Ok(())
}

#[cfg(test)]
mod config_tests {
    use super::validate_keys;
    #[test]
    fn admin_password_limits_are_independent_of_integration_secrets() {
        assert!(validate_keys("eight123", None).is_ok());
        assert!(validate_keys("short", None).is_err());
        assert!(validate_keys(&"a".repeat(512), Some(&"i".repeat(32))).is_ok());
        assert!(validate_keys(&"a".repeat(513), None).is_err());
        assert!(validate_keys("eight123", Some("short")).is_err());
        assert!(validate_keys("éééééééé", None).is_ok());
        assert!(validate_keys("éééé", None).is_err());
    }
}
