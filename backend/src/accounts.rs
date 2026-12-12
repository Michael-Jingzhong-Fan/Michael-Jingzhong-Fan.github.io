//! Owner-controlled invitations and named collaborators. Legacy ADMIN_KEY remains owner recovery.
use crate::*;
use argon2::{Argon2, PasswordHash, PasswordHasher, PasswordVerifier, password_hash::SaltString};
use axum::extract::Path;
use sqlx::Row;
#[derive(Clone)]
pub struct Actor {
    pub digest: String,
    pub account_id: Option<Uuid>,
    pub name: String,
    pub role: String,
}
pub async fn actor(s: &AppState, h: &HeaderMap) -> ApiResult<Actor> {
    let prefix = format!("{}=", cookie_name(s));
    let key = h
        .get(header::COOKIE)
        .and_then(|v| v.to_str().ok())
        .and_then(|v| v.split(';').find_map(|p| p.trim().strip_prefix(&prefix)))
        .filter(|s| s.len() == 64)
        .ok_or_else(|| ApiError(StatusCode::UNAUTHORIZED, "Sign in to continue".into()))?;
    let digest = hash(key);
    let row=sqlx::query("SELECT sessions.account_id,accounts.role,accounts.display_name FROM sessions LEFT JOIN accounts ON accounts.id=sessions.account_id WHERE sessions.token_hash=$1 AND sessions.expires_at>now() AND (sessions.account_id IS NULL OR accounts.active)").bind(&digest).fetch_optional(&s.pool).await?.ok_or_else(||ApiError(StatusCode::UNAUTHORIZED,"Session expired; sign in again".into()))?;
    Ok(Actor {
        digest,
        account_id: row.get("account_id"),
        name: row
            .get::<Option<String>, _>("display_name")
            .unwrap_or_else(|| "Owner".into()),
        role: row
            .get::<Option<String>, _>("role")
            .unwrap_or_else(|| "owner".into()),
    })
}
pub async fn owner(s: &AppState, h: &HeaderMap) -> ApiResult<Actor> {
    let a = actor(s, h).await?;
    if a.role != "owner" {
        return Err(ApiError(
            StatusCode::FORBIDDEN,
            "Only an owner can perform this action".into(),
        ));
    }
    Ok(a)
}
pub async fn editor(s: &AppState, h: &HeaderMap) -> ApiResult<Actor> {
    let a = actor(s, h).await?;
    if !["owner", "editor"].contains(&a.role.as_str()) {
        return Err(ApiError(
            StatusCode::FORBIDDEN,
            "This account can preview but cannot edit".into(),
        ));
    }
    Ok(a)
}
pub async fn upload_scope(
    s: &AppState,
    h: &HeaderMap,
    site: Option<String>,
) -> ApiResult<Option<String>> {
    let a = if let Some(id) = &site {
        crate::document_access::editor(s, h, id).await?
    } else {
        editor(s, h).await?
    };
    if site.is_none() && a.role != "owner" {
        return Err(bad("Select a website for collaborator uploads"));
    }
    if let Some(id) = &site {
        if !content::address(id) {
            return Err(bad("Invalid website"));
        }
        let exists: bool =
            sqlx::query_scalar("SELECT EXISTS(SELECT 1 FROM site_projects WHERE id=$1)")
                .bind(id)
                .fetch_one(&s.pool)
                .await?;
        if !exists {
            return Err(missing());
        }
    }
    Ok(site)
}
pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/api/accounts/me", get(me))
        .route("/api/accounts/login", post(login))
        .route("/api/accounts/join", post(join))
        .route("/api/accounts/owner", post(create_owner))
        .route("/api/accounts/logout", post(logout))
        .route("/api/accounts/password", post(change_password))
        .route("/api/admin/team", get(team))
        .route("/api/admin/team/{id}", post(update_account))
        .route("/api/admin/team/invites", post(invite))
}
fn profile(a: &Actor) -> Value {
    json!({"id":a.account_id,"name":a.name,"role":a.role})
}
async fn me(State(s): State<AppState>, h: HeaderMap) -> ApiResult<Json<Value>> {
    Ok(Json(profile(&actor(&s, &h).await?)))
}
fn username(s: &str) -> bool {
    s.len() >= 3 && s.len() <= 40 && content::address(s)
}
fn password(s: &str) -> bool {
    (8..=512).contains(&s.chars().count())
}
async fn hash_password(s: &AppState, value: String) -> ApiResult<String> {
    if !password(&value) {
        return Err(bad("Passwords must contain 8–512 characters"));
    }
    let _slot = s
        .auth_slots
        .acquire()
        .await
        .map_err(|_| bad("Sign-in unavailable"))?;
    tokio::task::spawn_blocking(move || {
        let salt = SaltString::encode_b64(Uuid::new_v4().as_bytes())
            .map_err(|_| bad("Password unavailable"))?;
        Argon2::default()
            .hash_password(value.as_bytes(), &salt)
            .map(|v| v.to_string())
            .map_err(|_| bad("Password unavailable"))
    })
    .await
    .map_err(|_| bad("Password unavailable"))?
}
async fn verify(s: &AppState, password: String, encoded: String) -> ApiResult<bool> {
    let _slot = s
        .auth_slots
        .acquire()
        .await
        .map_err(|_| bad("Sign-in unavailable"))?;
    tokio::task::spawn_blocking(move || {
        PasswordHash::new(&encoded).is_ok_and(|h| {
            Argon2::default()
                .verify_password(password.as_bytes(), &h)
                .is_ok()
        })
    })
    .await
    .map_err(|_| bad("Sign-in unavailable"))
}
fn rate(s: &AppState) -> ApiResult<()> {
    let mut attempts = s
        .member_attempts
        .lock()
        .map_err(|_| bad("Sign-in unavailable"))?;
    if attempts.0.elapsed() > Duration::from_secs(60) {
        *attempts = (Instant::now(), 0);
    }
    if attempts.1 >= 20 {
        return Err(ApiError(
            StatusCode::TOO_MANY_REQUESTS,
            "Too many attempts; wait one minute".into(),
        ));
    }
    attempts.1 += 1;
    Ok(())
}
async fn session(
    s: &AppState,
    id: Uuid,
    remember: bool,
    expected_hash: Option<&str>,
) -> ApiResult<Response> {
    let key = token();
    let digest = hash(&key);
    let seconds = if remember { 30 * 86400 } else { 12 * 3600 };
    let mut tx = s.pool.begin().await?;
    // Serialize session issuance with password/role changes. An old verified hash must
    // not create a new session after the owner revokes it while Argon2 is running.
    let current: Option<String> =
        sqlx::query_scalar("SELECT password_hash FROM accounts WHERE id=$1 AND active FOR UPDATE")
            .bind(id)
            .fetch_optional(&mut *tx)
            .await?;
    if current.is_none()
        || expected_hash.is_some_and(|expected| current.as_deref() != Some(expected))
    {
        return Err(ApiError(
            StatusCode::UNAUTHORIZED,
            "Account changed; sign in again".into(),
        ));
    }
    sqlx::query("INSERT INTO sessions(token_hash,expires_at,account_id) VALUES($1,now()+make_interval(secs=>$2),$3)").bind(&digest).bind(seconds as f64).bind(id).execute(&mut *tx).await?;
    sqlx::query("DELETE FROM sessions WHERE account_id=$1 AND token_hash NOT IN (SELECT token_hash FROM sessions WHERE account_id=$1 ORDER BY created_at DESC,token_hash DESC LIMIT 8)").bind(id).execute(&mut *tx).await?;
    tx.commit().await?;
    let mut response = Json(json!({"authenticated":true})).into_response();
    let secure = if s.config.origin.starts_with("https://") {
        "; Secure"
    } else {
        ""
    };
    let persistent = if remember {
        format!("; Max-Age={seconds}")
    } else {
        String::new()
    };
    response.headers_mut().insert(
        header::SET_COOKIE,
        format!(
            "{}={key}; HttpOnly; SameSite=Strict; Path=/{secure}{persistent}",
            cookie_name(s)
        )
        .parse()
        .map_err(|_| bad("Session unavailable"))?,
    );
    Ok(response)
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct SignIn {
    username: String,
    password: String,
    #[serde(default)]
    remember: bool,
}
async fn login(
    State(s): State<AppState>,
    h: HeaderMap,
    ApiJson(input): ApiJson<SignIn>,
) -> ApiResult<Response> {
    origin(&s, &h)?;
    rate(&s)?;
    if !username(&input.username) || !password(&input.password) {
        return Err(ApiError(
            StatusCode::UNAUTHORIZED,
            "Sign-in was not recognised".into(),
        ));
    }
    let row = sqlx::query("SELECT id,password_hash FROM accounts WHERE username=$1 AND active")
        .bind(input.username)
        .fetch_optional(&s.pool)
        .await?;
    let Some(row) = row else {
        let _ = hash_password(&s, input.password).await?;
        return Err(ApiError(
            StatusCode::UNAUTHORIZED,
            "Sign-in was not recognised".into(),
        ));
    };
    let encoded: String = row.get("password_hash");
    if !verify(&s, input.password, encoded.clone()).await? {
        return Err(ApiError(
            StatusCode::UNAUTHORIZED,
            "Sign-in was not recognised".into(),
        ));
    }
    session(&s, row.get("id"), input.remember, Some(&encoded)).await
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
struct Register {
    username: String,
    display_name: String,
    password: String,
    #[serde(default)]
    invite: String,
}
async fn register(s: &AppState, input: Register, owner: bool) -> ApiResult<Uuid> {
    if !username(&input.username)
        || input.display_name.trim().is_empty()
        || input.display_name.chars().count() > 80
        || input.display_name.contains('\0')
    {
        return Err(bad(
            "Use a 3–40 character lowercase username and a display name up to 80 characters",
        ));
    }
    let encoded = hash_password(s, input.password).await?;
    let id = Uuid::new_v4();
    let mut tx = s.pool.begin().await?;
    sqlx::query("SELECT pg_advisory_xact_lock(783128)")
        .execute(&mut *tx)
        .await?;
    let count: i64 = sqlx::query_scalar("SELECT count(*) FROM accounts")
        .fetch_one(&mut *tx)
        .await?;
    if count >= 100 {
        return Err(bad("Workspace account limit reached"));
    }
    let role = if owner {
        "owner".to_string()
    } else {
        sqlx::query_scalar::<_, String>(
            "DELETE FROM account_invites WHERE token_hash=$1 AND expires_at>now() RETURNING role",
        )
        .bind(hash(&input.invite))
        .fetch_optional(&mut *tx)
        .await?
        .ok_or_else(|| bad("This invitation is expired or has already been used"))?
    };
    sqlx::query(
        "INSERT INTO accounts(id,username,display_name,password_hash,role) VALUES($1,$2,$3,$4,$5)",
    )
    .bind(id)
    .bind(input.username)
    .bind(input.display_name.trim())
    .bind(encoded)
    .bind(role)
    .execute(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(id)
}
async fn join(
    State(s): State<AppState>,
    h: HeaderMap,
    ApiJson(input): ApiJson<Register>,
) -> ApiResult<Response> {
    origin(&s, &h)?;
    rate(&s)?;
    if input.invite.len() != 64 {
        return Err(bad("Use a valid invitation link"));
    }
    let id = register(&s, input, false).await?;
    session(&s, id, true, None).await
}
async fn create_owner(
    State(s): State<AppState>,
    h: HeaderMap,
    ApiJson(input): ApiJson<Register>,
) -> ApiResult<Json<Value>> {
    origin(&s, &h)?;
    self::owner(&s, &h).await?;
    rate(&s)?;
    let id = register(&s, input, true).await?;
    Ok(Json(json!({"id":id})))
}
async fn logout(State(s): State<AppState>, h: HeaderMap) -> ApiResult<Response> {
    origin(&s, &h)?;
    let a = actor(&s, &h).await?;
    sqlx::query("DELETE FROM sessions WHERE token_hash=$1")
        .bind(a.digest)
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
        .map_err(|_| bad("Session unavailable"))?,
    );
    Ok(r)
}
async fn team(State(s): State<AppState>, h: HeaderMap) -> ApiResult<Json<Value>> {
    owner(&s, &h).await?;
    let rows = sqlx::query(
        "SELECT id,username,display_name,role,active FROM accounts ORDER BY created_at",
    )
    .fetch_all(&s.pool)
    .await?;
    Ok(Json(
        json!({"accounts":rows.iter().map(|r|json!({"id":r.get::<Uuid,_>("id"),"username":r.get::<String,_>("username"),"name":r.get::<String,_>("display_name"),"role":r.get::<String,_>("role"),"active":r.get::<bool,_>("active")})).collect::<Vec<_>>()}),
    ))
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Invite {
    role: String,
}
async fn invite(
    State(s): State<AppState>,
    h: HeaderMap,
    ApiJson(input): ApiJson<Invite>,
) -> ApiResult<Json<Value>> {
    origin(&s, &h)?;
    owner(&s, &h).await?;
    if !["editor", "viewer"].contains(&input.role.as_str()) {
        return Err(bad("Invitations are for editors or viewers"));
    }
    sqlx::query("DELETE FROM account_invites WHERE expires_at<now()")
        .execute(&s.pool)
        .await?;
    let count: i64 = sqlx::query_scalar("SELECT count(*) FROM account_invites")
        .fetch_one(&s.pool)
        .await?;
    if count >= 100 {
        return Err(bad("Too many active invitations"));
    }
    let value = token();
    sqlx::query("INSERT INTO account_invites(token_hash,role,expires_at) VALUES($1,$2,now()+interval '7 days')").bind(hash(&value)).bind(input.role).execute(&s.pool).await?;
    Ok(Json(
        json!({"invite":value,"url":format!("{}/studio/account?invite={value}",s.config.origin),"expiresInDays":7}),
    ))
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Update {
    role: String,
    active: bool,
}
async fn update_account(
    State(s): State<AppState>,
    h: HeaderMap,
    Path(id): Path<Uuid>,
    ApiJson(input): ApiJson<Update>,
) -> ApiResult<StatusCode> {
    origin(&s, &h)?;
    let a = owner(&s, &h).await?;
    if a.account_id == Some(id) {
        return Err(bad(
            "Use another owner account to change your own role/access",
        ));
    }
    if !["owner", "editor", "viewer"].contains(&input.role.as_str()) {
        return Err(bad("Invalid role"));
    }
    let mut tx = s.pool.begin().await?;
    sqlx::query("SELECT pg_advisory_xact_lock(783128)")
        .execute(&mut *tx)
        .await?;
    let result = sqlx::query("UPDATE accounts SET role=$2,active=$3 WHERE id=$1")
        .bind(id)
        .bind(input.role)
        .bind(input.active)
        .execute(&mut *tx)
        .await?;
    if result.rows_affected() == 0 {
        return Err(missing());
    }
    revoke(&mut tx, id, None).await?;
    tx.commit().await?;
    Ok(StatusCode::NO_CONTENT)
}

#[derive(Deserialize, Default)]
#[serde(deny_unknown_fields)]
pub struct UploadScope {
    pub site: Option<String>,
    pub resource: Option<Uuid>,
}
pub async fn private_media(
    s: &AppState,
    h: &HeaderMap,
    scope: Option<&str>,
    application: bool,
) -> ApiResult<()> {
    let a = match actor(s, h).await {
        Ok(a) => a,
        Err(e) if e.0 == StatusCode::UNAUTHORIZED => return Err(missing()),
        Err(e) => return Err(e),
    };
    if a.role == "owner"
        || if let Some(id) = scope {
            crate::document_access::level(s, &a, id)
                .await?
                .is_some_and(|role| application || role != "viewer")
        } else {
            false
        }
    {
        Ok(())
    } else {
        Err(missing())
    }
}

async fn revoke(tx: &mut sqlx::PgConnection, id: Uuid, keep: Option<&str>) -> ApiResult<()> {
    sqlx::query("DELETE FROM push_outbox WHERE audience='personal' AND finished_at IS NULL AND recipient=$1").bind(id.to_string()).execute(&mut *tx).await?;
    sqlx::query("UPDATE push_subscriptions SET personal_principal=NULL,personal_digest=NULL WHERE personal_principal=$1").bind(id.to_string()).execute(&mut *tx).await?;
    sqlx::query("DELETE FROM push_outbox WHERE audience='owner' AND finished_at IS NULL AND subscription_id IN (SELECT id FROM push_subscriptions WHERE owner_account_id=$1)").bind(id).execute(&mut *tx).await?;
    sqlx::query("UPDATE push_subscriptions SET owner_digest=NULL,owner_account_id=NULL WHERE owner_account_id=$1").bind(id).execute(&mut *tx).await?;
    sqlx::query(
        "DELETE FROM sessions WHERE account_id=$1 AND ($2::text IS NULL OR token_hash<>$2)",
    )
    .bind(id)
    .bind(keep)
    .execute(&mut *tx)
    .await?;
    Ok(())
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
struct ChangePassword {
    old_password: String,
    new_password: String,
}
async fn change_password(
    State(s): State<AppState>,
    h: HeaderMap,
    ApiJson(input): ApiJson<ChangePassword>,
) -> ApiResult<StatusCode> {
    origin(&s, &h)?;
    let a = actor(&s, &h).await?;
    rate(&s)?;
    let id=a.account_id.ok_or_else(||bad("Create a named account to use account passwords; the deployment key remains in private server settings"))?;
    if !password(&input.old_password) {
        return Err(bad("Current password was not recognised"));
    }
    let old: String =
        sqlx::query_scalar("SELECT password_hash FROM accounts WHERE id=$1 AND active")
            .bind(id)
            .fetch_one(&s.pool)
            .await?;
    if !verify(&s, input.old_password, old.clone()).await? {
        return Err(bad("Current password was not recognised"));
    }
    let encoded = hash_password(&s, input.new_password).await?;
    let mut tx = s.pool.begin().await?;
    let result = sqlx::query(
        "UPDATE accounts SET password_hash=$2 WHERE id=$1 AND password_hash=$3 AND active",
    )
    .bind(id)
    .bind(encoded)
    .bind(old)
    .execute(&mut *tx)
    .await?;
    if result.rows_affected() == 0 {
        return Err(ApiError(
            StatusCode::CONFLICT,
            "The account changed; sign in again".into(),
        ));
    }
    revoke(&mut tx, id, Some(&a.digest)).await?;
    tx.commit().await?;
    Ok(StatusCode::NO_CONTENT)
}
