use axum::{
    Router,
    body::{Body, to_bytes},
    http::{Request, StatusCode},
};
use in_between_api::{AppState, Config, connect_with_push, notifications::Push, router};
use serde_json::{Value, json};
use sqlx::{PgPool, Row};
use tower::ServiceExt;
use uuid::Uuid;
const ORIGIN: &str = "http://127.0.0.1:3000";
const KEY: &str = "test-only-publishing-key-at-least-32-characters";
const INTEGRATION: &str = "test-only-integration-key-at-least-32-characters";
struct Fixture {
    state: AppState,
    app: Router,
    config: Config,
    base: PgPool,
    name: String,
}
impl Fixture {
    async fn new(push: bool) -> Self {
        let base_url=std::env::var("TEST_DATABASE_URL").expect("TEST_DATABASE_URL must point to a disposable PostgreSQL server; tests create isolated databases");
        let base = PgPool::connect(&base_url).await.unwrap();
        let name = format!("recovery_test_{}", Uuid::new_v4().simple());
        sqlx::query(&format!("CREATE DATABASE {name}"))
            .execute(&base)
            .await
            .unwrap();
        let mut url = url::Url::parse(&base_url).unwrap();
        url.set_path(&name);
        let config = Config {
            database_url: url.to_string(),
            admin_key: KEY.into(),
            integration_key: Some(INTEGRATION.into()),
            origin: ORIGIN.into(),
            upload_dir: std::env::temp_dir().join(&name),
            bind: "127.0.0.1:0".into(),
            seed: true,
        };
        let p = if push {
            Push::new(
                Some("IQ9Ur0ykXoHS9gzfYX0aBjy9lvdrjx_PFUXmie9YRcY".into()),
                Some("mailto:test@example.com".into()),
            )
            .unwrap()
        } else {
            Push::new(None, None).unwrap()
        };
        let state = connect_with_push(config.clone(), p).await.unwrap();
        let app = router(state.clone());
        Self {
            state,
            app,
            config,
            base,
            name,
        }
    }
    async fn close(self) {
        drop(self.app);
        self.state.pool.close().await;
        sqlx::query(&format!("DROP DATABASE {} WITH (FORCE)", self.name))
            .execute(&self.base)
            .await
            .unwrap();
        self.base.close().await;
        std::fs::remove_dir_all(self.config.upload_dir).unwrap();
    }
    async fn login(&self) -> String {
        let (status, headers, _) = raw(
            &self.app,
            "POST",
            "/api/auth/login",
            None,
            Some(ORIGIN),
            Some(json!({"key":KEY})),
            None,
        )
        .await;
        assert_eq!(status, StatusCode::OK);
        headers
            .get("set-cookie")
            .unwrap()
            .to_str()
            .unwrap()
            .split(';')
            .next()
            .unwrap()
            .into()
    }
}
async fn raw(
    app: &Router,
    method: &str,
    path: &str,
    cookie: Option<&str>,
    origin: Option<&str>,
    data: Option<Value>,
    bearer: Option<&str>,
) -> (StatusCode, axum::http::HeaderMap, Vec<u8>) {
    let mut r = Request::builder().method(method).uri(path);
    if let Some(c) = cookie {
        r = r.header("cookie", c);
    }
    if let Some(o) = origin {
        r = r.header("origin", o);
    }
    if let Some(b) = bearer {
        r = r.header("authorization", format!("Bearer {b}"));
    }
    let body = if let Some(v) = data {
        r = r.header("content-type", "application/json");
        Body::from(serde_json::to_vec(&v).unwrap())
    } else {
        Body::empty()
    };
    let response = app.clone().oneshot(r.body(body).unwrap()).await.unwrap();
    let (parts, body) = response.into_parts();
    (
        parts.status,
        parts.headers,
        to_bytes(body, 20 * 1024 * 1024).await.unwrap().to_vec(),
    )
}
async fn api(
    f: &Fixture,
    method: &str,
    path: &str,
    cookie: Option<&str>,
    data: Option<Value>,
    expected: u16,
) -> Value {
    let (s, h, b) = raw(&f.app, method, path, cookie, Some(ORIGIN), data, None).await;
    assert_eq!(
        s.as_u16(),
        expected,
        "{method} {path}: {}",
        String::from_utf8_lossy(&b)
    );
    assert_eq!(h["cache-control"], "no-store");
    assert!(h.contains_key("x-request-id"));
    if b.is_empty() {
        Value::Null
    } else {
        serde_json::from_slice(&b).unwrap()
    }
}
fn entry(id: &str) -> Value {
    json!({"slug":id,"title":"A recovery 🌹 test","excerpt":"Remembering clearly","body":"# Safe Markdown\n\nAn ordinary test entry.","date":"2026-11-29","category":"Thoughts","tags":["test"],"art":"orbit","featured":false,"sample":false,"imageUrl":null,"status":"draft"})
}
fn memory(id: &str, image: Value) -> Value {
    json!({"id":id,"title":"Photograph","subtitle":"Kept with care","note":"Private memory 🌹","mark":"01","room":1,"category":"Places","art":"window","sample":false,"imageUrl":image,"status":"draft"})
}
fn sub(endpoint: &str) -> Value {
    json!({"subscription":{"endpoint":endpoint,"expirationTime":null,"keys":{"p256dh":"BGa4N1PI79lboMR_YrwCiCsgp35DRvedt7opHcf0yM3iOBTSoQYqQLwWxAfRKE6tsDnReWmhsImkhDF_DBdkNSU","auth":"EvcWjEgzr4rbvhfi3yds0A"}}})
}
#[tokio::test]
async fn self_hosted_interface_is_private_revisioned_recoverable_and_keeps_active_history() {
    let f = Fixture::new(false).await;
    let cookie = f.login().await;
    let path = "/api/admin/sites/studio-interface";
    let admin = "/api/admin/workspace/interface";
    api(&f, "GET", "/api/workspace/interface", None, None, 401).await;
    let status = api(&f, "GET", admin, Some(&cookie), None, 200).await;
    assert_eq!(status["activeRevision"], 1);
    assert_eq!(status["record"]["publishedRevision"], Value::Null);
    let (viewer, _) = collaborator(&f, &cookie, "interface-viewer", "viewer").await;
    api(
        &f,
        "GET",
        "/api/workspace/interface",
        Some(&viewer),
        None,
        200,
    )
    .await;
    api(
        &f,
        "GET",
        "/api/workspace/interface?revision=1",
        Some(&viewer),
        None,
        403,
    )
    .await;
    for route in [
        admin,
        path,
        "/api/admin/sites/studio-interface/preview",
        "/api/admin/sites/studio-interface/versions",
        "/api/admin/sites/studio-interface/collaboration",
    ] {
        api(&f, "GET", route, Some(&viewer), None, 403).await;
    }
    let (csrf, _, _) = raw(
        &f.app,
        "POST",
        "/api/admin/workspace/interface/activate",
        Some(&cookie),
        Some("https://evil.invalid"),
        Some(json!({"revision":1,"activeRevision":1})),
        None,
    )
    .await;
    assert_eq!(csrf, StatusCode::FORBIDDEN);
    assert!(
        api(&f, "GET", "/api/admin/sites", Some(&cookie), None, 200).await["sites"]
            .as_array()
            .unwrap()
            .iter()
            .all(|s| s["id"] != "studio-interface")
    );
    assert!(
        api(
            &f,
            "GET",
            "/api/workspace/library",
            Some(&cookie),
            None,
            200
        )
        .await["documents"]
            .as_array()
            .unwrap()
            .iter()
            .all(|s| s["id"] != "studio-interface")
    );
    api(&f, "GET", "/api/sites/studio-interface", None, None, 404).await;
    let original = status["record"]["draft"].clone();
    let mut draft = original.clone();
    draft["pages"][0]["blocks"][0]["children"][0]["title"] = json!("My documents");
    api(
        &f,
        "PUT",
        path,
        Some(&cookie),
        Some(json!({"revision":1,"definition":draft})),
        200,
    )
    .await;
    let active = api(
        &f,
        "GET",
        "/api/workspace/interface",
        Some(&cookie),
        None,
        200,
    )
    .await;
    assert_eq!(active["definition"], original);
    let trial = api(
        &f,
        "GET",
        "/api/workspace/interface?revision=2",
        Some(&cookie),
        None,
        200,
    )
    .await;
    assert_eq!(trial["definition"], draft);
    assert_eq!(trial["preview"], true);
    api(
        &f,
        "POST",
        "/api/admin/sites/studio-interface/publish",
        Some(&cookie),
        Some(json!({"revision":2})),
        400,
    )
    .await;
    api(
        &f,
        "POST",
        "/api/admin/workspace/interface/activate",
        Some(&cookie),
        Some(json!({"revision":2,"activeRevision":1})),
        200,
    )
    .await;
    api(
        &f,
        "POST",
        "/api/admin/workspace/interface/activate",
        Some(&cookie),
        Some(json!({"revision":1,"activeRevision":1})),
        409,
    )
    .await;
    // A saved incomplete design is safe: it is not eligible for activation or private trial.
    draft["pages"][0]["blocks"][0]["children"] = json!([]);
    api(
        &f,
        "PUT",
        path,
        Some(&cookie),
        Some(json!({"revision":2,"definition":draft})),
        200,
    )
    .await;
    assert!(api(&f, "GET", admin, Some(&cookie), None, 200).await["error"].is_string());
    api(
        &f,
        "GET",
        "/api/workspace/interface?revision=3",
        Some(&cookie),
        None,
        400,
    )
    .await;
    api(
        &f,
        "POST",
        "/api/admin/workspace/interface/activate",
        Some(&cookie),
        Some(json!({"revision":3,"activeRevision":2})),
        400,
    )
    .await;
    // Recovery resets only the draft, with a guard against overwriting someone else's save.
    api(
        &f,
        "POST",
        "/api/admin/workspace/interface/reset",
        Some(&cookie),
        Some(json!({"revision":2})),
        409,
    )
    .await;
    api(
        &f,
        "POST",
        "/api/admin/workspace/interface/reset",
        Some(&cookie),
        Some(json!({"revision":3})),
        200,
    )
    .await;
    let state = api(&f, "GET", admin, Some(&cookie), None, 200).await;
    assert_eq!(state["activeRevision"], 2);
    assert_eq!(state["previousRevision"], 1);
    assert_eq!(state["record"]["revision"], 4);
    assert_eq!(state["record"]["draft"], original);
    // The normal 50-snapshot limit must never remove the active and rollback snapshots.
    for revision in 4..57 {
        api(
            &f,
            "PUT",
            path,
            Some(&cookie),
            Some(json!({"revision":revision,"definition":original})),
            200,
        )
        .await;
    }
    api(
        &f,
        "GET",
        "/api/workspace/interface?revision=1",
        Some(&cookie),
        None,
        200,
    )
    .await;
    api(
        &f,
        "GET",
        "/api/workspace/interface?revision=2",
        Some(&cookie),
        None,
        200,
    )
    .await;
    api(
        &f,
        "GET",
        "/api/workspace/interface?revision=3",
        Some(&cookie),
        None,
        404,
    )
    .await;
    api(
        &f,
        "POST",
        "/api/admin/workspace/interface/activate",
        Some(&cookie),
        Some(json!({"revision":1,"activeRevision":2})),
        200,
    )
    .await;
    // Reconnecting never resets owner customisation or the active pointer.
    let restarted = connect_with_push(f.config.clone(), Push::new(None, None).unwrap())
        .await
        .unwrap();
    assert_eq!(
        sqlx::query_scalar::<_, i64>("SELECT active_revision FROM workspace_interface")
            .fetch_one(&restarted.pool)
            .await
            .unwrap(),
        1
    );
    restarted.pool.close().await;
    f.close().await;
}
#[tokio::test]
async fn content_auth_csrf_search_revisions_and_atomic_import() {
    let f = Fixture::new(false).await;
    api(&f, "GET", "/health/ready", None, None, 200).await;
    api(&f, "GET", "/api/admin/entries", None, None, 401).await;
    let (s, _, _) = raw(
        &f.app,
        "POST",
        "/api/auth/login",
        None,
        Some("https://evil.example"),
        Some(json!({"key":KEY})),
        None,
    )
    .await;
    assert_eq!(s, 403);
    let cookie = f.login().await;
    let all = api(&f, "GET", "/api/entries?limit=1", None, None, 200).await;
    assert_eq!(all["entries"].as_array().unwrap().len(), 1);
    assert!(all["total"].as_u64().unwrap() >= 3);
    assert!(all["entries"][0].get("body").is_none());
    api(&f, "GET", "/api/entries?limit=0", None, None, 400).await;
    api(&f, "GET", "/api/entries?category=Objects", None, None, 400).await;
    let mut e = entry("private-test");
    e["tags"] = json!([" memory ", "memory"]);
    let (s, _, _) = raw(
        &f.app,
        "POST",
        "/api/admin/entries",
        Some(&cookie),
        None,
        Some(e.clone()),
        None,
    )
    .await;
    assert_eq!(s, 403);
    let saved = api(
        &f,
        "POST",
        "/api/admin/entries",
        Some(&cookie),
        Some(e.clone()),
        200,
    )
    .await;
    assert_eq!(saved["revision"], 1);
    assert_eq!(saved["tags"], json!(["memory"]));
    api(&f, "GET", "/api/entries/private-test", None, None, 404).await;
    e["status"] = json!("published");
    e["revision"] = json!(1);
    let updated = api(
        &f,
        "PUT",
        "/api/admin/entries/private-test",
        Some(&cookie),
        Some(e.clone()),
        200,
    )
    .await;
    assert_eq!(updated["revision"], 2);
    api(
        &f,
        "PUT",
        "/api/admin/entries/private-test",
        Some(&cookie),
        Some(e),
        409,
    )
    .await;
    let result = api(
        &f,
        "GET",
        "/api/entries?q=recovery&category=Thoughts",
        None,
        None,
        200,
    )
    .await;
    assert_eq!(result["total"], 1);
    let body = api(&f, "GET", "/api/entries/private-test", None, None, 200).await;
    assert!(body["body"].as_str().unwrap().contains("Markdown"));
    let mut bad = entry("invalid-date");
    bad["date"] = json!("2026-02-30");
    api(
        &f,
        "POST",
        "/api/admin/entries",
        Some(&cookie),
        Some(bad),
        400,
    )
    .await;
    let archive = api(&f, "GET", "/api/admin/export", Some(&cookie), None, 200).await;
    assert!(archive["entries"][0].get("minutes").is_none());
    let batch = json!({"version":1,"entries":[entry("rollback-this"),entry("private-test")],"keepsakes":[]});
    api(
        &f,
        "POST",
        "/api/admin/import",
        Some(&cookie),
        Some(batch),
        409,
    )
    .await;
    let exists: bool =
        sqlx::query_scalar("SELECT EXISTS(SELECT 1 FROM documents WHERE id='rollback-this')")
            .fetch_one(&f.state.pool)
            .await
            .unwrap();
    assert!(!exists);
    api(
        &f,
        "DELETE",
        "/api/admin/entries/private-test?revision=1",
        Some(&cookie),
        None,
        409,
    )
    .await;
    api(
        &f,
        "DELETE",
        "/api/admin/entries/private-test?revision=2",
        Some(&cookie),
        None,
        204,
    )
    .await;
    // Exports are an additive import format. Import into an empty collection and preserve bodies.
    sqlx::query("DELETE FROM documents")
        .execute(&f.state.pool)
        .await
        .unwrap();
    api(
        &f,
        "POST",
        "/api/admin/import",
        Some(&cookie),
        Some(archive),
        200,
    )
    .await;
    api(&f, "GET", "/api/entries/private-test", None, None, 200).await;
    api(&f, "POST", "/api/auth/logout", Some(&cookie), None, 204).await;
    api(&f, "GET", "/api/auth/session", Some(&cookie), None, 401).await;
    f.close().await;
}
#[tokio::test]
async fn media_is_processed_private_until_published_and_private_again_after_unpublish() {
    let f = Fixture::new(false).await;
    let cookie = f.login().await;
    let image = image::DynamicImage::new_rgb8(2200, 600);
    let mut encoded = std::io::Cursor::new(vec![]);
    image
        .write_to(&mut encoded, image::ImageFormat::Png)
        .unwrap();
    let mut body=b"--test-boundary\r\nContent-Disposition: form-data; name=\"file\"; filename=\"photo.png\"\r\nContent-Type: image/png\r\n\r\n".to_vec();
    body.extend(encoded.into_inner());
    body.extend(b"\r\n--test-boundary--\r\n");
    let response = f
        .app
        .clone()
        .oneshot(
            Request::builder()
                .method("POST")
                .uri("/api/admin/media")
                .header("origin", ORIGIN)
                .header("cookie", &cookie)
                .header(
                    "content-type",
                    "multipart/form-data; boundary=test-boundary",
                )
                .body(Body::from(body))
                .unwrap(),
        )
        .await
        .unwrap();
    let status = response.status();
    let bytes = to_bytes(response.into_body(), 2000).await.unwrap();
    assert_eq!(status, 200, "{}", String::from_utf8_lossy(&bytes));
    let upload: Value = serde_json::from_slice(&bytes).unwrap();
    let path = upload["imageUrl"].as_str().unwrap();
    api(&f, "GET", path, None, None, 404).await;
    let (s, h, b) = raw(&f.app, "GET", path, Some(&cookie), None, None, None).await;
    assert_eq!(s, 200);
    assert_eq!(h["content-type"], "image/jpeg");
    let full = image::load_from_memory(&b).unwrap();
    assert_eq!(full.width(), 2048);
    let (_, _, b) = raw(
        &f.app,
        "GET",
        &format!("{path}?thumb=true"),
        Some(&cookie),
        None,
        None,
        None,
    )
    .await;
    assert_eq!(image::load_from_memory(&b).unwrap().width(), 512);
    let mut m = memory("photo", upload["imageUrl"].clone());
    api(
        &f,
        "POST",
        "/api/admin/keepsakes",
        Some(&cookie),
        Some(m.clone()),
        200,
    )
    .await;
    api(&f, "GET", path, None, None, 404).await;
    m["status"] = json!("published");
    m["revision"] = json!(1);
    api(
        &f,
        "PUT",
        "/api/admin/keepsakes/photo",
        Some(&cookie),
        Some(m.clone()),
        200,
    )
    .await;
    let (s, _, _) = raw(&f.app, "GET", path, None, None, None, None).await;
    assert_eq!(s, 200);
    m["status"] = json!("draft");
    m["revision"] = json!(2);
    api(
        &f,
        "PUT",
        "/api/admin/keepsakes/photo",
        Some(&cookie),
        Some(m),
        200,
    )
    .await;
    api(&f, "GET", path, None, None, 404).await;

    let mut site: Value = serde_json::from_str(include_str!("../default-site.json")).unwrap();
    site["pages"][0]["blocks"][0]["kind"] = json!("image");
    site["pages"][0]["blocks"][0]["imageUrl"] = upload["imageUrl"].clone();
    api(
        &f,
        "PUT",
        "/api/admin/sites/main",
        Some(&cookie),
        Some(json!({"revision":1,"definition":site})),
        200,
    )
    .await;
    api(&f, "GET", path, None, None, 404).await;
    api(
        &f,
        "POST",
        "/api/admin/sites/main/publish",
        Some(&cookie),
        Some(json!({"revision":2})),
        200,
    )
    .await;
    let (status, _, _) = raw(&f.app, "GET", path, None, None, None, None).await;
    assert_eq!(status, 200);
    site["pages"][0]["blocks"][0]["kind"] = json!("hero");
    site["pages"][0]["blocks"][0]["imageUrl"] = Value::Null;
    api(
        &f,
        "PUT",
        "/api/admin/sites/main",
        Some(&cookie),
        Some(json!({"revision":2,"definition":site})),
        200,
    )
    .await;
    api(
        &f,
        "POST",
        "/api/admin/sites/main/publish",
        Some(&cookie),
        Some(json!({"revision":3})),
        200,
    )
    .await;
    api(&f, "GET", path, None, None, 404).await;
    // A small original remains small; resizing must not inflate bytes or pixels.
    let small = image::DynamicImage::new_rgb8(32, 16);
    let mut png = std::io::Cursor::new(vec![]);
    small.write_to(&mut png, image::ImageFormat::Png).unwrap();
    let mut multipart=b"--small\r\nContent-Disposition: form-data; name=\"file\"; filename=\"small.png\"\r\nContent-Type: image/png\r\n\r\n".to_vec();
    multipart.extend(png.into_inner());
    multipart.extend(b"\r\n--small--\r\n");
    let response = f
        .app
        .clone()
        .oneshot(
            Request::builder()
                .method("POST")
                .uri("/api/admin/media")
                .header("origin", ORIGIN)
                .header("cookie", &cookie)
                .header("content-type", "multipart/form-data; boundary=small")
                .body(Body::from(multipart))
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(response.status(), 200);
    let upload: Value =
        serde_json::from_slice(&to_bytes(response.into_body(), 2000).await.unwrap()).unwrap();
    for suffix in ["", "?thumb=true"] {
        let (_, _, body) = raw(
            &f.app,
            "GET",
            &format!("{}{suffix}", upload["imageUrl"].as_str().unwrap()),
            Some(&cookie),
            None,
            None,
            None,
        )
        .await;
        let decoded = image::load_from_memory(&body).unwrap();
        assert_eq!((decoded.width(), decoded.height()), (32, 16));
    }
    f.close().await;
}
#[tokio::test]
async fn notifications_capabilities_owner_privacy_dedup_capacity_and_key_rotation() {
    let f = Fixture::new(true).await;
    let cookie = f.login().await;
    let device = api(
        &f,
        "POST",
        "/api/notifications/subscriptions",
        None,
        Some(sub("https://fcm.googleapis.com/test/recovery")),
        200,
    )
    .await;
    let id = device["id"].as_str().unwrap();
    let token = device["token"].clone();
    let base = format!("/api/admin/notifications/devices/{id}");
    api(
        &f,
        "POST",
        &format!("{base}/status"),
        Some(&cookie),
        Some(json!({"token":"a".repeat(64)})),
        403,
    )
    .await;
    api(
        &f,
        "PUT",
        &base,
        None,
        Some(json!({"token":token,"enabled":true})),
        401,
    )
    .await;
    api(
        &f,
        "PUT",
        &base,
        Some(&cookie),
        Some(json!({"token":token,"enabled":true})),
        200,
    )
    .await;
    let event = json!({"source":"tasks","externalId":"42","title":"Secret project title","body":"Secret progress details","url":"https://example.com/task/42"});
    let (s, _, b) = raw(
        &f.app,
        "POST",
        "/api/integrations/events",
        None,
        None,
        Some(event.clone()),
        Some(INTEGRATION),
    )
    .await;
    assert_eq!(s, 201);
    let ingested: Value = serde_json::from_slice(&b).unwrap();
    assert_eq!(ingested["notificationsQueued"], 1);
    let payload: Value = sqlx::query_scalar("SELECT payload FROM push_outbox")
        .fetch_one(&f.state.pool)
        .await
        .unwrap();
    assert_eq!(payload["url"], "/studio");
    assert!(!payload.to_string().contains("Secret"));
    let (s, _, b) = raw(
        &f.app,
        "POST",
        "/api/integrations/events",
        None,
        None,
        Some(event),
        Some(INTEGRATION),
    )
    .await;
    assert_eq!(s, 200);
    assert_eq!(
        serde_json::from_slice::<Value>(&b).unwrap()["notificationsQueued"],
        0
    );
    api(&f, "GET", "/api/admin/integrations/events", None, None, 401).await;
    let events = api(
        &f,
        "GET",
        "/api/admin/integrations/events",
        Some(&cookie),
        None,
        200,
    )
    .await;
    assert_eq!(events["events"].as_array().unwrap().len(), 1);
    let eid = ingested["id"].as_str().unwrap();
    api(
        &f,
        "POST",
        &format!("/api/admin/integrations/events/{eid}/read"),
        Some(&cookie),
        None,
        204,
    )
    .await;
    api(
        &f,
        "PUT",
        &base,
        Some(&cookie),
        Some(json!({"token":token,"enabled":false})),
        200,
    )
    .await;
    assert_eq!(
        sqlx::query_scalar::<_, i64>("SELECT count(*) FROM push_outbox")
            .fetch_one(&f.state.pool)
            .await
            .unwrap(),
        0
    );
    api(
        &f,
        "POST",
        &format!("/api/notifications/subscriptions/{id}/test"),
        None,
        Some(json!({"token":token})),
        200,
    )
    .await;
    api(
        &f,
        "POST",
        &format!("/api/notifications/subscriptions/{id}/test"),
        None,
        Some(json!({"token":token})),
        429,
    )
    .await;
    api(
        &f,
        "POST",
        "/api/admin/notifications",
        Some(&cookie),
        Some(json!({"title":"Hello","body":"Public update","url":"//evil.test"})),
        400,
    )
    .await;
    api(
        &f,
        "PUT",
        &base,
        Some(&cookie),
        Some(json!({"token":token,"enabled":true})),
        200,
    )
    .await;
    sqlx::query("INSERT INTO push_outbox(id,subscription_id,payload) SELECT gen_random_uuid(),$1,'{}'::jsonb FROM generate_series(1,1999)").bind(Uuid::parse_str(id).unwrap()).execute(&f.state.pool).await.unwrap();
    let full = json!({"source":"tasks","externalId":"full","title":"Full queue","body":"Try again","url":null});
    let (s, _, _) = raw(
        &f.app,
        "POST",
        "/api/integrations/events",
        None,
        None,
        Some(full.clone()),
        Some(INTEGRATION),
    )
    .await;
    assert_eq!(s, 429);
    let n: i64 =
        sqlx::query_scalar("SELECT count(*) FROM integration_events WHERE external_id='full'")
            .fetch_one(&f.state.pool)
            .await
            .unwrap();
    assert_eq!(n, 0, "full queue must roll back event so sender can retry");
    sqlx::query("DELETE FROM push_outbox")
        .execute(&f.state.pool)
        .await
        .unwrap();
    let (s, _, _) = raw(
        &f.app,
        "POST",
        "/api/integrations/events",
        None,
        None,
        Some(full),
        Some(INTEGRATION),
    )
    .await;
    assert_eq!(s, 201);
    let mut config = f.config.clone();
    config.admin_key = "a-rotated-test-admin-key-at-least-32-characters".into();
    let rotated = connect_with_push(config, Push::new(None, None).unwrap())
        .await
        .unwrap();
    let (s, _, _) = raw(
        &router(rotated.clone()),
        "GET",
        "/api/auth/session",
        Some(&cookie),
        None,
        None,
        None,
    )
    .await;
    assert_eq!(s, 401);
    let row = sqlx::query("SELECT owner_digest FROM push_subscriptions WHERE id=$1")
        .bind(Uuid::parse_str(id).unwrap())
        .fetch_one(&f.state.pool)
        .await
        .unwrap();
    assert!(row.get::<Option<String>, _>("owner_digest").is_none());
    assert_eq!(
        sqlx::query_scalar::<_, i64>("SELECT count(*) FROM push_outbox WHERE audience='owner'")
            .fetch_one(&f.state.pool)
            .await
            .unwrap(),
        0
    );
    rotated.pool.close().await;
    api(
        &f,
        "DELETE",
        &format!("/api/notifications/subscriptions/{id}"),
        None,
        Some(json!({"token":token})),
        204,
    )
    .await;
    f.close().await;
}

#[tokio::test]
async fn subscription_and_owner_limits_preserve_existing_devices_and_whole_batches() {
    let f = Fixture::new(true).await;
    let cookie = f.login().await;
    let mut malformed = sub("https://fcm.googleapis.com/test/invalid");
    malformed["subscription"]["expirationTime"] = json!("tomorrow");
    api(
        &f,
        "POST",
        "/api/notifications/subscriptions",
        None,
        Some(malformed),
        400,
    )
    .await;
    api(
        &f,
        "POST",
        "/api/notifications/subscriptions",
        None,
        Some(sub("https://127.0.0.1/private")),
        400,
    )
    .await;
    let mut devices = vec![];
    for i in 0..12 {
        let d = api(
            &f,
            "POST",
            "/api/notifications/subscriptions",
            None,
            Some(sub(&format!("https://fcm.googleapis.com/test/limit-{i}"))),
            200,
        )
        .await;
        devices.push(d);
    }
    for (i, d) in devices.iter().take(11).enumerate() {
        api(
            &f,
            "PUT",
            &format!(
                "/api/admin/notifications/devices/{}",
                d["id"].as_str().unwrap()
            ),
            Some(&cookie),
            Some(json!({"token":d["token"],"enabled":true})),
            if i < 10 { 200 } else { 429 },
        )
        .await;
    }
    let sid = Uuid::parse_str(devices[0]["id"].as_str().unwrap()).unwrap();
    sqlx::query("INSERT INTO push_outbox(id,subscription_id,payload) SELECT gen_random_uuid(),$1,'{}'::jsonb FROM generate_series(1,1989)").bind(sid).execute(&f.state.pool).await.unwrap();
    api(
        &f,
        "POST",
        "/api/admin/notifications",
        Some(&cookie),
        Some(json!({"title":"Public update","body":"For everyone","url":"/journal"})),
        429,
    )
    .await;
    assert_eq!(
        sqlx::query_scalar::<_, i64>("SELECT count(*) FROM push_outbox")
            .fetch_one(&f.state.pool)
            .await
            .unwrap(),
        1989,
        "a broadcast must reserve its complete batch atomically"
    );
    sqlx::query("INSERT INTO push_subscriptions(id,endpoint,subscription,token_hash,expires_at) SELECT gen_random_uuid(),'https://fcm.googleapis.com/rate/'||n,'{}','test',now()+interval '1 day' FROM generate_series(1,8) n").execute(&f.state.pool).await.unwrap();
    api(
        &f,
        "POST",
        "/api/notifications/subscriptions",
        None,
        Some(sub("https://fcm.googleapis.com/test/over-rate")),
        429,
    )
    .await;
    sqlx::query("UPDATE push_subscriptions SET created_at=now()-interval '2 minutes'")
        .execute(&f.state.pool)
        .await
        .unwrap();
    sqlx::query("INSERT INTO push_subscriptions(id,endpoint,subscription,token_hash,expires_at,created_at) SELECT gen_random_uuid(),'https://fcm.googleapis.com/capacity/'||n,'{}','test',now()+interval '1 day',now()-interval '2 minutes' FROM generate_series(1,480) n").execute(&f.state.pool).await.unwrap();
    api(
        &f,
        "POST",
        "/api/notifications/subscriptions",
        None,
        Some(sub("https://fcm.googleapis.com/test/over-capacity")),
        429,
    )
    .await;
    let mut refresh = sub("https://fcm.googleapis.com/test/limit-0");
    refresh["token"] = devices[0]["token"].clone();
    let updated = api(
        &f,
        "POST",
        "/api/notifications/subscriptions",
        None,
        Some(refresh),
        200,
    )
    .await;
    assert_eq!(updated["id"], devices[0]["id"]);
    sqlx::query("UPDATE sessions SET expires_at=now()-interval '1 second'")
        .execute(&f.state.pool)
        .await
        .unwrap();
    api(&f, "GET", "/api/auth/session", Some(&cookie), None, 401).await;
    f.close().await;
}

#[tokio::test]
async fn site_definitions_are_private_versioned_and_publish_atomic_snapshots() {
    let f = Fixture::new(false).await;
    api(&f, "GET", "/api/admin/sites", None, None, 401).await;
    let cookie = f.login().await;
    let mut d: Value = serde_json::from_str(include_str!("../default-site.json")).unwrap();
    d["id"] = json!("reading-room");
    d["name"] = json!("Reading room");
    d["collections"] = json!([{"id":"books","name":"Books","path":"/books","description":"Book notes","templateId":"","fields":[{"id":"rating","label":"Rating","type":"number","required":true}],"items":[{"id":"public","title":"Public book","summary":"A review","body":"Words","status":"published","values":{"rating":5}},{"id":"secret","title":"Secret draft","summary":"Hidden","body":"Private","status":"draft","values":{"rating":3}}]}]);
    let (status, _, _) = raw(
        &f.app,
        "POST",
        "/api/admin/sites",
        Some(&cookie),
        Some("https://evil.test"),
        Some(d.clone()),
        None,
    )
    .await;
    assert_eq!(status, 403);
    api(
        &f,
        "POST",
        "/api/admin/sites",
        Some(&cookie),
        Some(d.clone()),
        200,
    )
    .await;
    api(&f, "GET", "/api/sites/reading-room", None, None, 404).await;
    api(
        &f,
        "GET",
        "/api/admin/sites/reading-room/preview",
        None,
        None,
        401,
    )
    .await;
    let preview = api(
        &f,
        "GET",
        "/api/admin/sites/reading-room/preview",
        Some(&cookie),
        None,
        200,
    )
    .await;
    assert_eq!(
        preview["site"]["collections"][0]["items"]
            .as_array()
            .unwrap()
            .len(),
        2
    );
    api(
        &f,
        "POST",
        "/api/admin/sites/reading-room/publish",
        Some(&cookie),
        Some(json!({"revision":1})),
        200,
    )
    .await;
    // Saving and the legacy publication pointer do not grant public access.
    api(&f, "GET", "/api/sites/reading-room", None, None, 404).await;
    api(
        &f,
        "PUT",
        "/api/admin/sites/reading-room/sharing",
        Some(&cookie),
        Some(json!({"visibility":"public"})),
        200,
    )
    .await;
    let public = api(&f, "GET", "/api/sites/reading-room", None, None, 200).await;
    assert_eq!(
        public["site"]["collections"][0]["items"]
            .as_array()
            .unwrap()
            .len(),
        1
    );
    assert!(!public.to_string().contains("Secret draft"));
    d["name"] = json!("Unpublished name");
    api(
        &f,
        "PUT",
        "/api/admin/sites/reading-room",
        Some(&cookie),
        Some(json!({"revision":1,"definition":d})),
        200,
    )
    .await;
    assert_eq!(
        api(&f, "GET", "/api/sites/reading-room", None, None, 200).await["site"]["name"],
        "Unpublished name"
    );
    api(
        &f,
        "PUT",
        "/api/admin/sites/reading-room",
        Some(&cookie),
        Some(json!({"revision":1,"definition":d})),
        409,
    )
    .await;
    api(
        &f,
        "POST",
        "/api/admin/sites/reading-room/publish",
        Some(&cookie),
        Some(json!({"revision":1})),
        409,
    )
    .await;
    let restored = api(
        &f,
        "POST",
        "/api/admin/sites/reading-room/restore",
        Some(&cookie),
        Some(json!({"revision":2,"fromRevision":1})),
        200,
    )
    .await;
    assert_eq!(restored["revision"], 3);
    assert_eq!(restored["draft"]["name"], "Reading room");
    let history = api(
        &f,
        "GET",
        "/api/admin/sites/reading-room/versions",
        Some(&cookie),
        None,
        200,
    )
    .await;
    assert_eq!(history["versions"].as_array().unwrap().len(), 2);
    d["id"] = json!("bad-site");
    d["collections"][0]["items"][0]["values"]["rating"] = json!("wrong");
    api(
        &f,
        "POST",
        "/api/admin/sites",
        Some(&cookie),
        Some(d.clone()),
        400,
    )
    .await;
    d["collections"] = json!([]);
    d["navigation"][0]["path"] = json!("javascript:alert(1)");
    api(&f, "POST", "/api/admin/sites", Some(&cookie), Some(d), 400).await;

    api(
        &f,
        "DELETE",
        "/api/admin/sites/reading-room?revision=3",
        Some(&cookie),
        None,
        409,
    )
    .await;
    api(
        &f,
        "POST",
        "/api/admin/sites/reading-room/unpublish",
        Some(&cookie),
        Some(json!({"revision":3})),
        204,
    )
    .await;
    api(&f, "GET", "/api/sites/reading-room", None, None, 404).await;
    api(
        &f,
        "DELETE",
        "/api/admin/sites/reading-room?revision=3",
        Some(&cookie),
        None,
        204,
    )
    .await;
    api(
        &f,
        "DELETE",
        "/api/admin/sites/main?revision=1",
        Some(&cookie),
        None,
        400,
    )
    .await;
    api(
        &f,
        "POST",
        "/api/admin/sites/main/unpublish",
        Some(&cookie),
        Some(json!({"revision":1})),
        400,
    )
    .await;
    f.close().await;
}

#[tokio::test]
async fn video_uploads_are_private_until_published_and_support_bounded_seeking() {
    let f = Fixture::new(false).await;
    let cookie = f.login().await;
    let mut bytes = vec![0u8; 80];
    bytes[4..8].copy_from_slice(b"ftyp");
    bytes[8..12].copy_from_slice(b"isom");
    let mut payload=b"--video-test\r\nContent-Disposition: form-data; name=\"file\"; filename=\"clip.mp4\"\r\nContent-Type: video/mp4\r\n\r\n".to_vec();
    payload.extend_from_slice(&bytes);
    payload.extend_from_slice(b"\r\n--video-test--\r\n");
    let response = f
        .app
        .clone()
        .oneshot(
            Request::builder()
                .method("POST")
                .uri("/api/admin/assets")
                .header("cookie", &cookie)
                .header("origin", ORIGIN)
                .header("content-type", "multipart/form-data; boundary=video-test")
                .body(Body::from(payload))
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(response.status(), 200);
    let uploaded: Value =
        serde_json::from_slice(&to_bytes(response.into_body(), 1000).await.unwrap()).unwrap();
    let url = uploaded["videoUrl"].as_str().unwrap();
    api(&f, "GET", url, None, None, 404).await;
    let (editor, editor_id) = collaborator(&f, &cookie, "media-editor", "editor").await;
    api(&f, "GET", url, Some(&editor), None, 404).await;
    let original = api(&f, "GET", "/api/admin/sites/main", Some(&editor), None, 200).await;
    let mut unshared = original["draft"].clone();
    unshared["pages"][0]["blocks"][0]["kind"] = json!("video");
    unshared["pages"][0]["blocks"][0]["settings"] = json!({"videoUrl":url});
    api(
        &f,
        "PUT",
        "/api/admin/sites/main",
        Some(&editor),
        Some(json!({"revision":1,"definition":unshared})),
        400,
    )
    .await;
    let mut definition: Value = serde_json::from_str(include_str!("../default-site.json")).unwrap();
    definition["id"] = json!("clips");
    definition["pages"][0]["blocks"][0]["kind"] = json!("video");
    definition["pages"][0]["blocks"][0]["settings"] = json!({"videoUrl":url});
    api(
        &f,
        "POST",
        "/api/admin/sites",
        Some(&cookie),
        Some(definition.clone()),
        200,
    )
    .await;
    api(&f, "GET", url, None, None, 404).await;
    api(
        &f,
        "PUT",
        "/api/admin/sites/clips/sharing",
        Some(&cookie),
        Some(json!({"username":"media-editor","role":"editor"})),
        200,
    )
    .await;
    // Explicit attachment by an owner shares the private upload with the workspace,
    // while anonymous visitors still cannot read it before publication.
    assert_eq!(
        raw(&f.app, "GET", url, Some(&editor), None, None, None)
            .await
            .0,
        StatusCode::OK
    );
    api(
        &f,
        "POST",
        &format!("/api/admin/team/{editor_id}"),
        Some(&cookie),
        Some(json!({"role":"editor","active":false})),
        204,
    )
    .await;
    api(&f, "GET", url, Some(&editor), None, 404).await;
    api(
        &f,
        "POST",
        "/api/admin/sites/clips/publish",
        Some(&cookie),
        Some(json!({"revision":1})),
        200,
    )
    .await;
    api(
        &f,
        "PUT",
        "/api/admin/sites/clips/sharing",
        Some(&cookie),
        Some(json!({"visibility":"public"})),
        200,
    )
    .await;
    let response = f
        .app
        .clone()
        .oneshot(
            Request::builder()
                .uri(url)
                .header("range", "bytes=4-11")
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(response.status(), 206);
    assert_eq!(response.headers()["content-range"], "bytes 4-11/80");
    assert_eq!(
        &to_bytes(response.into_body(), 100).await.unwrap()[..],
        b"ftypisom"
    );
    let response = f
        .app
        .clone()
        .oneshot(
            Request::builder()
                .uri(url)
                .header("range", "bytes=1000-")
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(response.status(), 416);
    api(
        &f,
        "POST",
        "/api/admin/sites/clips/unpublish",
        Some(&cookie),
        Some(json!({"revision":1})),
        204,
    )
    .await;
    api(&f, "GET", url, None, None, 404).await;
    f.close().await;
}

async fn collaborator(f: &Fixture, owner: &str, name: &str, role: &str) -> (String, Uuid) {
    let invitation = api(
        f,
        "POST",
        "/api/admin/team/invites",
        Some(owner),
        Some(json!({"role":role})),
        200,
    )
    .await;
    let data = json!({"username":name,"displayName":name,"password":"test-collaborator-password","invite":invitation["invite"]});
    let (status, headers, _) = raw(
        &f.app,
        "POST",
        "/api/accounts/join",
        None,
        Some(ORIGIN),
        Some(data.clone()),
        None,
    )
    .await;
    assert_eq!(status, 200);
    let cookie = headers["set-cookie"]
        .to_str()
        .unwrap()
        .split(';')
        .next()
        .unwrap()
        .to_string();
    assert!(headers["set-cookie"].to_str().unwrap().contains("HttpOnly"));
    api(f, "POST", "/api/accounts/join", None, Some(data), 400).await;
    let profile = api(f, "GET", "/api/accounts/me", Some(&cookie), None, 200).await;
    assert_eq!(profile["role"], role);
    (
        cookie,
        Uuid::parse_str(profile["id"].as_str().unwrap()).unwrap(),
    )
}

#[tokio::test]
async fn private_conversations_enforce_participation_idempotency_and_unread_cursors() {
    let f = Fixture::new(false).await;
    let owner = f.login().await;
    let (alice, alice_id) = collaborator(&f, &owner, "room-alice", "viewer").await;
    let (bob, bob_id) = collaborator(&f, &owner, "room-bob", "viewer").await;
    let definition = json!({"name":"Private rooms","description":"","read":"workspace","write":"members","scope":"all","fields":[],"conversations":true});
    let source = api(
        &f,
        "POST",
        "/api/admin/sites/main/resources",
        Some(&owner),
        Some(definition.clone()),
        200,
    )
    .await;
    let path = format!(
        "/api/sites/main/resources/{}/conversations",
        source["id"].as_str().unwrap()
    );
    api(&f,"POST",&format!("/api/admin/sites/main/resources/{}/records",source["id"].as_str().unwrap()),Some(&alice),Some(json!({"title":"Not a room message","body":"Must not become workspace-wide records","values":{}})),400).await;

    api(&f, "GET", &path, None, None, 401).await;
    let roster = api(
        &f,
        "GET",
        &(path.clone() + "/people"),
        Some(&alice),
        None,
        200,
    )
    .await;
    assert_eq!(roster["self"], alice_id.to_string());
    let room = api(
        &f,
        "POST",
        &path,
        Some(&alice),
        Some(json!({"title":"Alice and Bob","participants":[bob_id.to_string()]})),
        200,
    )
    .await;
    let room_path = format!("{path}/{}", room["id"].as_str().unwrap());
    // An owner who was not selected cannot read messages through administrative privilege.
    let rooms = api(&f, "GET", &path, Some(&owner), None, 200).await;
    assert!(rooms["rooms"].as_array().unwrap().is_empty());
    api(&f, "GET", &room_path, Some(&owner), None, 404).await;
    let message = json!({"id":Uuid::new_v4(),"body":"A participant-only message"});
    api(
        &f,
        "POST",
        &room_path,
        Some(&alice),
        Some(message.clone()),
        200,
    )
    .await;
    api(
        &f,
        "POST",
        &room_path,
        Some(&alice),
        Some(message.clone()),
        200,
    )
    .await;
    api(
        &f,
        "POST",
        &room_path,
        Some(&bob),
        Some(message.clone()),
        400,
    )
    .await;
    let page = api(&f, "GET", &room_path, Some(&bob), None, 200).await;
    assert_eq!(page["participants"].as_array().unwrap().len(), 2);
    assert_eq!(page["messages"].as_array().unwrap().len(), 1);
    assert_eq!(page["messages"][0]["mine"], false);
    let rooms = api(&f, "GET", &path, Some(&bob), None, 200).await;
    assert_eq!(rooms["rooms"][0]["unread"], 1);
    api(
        &f,
        "POST",
        &(room_path.clone() + "/read"),
        Some(&bob),
        Some(json!({"sequence":page["messages"][0]["sequence"]})),
        204,
    )
    .await;
    assert_eq!(
        api(&f, "GET", &path, Some(&bob), None, 200).await["rooms"][0]["unread"],
        0
    );
    let remove = format!("{room_path}/{}", message["id"].as_str().unwrap());
    api(&f, "DELETE", &remove, Some(&bob), None, 404).await;
    api(&f, "DELETE", &remove, Some(&alice), None, 204).await;
    let page = api(&f, "GET", &room_path, Some(&bob), None, 200).await;
    assert_eq!(page["messages"][0]["body"], "");
    assert_eq!(page["messages"][0]["removed"], true);
    let mut public = definition.clone();
    public["read"] = json!("public");
    api(
        &f,
        "POST",
        "/api/admin/sites/main/resources",
        Some(&owner),
        Some(public),
        400,
    )
    .await;
    let mut disabled = definition.clone();
    disabled["conversations"] = json!(false);
    api(
        &f,
        "PUT",
        &format!(
            "/api/admin/sites/main/resources/{}",
            source["id"].as_str().unwrap()
        ),
        Some(&owner),
        Some(json!({"revision":1,"definition":disabled})),
        400,
    )
    .await;
    sqlx::query("UPDATE accounts SET active=false WHERE id=$1")
        .bind(bob_id)
        .execute(&f.state.pool)
        .await
        .unwrap();
    api(&f, "GET", &room_path, Some(&bob), None, 401).await;
    f.close().await;
}

#[tokio::test]
async fn catalogue_cache_metadata_and_provider_boundaries_do_not_require_live_network() {
    use sha2::{Digest, Sha256};
    let f = Fixture::new(false).await;
    let owner = f.login().await;
    let attachment = json!({"kind":"music","provider":"apple","externalId":"1","url":"https://music.apple.com/example","credit":"Apple","playback":{"kind":"preview","url":"https://audio-ssl.itunes.apple.com/a.m4a"}});
    let candidate = json!({"id":Uuid::new_v4(),"title":"Sample","summary":"","author":"Artist","catalog":attachment});
    let key = format!("{:x}", Sha256::digest(b"search-v1:music:sample:false"));
    sqlx::query(
        "INSERT INTO catalogue_cache(key,data,expires_at) VALUES($1,$2,now()+interval '1 day')",
    )
    .bind(key)
    .bind(json!([candidate]))
    .execute(&f.state.pool)
    .await
    .unwrap();
    let search = "/api/admin/catalogue/search";
    api(
        &f,
        "POST",
        search,
        None,
        Some(json!({"kind":"music","query":"Sample"})),
        401,
    )
    .await;
    let response = api(
        &f,
        "POST",
        search,
        Some(&owner),
        Some(json!({"kind":"music","query":"Sample"})),
        200,
    )
    .await;
    assert_eq!(response["cached"], true);
    assert_eq!(response["results"][0]["title"], "Sample");
    let source=api(&f,"POST","/api/admin/sites/main/resources",Some(&owner),Some(json!({"name":"Reviews","description":"","read":"workspace","write":"editors","scope":"all","fields":[]})),200).await;
    let write = format!(
        "/api/admin/sites/main/resources/{}/records",
        source["id"].as_str().unwrap()
    );
    let input = json!({"title":"Sample","body":"Review","values":{},"catalog":attachment});
    let record = api(&f, "POST", &write, Some(&owner), Some(input.clone()), 200).await;
    assert_eq!(record["catalog"], attachment);
    let mut invalid = input;
    invalid["catalog"]["playback"]["url"] = json!("https://127.0.0.1/private.mp3");
    api(&f, "POST", &write, Some(&owner), Some(invalid), 400).await;
    let unsafe_candidate = json!({"id":Uuid::new_v4(),"title":"Unsafe image","summary":"","author":"","catalog":{"kind":"image","provider":"web","externalId":"test","url":"https://example.com","credit":"","artworkUrl":"https://127.0.0.1/private.jpg"}});
    sqlx::query(
        "INSERT INTO catalogue_candidates(id,data,expires_at) VALUES($1,$2,now()+interval '1 day')",
    )
    .bind(Uuid::parse_str(unsafe_candidate["id"].as_str().unwrap()).unwrap())
    .bind(&unsafe_candidate)
    .execute(&f.state.pool)
    .await
    .unwrap();
    api(
        &f,
        "POST",
        "/api/admin/catalogue/image",
        Some(&owner),
        Some(json!({"id":unsafe_candidate["id"],"site":"main","resource":source["id"]})),
        400,
    )
    .await;
    api(&f, "GET", "/api/transcription", None, None, 401).await;
    let status = api(&f, "GET", "/api/transcription", Some(&owner), None, 200).await;
    assert!(status["available"].is_boolean());
    assert!(status.get("key").is_none());
    f.close().await;
}
#[tokio::test]
async fn invited_members_merge_distinct_draft_fields_but_cannot_publish_or_read_owner_data() {
    let f = Fixture::new(false).await;
    let owner = f.login().await;
    let (editor, id) = collaborator(&f, &owner, "writer", "editor").await;
    let (viewer, _) = collaborator(&f, &owner, "reader", "viewer").await;
    api(&f, "GET", "/api/admin/sites", Some(&editor), None, 200).await;
    api(&f, "GET", "/api/admin/export", Some(&editor), None, 403).await;
    api(
        &f,
        "GET",
        "/api/admin/integrations/events",
        Some(&editor),
        None,
        403,
    )
    .await;
    api(&f, "GET", "/api/admin/team", Some(&editor), None, 403).await;
    api(
        &f,
        "GET",
        "/api/admin/sites/main/preview",
        Some(&viewer),
        None,
        200,
    )
    .await;
    let original = api(&f, "GET", "/api/admin/sites/main", Some(&editor), None, 200).await;
    let mut draft = original["draft"].clone();
    draft["name"] = json!("Owner changed the name");
    api(
        &f,
        "PUT",
        "/api/admin/sites/main",
        Some(&owner),
        Some(json!({"revision":1,"definition":draft})),
        200,
    )
    .await;
    let edit = json!({"revision":1,"edits":[{"path":["footer"],"before":original["draft"]["footer"],"after":"Written together","existed":true,"remove":false,"guards":[]}]});
    let merged = api(
        &f,
        "POST",
        "/api/admin/sites/main/collaboration",
        Some(&editor),
        Some(edit),
        200,
    )
    .await;
    assert_eq!(merged["revision"], 3);
    assert_eq!(merged["draft"]["name"], "Owner changed the name");
    assert_eq!(merged["draft"]["footer"], "Written together");
    api(
        &f,
        "POST",
        "/api/admin/sites/main/publish",
        Some(&editor),
        Some(json!({"revision":3})),
        403,
    )
    .await;
    api(
        &f,
        "PUT",
        "/api/admin/sites/main",
        Some(&viewer),
        Some(json!({"revision":3,"definition":merged["draft"]})),
        403,
    )
    .await;
    assert_ne!(
        api(&f, "GET", "/api/sites/main", None, None, 200).await["site"]["name"],
        "Owner changed the name"
    );
    let conflict = json!({"revision":1,"edits":[{"path":["footer"],"before":original["draft"]["footer"],"after":"An overlapping edit","existed":true,"remove":false,"guards":[]}]});
    api(
        &f,
        "POST",
        "/api/admin/sites/main/collaboration",
        Some(&editor),
        Some(conflict),
        409,
    )
    .await;
    api(
        &f,
        "POST",
        "/api/admin/sites/main/presence",
        Some(&editor),
        Some(json!({"label":"Editing the homepage"})),
        204,
    )
    .await;
    let state = api(
        &f,
        "GET",
        "/api/admin/sites/main/collaboration?revision=3",
        Some(&owner),
        None,
        200,
    )
    .await;
    assert!(state["record"].is_null());
    assert_eq!(state["peers"][0]["name"], "writer");
    let mut reordered = merged["draft"].clone();
    reordered["pages"].as_array_mut().unwrap().swap(1, 2);
    reordered["pages"][1]["title"] = json!("Journal");
    api(
        &f,
        "PUT",
        "/api/admin/sites/main",
        Some(&owner),
        Some(json!({"revision":3,"definition":reordered})),
        200,
    )
    .await;
    let guarded = json!({"revision":3,"edits":[{"path":["pages",1,"title"],"before":"Journal","after":"Changed heading","existed":true,"remove":false,"guards":[{"path":["pages"],"mode":"length","value":6},{"path":["pages",1,"id"],"mode":"value","value":"journal"}]}]});
    api(
        &f,
        "POST",
        "/api/admin/sites/main/collaboration",
        Some(&editor),
        Some(guarded),
        409,
    )
    .await;
    let stored: String = sqlx::query_scalar("SELECT password_hash FROM accounts WHERE id=$1")
        .bind(id)
        .fetch_one(&f.state.pool)
        .await
        .unwrap();
    assert!(stored.starts_with("$argon2id$"));
    assert!(!stored.contains("test-collaborator-password"));
    api(
        &f,
        "POST",
        &format!("/api/admin/team/{id}"),
        Some(&owner),
        Some(json!({"role":"editor","active":false})),
        204,
    )
    .await;
    api(&f, "GET", "/api/accounts/me", Some(&editor), None, 401).await;
    assert_eq!(
        api(
            &f,
            "GET",
            "/api/admin/sites/main/collaboration?revision=4",
            Some(&owner),
            None,
            200
        )
        .await["peers"]
            .as_array()
            .unwrap()
            .len(),
        0
    );
    f.close().await;
}

#[tokio::test]
async fn named_owner_password_and_role_changes_revoke_other_sessions_and_private_alerts() {
    let f = Fixture::new(true).await;
    let owner = f.login().await;
    let created=api(&f,"POST","/api/accounts/owner",Some(&owner),Some(json!({"username":"named-owner","displayName":"Named owner","password":"first-owner-password"})),200).await;
    let id = created["id"].as_str().unwrap();
    let sign =
        || json!({"username":"named-owner","password":"first-owner-password","remember":true});
    let (status, h, _) = raw(
        &f.app,
        "POST",
        "/api/accounts/login",
        None,
        Some(ORIGIN),
        Some(sign()),
        None,
    )
    .await;
    assert_eq!(status, 200);
    let first = h["set-cookie"]
        .to_str()
        .unwrap()
        .split(';')
        .next()
        .unwrap()
        .to_string();
    assert!(
        h["set-cookie"]
            .to_str()
            .unwrap()
            .contains("Max-Age=2592000")
    );
    let (_, h, _) = raw(
        &f.app,
        "POST",
        "/api/accounts/login",
        None,
        Some(ORIGIN),
        Some(sign()),
        None,
    )
    .await;
    let other = h["set-cookie"]
        .to_str()
        .unwrap()
        .split(';')
        .next()
        .unwrap()
        .to_string();
    let device = api(
        &f,
        "POST",
        "/api/notifications/subscriptions",
        None,
        Some(sub("https://fcm.googleapis.com/test/named-owner")),
        200,
    )
    .await;
    let path = format!(
        "/api/admin/notifications/devices/{}",
        device["id"].as_str().unwrap()
    );
    api(
        &f,
        "PUT",
        &path,
        Some(&first),
        Some(json!({"token":device["token"],"enabled":true})),
        200,
    )
    .await;
    api(
        &f,
        "POST",
        "/api/accounts/password",
        Some(&first),
        Some(json!({"oldPassword":"first-owner-password","newPassword":"second-owner-password"})),
        204,
    )
    .await;
    api(&f, "GET", "/api/accounts/me", Some(&first), None, 200).await;
    api(&f, "GET", "/api/accounts/me", Some(&other), None, 401).await;
    let consent: Option<String> =
        sqlx::query_scalar("SELECT owner_digest FROM push_subscriptions WHERE id=$1")
            .bind(Uuid::parse_str(device["id"].as_str().unwrap()).unwrap())
            .fetch_one(&f.state.pool)
            .await
            .unwrap();
    assert!(consent.is_none());
    api(&f, "POST", "/api/accounts/login", None, Some(sign()), 401).await;
    api(
        &f,
        "PUT",
        &path,
        Some(&first),
        Some(json!({"token":device["token"],"enabled":true})),
        200,
    )
    .await;
    let mut tx = f.state.pool.begin().await.unwrap();
    assert_eq!(
        in_between_api::notifications::queue_owner(&mut tx, &in_between_api::hash(KEY))
            .await
            .unwrap(),
        1
    );
    tx.commit().await.unwrap();
    api(
        &f,
        "POST",
        &format!("/api/admin/team/{id}"),
        Some(&owner),
        Some(json!({"role":"editor","active":true})),
        204,
    )
    .await;
    api(&f, "GET", "/api/accounts/me", Some(&first), None, 401).await;
    let count: i64 = sqlx::query_scalar(
        "SELECT count(*) FROM push_outbox WHERE audience='owner' AND finished_at IS NULL",
    )
    .fetch_one(&f.state.pool)
    .await
    .unwrap();
    assert_eq!(count, 0);
    let consent: Option<String> =
        sqlx::query_scalar("SELECT owner_digest FROM push_subscriptions WHERE id=$1")
            .bind(Uuid::parse_str(device["id"].as_str().unwrap()).unwrap())
            .fetch_one(&f.state.pool)
            .await
            .unwrap();
    assert!(consent.is_none());
    f.close().await;
}

#[tokio::test]
async fn application_records_enforce_policy_conflicts_import_atomicity_and_publication_boundaries()
{
    let f = Fixture::new(false).await;
    let owner = f.login().await;
    let (alice, _) = collaborator(&f, &owner, "app-alice", "viewer").await;
    let (bob, _) = collaborator(&f, &owner, "app-bob", "viewer").await;
    let own=api(&f,"POST","/api/admin/sites/main/resources",Some(&owner),Some(json!({"name":"Personal inbox","description":"","read":"workspace","write":"members","scope":"own","fields":[]})),200).await;
    let own_id = own["id"].as_str().unwrap();
    let own_read = format!("/api/sites/main/resources/{own_id}");
    let own_write = format!("/api/admin/sites/main/resources/{own_id}/records");
    api(&f, "GET", &own_read, None, None, 401).await;
    let row=api(&f,"POST",&own_write,Some(&alice),Some(json!({"title":"Alice private message","body":"Kept separately from design","values":{}})),200).await;
    assert_eq!(
        api(&f, "GET", &own_read, Some(&bob), None, 200).await["total"],
        0
    );
    assert_eq!(
        api(&f, "GET", &own_read, Some(&owner), None, 200).await["total"],
        1
    );
    api(
        &f,
        "PUT",
        &format!("{own_write}/{}", row["id"].as_str().unwrap()),
        Some(&bob),
        Some(json!({"revision":1,"record":{"title":"Intrusion","body":"","values":{}}})),
        403,
    )
    .await;
    let films=api(&f,"POST","/api/admin/sites/main/resources",Some(&owner),Some(json!({"name":"Films","description":"","read":"public","write":"editors","scope":"all","fields":[{"id":"watched","label":"Watched","type":"date","required":false},{"id":"rating","label":"Rating","type":"number","required":false}]})),200).await;
    let id = films["id"].as_str().unwrap();
    let read = format!("/api/sites/main/resources/{id}");
    let write = format!("/api/admin/sites/main/resources/{id}/records");
    let first = json!({"title":"A film","body":"First watch","sourceUrl":"https://letterboxd.com/film/example/","values":{"watched":"2026-11-29","rating":4.5}});
    let second = json!({"title":"A film","body":"A rewatch","sourceUrl":"https://letterboxd.com/film/example/","values":{"watched":"2026-11-30","rating":4}});
    api(&f, "POST", &write, Some(&alice), Some(first.clone()), 403).await;
    let import = format!("/api/admin/sites/main/resources/{id}/import");
    api(
        &f,
        "POST",
        &import,
        Some(&owner),
        Some(
            json!({"records":[first.clone(),{"title":"Bad","body":"","values":{"rating":"oops"}}]}),
        ),
        400,
    )
    .await;
    assert_eq!(
        api(&f, "GET", &read, Some(&owner), None, 200).await["total"],
        0
    );
    let batch = json!({"records":[first,second]});
    assert_eq!(
        api(&f, "POST", &import, Some(&owner), Some(batch.clone()), 200).await["created"],
        2
    );
    assert_eq!(
        api(&f, "POST", &import, Some(&owner), Some(batch), 200).await["created"],
        0
    );
    api(&f, "GET", &read, None, None, 401).await;
    let entries = api(&f, "GET", &read, Some(&owner), None, 200).await;
    assert_eq!(
        api(&f, "GET", &format!("{read}?q=4.5"), Some(&owner), None, 200).await["total"],
        1,
        "record search includes typed field values"
    );
    let entry = entries["records"][0].clone();
    let endpoint = format!("{write}/{}", entry["id"].as_str().unwrap());
    let changed =
        json!({"title":"Edited review","body":"Current live content","values":{"rating":5}});
    api(
        &f,
        "PUT",
        &endpoint,
        Some(&owner),
        Some(json!({"revision":1,"record":changed})),
        200,
    )
    .await;
    api(
        &f,
        "PUT",
        &endpoint,
        Some(&owner),
        Some(json!({"revision":1,"record":{"title":"Stale","body":"","values":{}}})),
        409,
    )
    .await;
    let saved = api(&f, "GET", "/api/admin/sites/main", Some(&owner), None, 200).await;
    let mut site = saved["draft"].clone();
    let mut block = site["pages"][0]["blocks"][0].clone();
    block["id"] = json!("live-film-view");
    block["kind"] = json!("records");
    block["title"] = json!("Film diary");
    block["settings"] = json!({"resourceId":id,"recordView":"reviews"});
    site["pages"][0]["blocks"]
        .as_array_mut()
        .unwrap()
        .push(block);
    api(
        &f,
        "PUT",
        "/api/admin/sites/main",
        Some(&owner),
        Some(json!({"revision":saved["revision"],"definition":site})),
        200,
    )
    .await;
    api(
        &f,
        "POST",
        "/api/admin/sites/main/publish",
        Some(&owner),
        Some(json!({"revision":saved["revision"].as_i64().unwrap()+1})),
        200,
    )
    .await;
    assert_eq!(api(&f, "GET", &read, None, None, 200).await["total"], 2);
    api(
        &f,
        "POST",
        &write,
        None,
        Some(json!({"title":"Anonymous","body":"","values":{}})),
        401,
    )
    .await;
    api(
        &f,
        "POST",
        "/api/admin/sites/main/restore",
        Some(&owner),
        Some(json!({"revision":saved["revision"].as_i64().unwrap()+1,"fromRevision":1})),
        200,
    )
    .await;
    assert_eq!(
        api(&f, "GET", &read, Some(&owner), None, 200).await["total"],
        2,
        "restoring page history must not restore live records"
    );
    api(
        &f,
        "POST",
        "/api/admin/sources/inspect",
        None,
        Some(json!({"url":"https://127.0.0.1/"})),
        401,
    )
    .await;
    api(
        &f,
        "POST",
        "/api/admin/sources/inspect",
        Some(&alice),
        Some(json!({"url":"https://127.0.0.1/"})),
        403,
    )
    .await;
    api(
        &f,
        "POST",
        "/api/admin/sources/inspect",
        Some(&owner),
        Some(json!({"url":"https://127.0.0.1/"})),
        400,
    )
    .await;
    api(
        &f,
        "GET",
        "/api/admin/sources/history",
        Some(&owner),
        None,
        200,
    )
    .await;
    f.close().await;
}

#[tokio::test]
async fn record_audio_uploads_keep_personal_media_private_and_publish_only_reachable_shared_data() {
    let f = Fixture::new(false).await;
    let owner = f.login().await;
    let (alice, _) = collaborator(&f, &owner, "audio-alice", "viewer").await;
    let (bob, _) = collaborator(&f, &owner, "audio-bob", "editor").await;
    let definition = json!({"name":"Recordings","description":"","read":"workspace","write":"members","scope":"own","fields":[{"id":"audio","label":"Audio","type":"audio","required":false}]});
    let own = api(
        &f,
        "POST",
        "/api/admin/sites/main/resources",
        Some(&owner),
        Some(definition.clone()),
        200,
    )
    .await;
    let own_id = own["id"].as_str().unwrap();
    let bytes=b"RIFF\x24\0\0\0WAVEfmt \x10\0\0\0\x01\0\x01\0\x44\xac\0\0\x88\x58\x01\0\x02\0\x10\0data\0\0\0\0";
    let mut payload=b"--audio-test\r\nContent-Disposition: form-data; name=\"file\"; filename=\"recording.wav\"\r\nContent-Type: audio/wav\r\n\r\n".to_vec();
    payload.extend_from_slice(bytes);
    payload.extend_from_slice(b"\r\n--audio-test--\r\n");
    let response = f
        .app
        .clone()
        .oneshot(
            Request::builder()
                .method("POST")
                .uri(format!("/api/admin/assets?site=main&resource={own_id}"))
                .header("cookie", &alice)
                .header("origin", ORIGIN)
                .header("content-type", "multipart/form-data; boundary=audio-test")
                .body(Body::from(payload))
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(response.status(), 200);
    let uploaded: Value =
        serde_json::from_slice(&to_bytes(response.into_body(), 2000).await.unwrap()).unwrap();
    assert_eq!(uploaded["mime"], "audio/wav");
    let url = uploaded["audioUrl"].as_str().unwrap();
    assert_eq!(
        raw(&f.app, "GET", url, Some(&alice), None, None, None)
            .await
            .0,
        200
    );
    api(&f, "GET", url, Some(&bob), None, 404).await;
    api(&f, "GET", url, None, None, 404).await;
    let mut shared = definition;
    shared["scope"] = json!("all");
    shared["read"] = json!("public");
    let shared = api(
        &f,
        "POST",
        "/api/admin/sites/main/resources",
        Some(&owner),
        Some(shared.clone()),
        200,
    )
    .await;
    let shared_id = shared["id"].as_str().unwrap();
    let record = json!({"title":"A recording","body":"","values":{"audio":url}});
    let endpoint = format!("/api/admin/sites/main/resources/{shared_id}/records");
    api(&f, "POST", &endpoint, Some(&bob), Some(record.clone()), 403).await;
    api(&f, "POST", &endpoint, Some(&alice), Some(record), 200).await;
    let saved = api(&f, "GET", "/api/admin/sites/main", Some(&owner), None, 200).await;
    let mut site = saved["draft"].clone();
    let mut block = site["pages"][0]["blocks"][0].clone();
    block["id"] = json!("recording-catalogue");
    block["kind"] = json!("records");
    block["settings"] = json!({"resourceId":shared_id,"recordView":"cards"});
    site["pages"][0]["blocks"]
        .as_array_mut()
        .unwrap()
        .push(block);
    api(
        &f,
        "PUT",
        "/api/admin/sites/main",
        Some(&owner),
        Some(json!({"revision":1,"definition":site})),
        200,
    )
    .await;
    api(
        &f,
        "POST",
        "/api/admin/sites/main/publish",
        Some(&owner),
        Some(json!({"revision":2})),
        200,
    )
    .await;
    let response = f
        .app
        .clone()
        .oneshot(
            Request::builder()
                .uri(url)
                .header("range", "bytes=0-11")
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(response.status(), 206);
    assert_eq!(response.headers()["content-type"], "audio/wav");
    assert_eq!(
        to_bytes(response.into_body(), 100).await.unwrap().as_ref(),
        &bytes[..12]
    );
    let mut private = shared.clone();
    private.as_object_mut().unwrap().remove("id");
    private.as_object_mut().unwrap().remove("siteId");
    private.as_object_mut().unwrap().remove("revision");
    private["read"] = json!("workspace");
    api(
        &f,
        "PUT",
        &format!("/api/admin/sites/main/resources/{shared_id}"),
        Some(&owner),
        Some(json!({"revision":1,"definition":private})),
        200,
    )
    .await;
    api(&f, "GET", url, None, None, 404).await;
    assert_eq!(
        raw(&f.app, "GET", url, Some(&alice), None, None, None)
            .await
            .0,
        200
    );
    f.close().await;
}

#[tokio::test]
async fn community_activity_is_scoped_revision_checked_and_personal() {
    let f = Fixture::new(false).await;
    let owner = f.login().await;
    let (alice, _) = collaborator(&f, &owner, "activity-alice", "viewer").await;
    let (bob, _) = collaborator(&f, &owner, "activity-bob", "viewer").await;
    let definition = json!({"name":"Community","description":"","read":"public","write":"members","scope":"all","fields":[{"id":"channel","label":"Channel","type":"select","required":false,"options":["General","Help"]},{"id":"position","label":"Position","type":"number","required":false}],"features":["discussion","answers","voting","tracking","rsvp","annotations"]});
    let source = api(
        &f,
        "POST",
        "/api/admin/sites/main/resources",
        Some(&owner),
        Some(definition.clone()),
        200,
    )
    .await;
    let id = source["id"].as_str().unwrap();
    let records = format!("/api/admin/sites/main/resources/{id}/records");
    let row=api(&f,"POST",&records,Some(&alice),Some(json!({"title":"Question","body":"A passage worth discussing.","values":{"channel":"Help","position":2}})),200).await;
    let other=api(&f,"POST",&records,Some(&bob),Some(json!({"title":"Another entry","body":"Other words","values":{"channel":"General","position":1}})),200).await;
    let rid = row["id"].as_str().unwrap();
    let root = format!("{records}/{rid}");
    let read = format!("/api/sites/main/resources/{id}/records/{rid}/activity");
    api(&f, "GET", &read, None, None, 401).await;
    api(&f,"PUT",&(root.clone()+"/state"),None,Some(json!({"revision":0,"saved":true,"status":"planned","progress":2,"rating":8.5,"vote":1,"rsvp":true,"notes":"Private personal context"})),401).await;
    let state = json!({"revision":0,"saved":true,"status":"planned","progress":2,"rating":8.5,"vote":1,"rsvp":true,"notes":"Private personal context"});
    api(
        &f,
        "PUT",
        &(root.clone() + "/state"),
        Some(&alice),
        Some(state.clone()),
        200,
    )
    .await;
    api(
        &f,
        "PUT",
        &(root.clone() + "/state"),
        Some(&alice),
        Some(state.clone()),
        409,
    )
    .await;
    let bob_data = api(&f, "GET", &read, Some(&bob), None, 200).await;
    assert_eq!(bob_data["personal"]["saved"], false);
    assert_eq!(bob_data["personal"]["notes"], "");
    assert_eq!(bob_data["personal"]["rating"], Value::Null);
    assert_eq!(bob_data["averageRating"], 8.5);
    assert_eq!(bob_data["attendees"], 1);
    assert_eq!(bob_data["votes"], 1);
    let filtered = format!("/api/sites/main/resources/{id}?personal=saved");
    assert_eq!(
        api(&f, "GET", &filtered, Some(&alice), None, 200).await["total"],
        1
    );
    assert_eq!(
        api(&f, "GET", &filtered, Some(&bob), None, 200).await["total"],
        0
    );
    let list = format!("/api/sites/main/resources/{id}");
    assert_eq!(
        api(
            &f,
            "GET",
            &(list.clone() + "?field=channel&choice=Help"),
            Some(&bob),
            None,
            200
        )
        .await["total"],
        1
    );
    api(
        &f,
        "GET",
        &(list.clone() + "?field=channel&choice=Invalid"),
        Some(&bob),
        None,
        400,
    )
    .await;
    let sorted = api(
        &f,
        "GET",
        &(list.clone() + "?sort=field-asc&order=position"),
        Some(&bob),
        None,
        200,
    )
    .await;
    assert_eq!(sorted["records"][0]["id"], other["id"]);
    api(
        &f,
        "GET",
        &(list.clone() + "?sort=field-asc&order=channel"),
        Some(&bob),
        None,
        400,
    )
    .await;
    let comment = api(
        &f,
        "POST",
        &(root.clone() + "/comments"),
        Some(&bob),
        Some(json!({"body":"An answer","quote":"passage worth","parentId":null,"anchor":{"source":"body","start":2,"exact":"passage worth","prefix":"A ","suffix":" discussing."}})),
        200,
    )
    .await;
    let cid = comment["id"].as_str().unwrap();
    let anchored = api(&f, "GET", &read, Some(&bob), None, 200).await;
    assert_eq!(anchored["comments"][0]["anchor"]["start"], 2);
    api(&f,"POST",&(root.clone()+"/comments"),Some(&bob),Some(json!({"body":"Stale selection","quote":"passage worth","anchor":{"source":"body","start":0,"exact":"passage worth","prefix":"","suffix":" discussing."}})),400).await;

    api(
        &f,
        "POST",
        &format!("{records}/{}/comments", other["id"].as_str().unwrap()),
        Some(&alice),
        Some(json!({"body":"Cross-record reply","parentId":cid})),
        404,
    )
    .await;
    api(
        &f,
        "POST",
        &(root.clone() + "/comments"),
        Some(&alice),
        Some(json!({"body":"Invalid annotation","quote":"not in this body"})),
        400,
    )
    .await;
    let reply = api(
        &f,
        "POST",
        &(root.clone() + "/comments"),
        Some(&alice),
        Some(json!({"body":"A reply","parentId":cid})),
        200,
    )
    .await;
    api(
        &f,
        "PUT",
        &format!("{root}/comments/{cid}/vote"),
        Some(&alice),
        Some(json!({"vote":1})),
        200,
    )
    .await;
    api(
        &f,
        "PUT",
        &format!("{root}/comments/{cid}/vote"),
        Some(&alice),
        Some(json!({"vote":1})),
        200,
    )
    .await;
    let data = api(&f, "GET", &read, Some(&alice), None, 200).await;
    assert_eq!(data["comments"][0]["votes"], 1);
    assert_eq!(data["comments"][1]["parentId"], comment["id"]);
    api(
        &f,
        "PUT",
        &(root.clone() + "/discussion"),
        Some(&bob),
        Some(json!({"revision":1,"closed":false,"acceptedCommentId":cid})),
        403,
    )
    .await;
    api(
        &f,
        "PUT",
        &(root.clone() + "/discussion"),
        Some(&alice),
        Some(json!({"revision":1,"closed":true,"acceptedCommentId":cid})),
        200,
    )
    .await;

    let mut without_answers = definition.clone();
    without_answers["features"] =
        json!(["discussion", "voting", "tracking", "rsvp", "annotations"]);
    api(
        &f,
        "PUT",
        &format!("/api/admin/sites/main/resources/{id}"),
        Some(&owner),
        Some(json!({"revision":1,"definition":without_answers})),
        200,
    )
    .await;
    api(
        &f,
        "PUT",
        &(root.clone() + "/discussion"),
        Some(&alice),
        Some(json!({"revision":2,"closed":true,"acceptedCommentId":null})),
        200,
    )
    .await;
    api(
        &f,
        "PUT",
        &format!("/api/admin/sites/main/resources/{id}"),
        Some(&owner),
        Some(json!({"revision":2,"definition":definition})),
        200,
    )
    .await;
    assert_eq!(
        api(&f, "GET", &read, Some(&alice), None, 200).await["acceptedCommentId"],
        comment["id"]
    );
    api(
        &f,
        "PUT",
        &(root.clone() + "/discussion"),
        Some(&alice),
        Some(json!({"revision":1,"closed":false,"acceptedCommentId":null})),
        409,
    )
    .await;
    api(
        &f,
        "POST",
        &(root.clone() + "/comments"),
        Some(&bob),
        Some(json!({"body":"Closed thread"})),
        409,
    )
    .await;
    api(
        &f,
        "DELETE",
        &format!(
            "{root}/comments/{}?revision=1",
            reply["id"].as_str().unwrap()
        ),
        Some(&bob),
        None,
        403,
    )
    .await;
    api(
        &f,
        "DELETE",
        &format!("{root}/comments/{cid}?revision=1"),
        Some(&bob),
        None,
        200,
    )
    .await;
    let deleted = api(&f, "GET", &read, Some(&alice), None, 200).await;
    assert_eq!(deleted["acceptedCommentId"], Value::Null);
    assert_eq!(deleted["comments"][0]["body"], "");
    assert_eq!(deleted["comments"][0]["quote"], Value::Null);
    assert_eq!(deleted["comments"][1]["body"], "A reply");
    let saved = api(&f, "GET", "/api/admin/sites/main", Some(&owner), None, 200).await;
    let mut site = saved["draft"].clone();
    let mut block = site["pages"][0]["blocks"][0].clone();
    block["id"] = json!("community-view");
    block["kind"] = json!("records");
    block["settings"] = json!({"resourceId":id,"recordView":"feed"});
    site["pages"][0]["blocks"]
        .as_array_mut()
        .unwrap()
        .push(block);
    api(
        &f,
        "PUT",
        "/api/admin/sites/main",
        Some(&owner),
        Some(json!({"revision":saved["revision"],"definition":site})),
        200,
    )
    .await;
    api(
        &f,
        "POST",
        "/api/admin/sites/main/publish",
        Some(&owner),
        Some(json!({"revision":saved["revision"].as_i64().unwrap()+1})),
        200,
    )
    .await;
    let public = api(&f, "GET", &read, None, None, 200).await;
    assert_eq!(public["personal"]["status"], "");
    assert_eq!(public["personal"]["notes"], "");
    assert_eq!(public["personal"]["saved"], false);
    assert_eq!(public["attendees"], 1);
    api(&f, "GET", &filtered, None, None, 401).await;
    let mut disabled = definition.clone();
    disabled["features"] = json!([]);
    api(
        &f,
        "PUT",
        &format!("/api/admin/sites/main/resources/{id}"),
        Some(&owner),
        Some(json!({"revision":3,"definition":disabled})),
        200,
    )
    .await;
    let off = api(&f, "GET", &read, None, None, 200).await;
    assert_eq!(off["total"], 0);
    assert_eq!(off["votes"], 0);
    assert_eq!(off["ratingCount"], 0);
    api(&f,"PUT",&(root.clone()+"/state"),Some(&alice),Some(json!({"revision":1,"saved":false,"status":"","progress":0,"rating":null,"vote":0,"rsvp":false})),400).await;
    let mut private = definition.clone();
    private["scope"] = json!("own");
    private["read"] = json!("workspace");
    api(
        &f,
        "PUT",
        &format!("/api/admin/sites/main/resources/{id}"),
        Some(&owner),
        Some(json!({"revision":4,"definition":private})),
        200,
    )
    .await;
    api(&f, "GET", &read, Some(&bob), None, 404).await;
    api(&f, "GET", &read, None, None, 401).await;
    api(&f, "GET", &read, Some(&alice), None, 200).await;
    api(
        &f,
        "PUT",
        &root,
        Some(&bob),
        Some(json!({"revision":1,"record":{"title":"Intrusion","body":"","values":{}}})),
        403,
    )
    .await;
    let (csrf_status, _, raw) = raw(
        &f.app,
        "POST",
        &(root + "/comments"),
        Some(&alice),
        Some("https://other.test"),
        Some(json!({"body":"CSRF"})),
        None,
    )
    .await;
    assert!(!raw.is_empty());
    assert_eq!(csrf_status, StatusCode::FORBIDDEN);
    f.close().await;
}

#[tokio::test]
async fn blog_kits_and_relative_indexes_are_atomic_and_revision_checked() {
    let f = Fixture::new(false).await;
    let owner = f.login().await;
    let (viewer, _) = collaborator(&f, &owner, "rank-viewer", "viewer").await;
    let kit: Value =
        serde_json::from_str(include_str!("../../tests/fixtures/blog-kit.json")).unwrap();
    api(
        &f,
        "POST",
        "/api/admin/site-kits",
        Some(&viewer),
        Some(kit.clone()),
        403,
    )
    .await;
    let mut invalid = kit.clone();
    invalid["site"]["id"] = json!("invalid-blog-kit");
    invalid["resources"][0]["definition"]["scope"] = json!("own");
    api(
        &f,
        "POST",
        "/api/admin/site-kits",
        Some(&owner),
        Some(invalid),
        400,
    )
    .await;
    api(
        &f,
        "GET",
        "/api/admin/sites/invalid-blog-kit",
        Some(&owner),
        None,
        404,
    )
    .await;
    let saved = api(
        &f,
        "POST",
        "/api/admin/site-kits",
        Some(&owner),
        Some(kit.clone()),
        200,
    )
    .await;
    api(
        &f,
        "POST",
        "/api/admin/site-kits",
        Some(&owner),
        Some(kit.clone()),
        409,
    )
    .await;
    assert_eq!(saved["draft"]["pages"].as_array().unwrap().len(), 8);
    api(
        &f,
        "PUT",
        "/api/admin/sites/blog-kit-fixture/sharing",
        Some(&owner),
        Some(json!({"username":"rank-viewer","role":"viewer"})),
        200,
    )
    .await;
    let resources = api(
        &f,
        "GET",
        "/api/admin/sites/blog-kit-fixture/resources",
        Some(&owner),
        None,
        200,
    )
    .await;
    assert_eq!(resources["resources"].as_array().unwrap().len(), 7);
    let source = kit["resources"][0]["id"].as_str().unwrap();
    let list = format!("/api/sites/blog-kit-fixture/resources/{source}");
    let index = format!("{list}/ranking");
    let write = format!("/api/admin/sites/blog-kit-fixture/resources/{source}");
    let mut ids = vec![];
    for title in ["First", "Last", "Middle"] {
        let row = api(
            &f,
            "POST",
            &(write.clone() + "/records"),
            Some(&owner),
            Some(json!({"title":title,"body":"Review","values":{}})),
            200,
        )
        .await;
        ids.push(row["id"].clone());
    }
    api(&f, "GET", &index, None, None, 401).await;
    let initial = api(&f, "GET", &index, Some(&owner), None, 200).await;
    let rev = initial["revision"].as_i64().unwrap();
    api(
        &f,
        "PUT",
        &(write.clone() + "/ranking"),
        Some(&viewer),
        Some(json!({"revision":rev,"record":ids[0],"above":null,"below":null,"closeness":50})),
        403,
    )
    .await;
    api(
        &f,
        "PUT",
        &(write.clone() + "/ranking"),
        Some(&owner),
        Some(json!({"revision":rev,"record":ids[0],"above":null,"below":null,"closeness":50})),
        200,
    )
    .await;
    assert_eq!(
        api(&f, "GET", &index, Some(&owner), None, 200).await["ranked"][0]["score"],
        2.5
    );
    api(
        &f,
        "PUT",
        &(write.clone() + "/ranking"),
        Some(&owner),
        Some(json!({"revision":rev+1,"record":ids[1],"above":ids[0],"below":null,"closeness":50})),
        200,
    )
    .await;
    api(
        &f,
        "PUT",
        &(write.clone() + "/ranking"),
        Some(&owner),
        Some(
            json!({"revision":rev+2,"record":ids[2],"above":ids[0],"below":ids[1],"closeness":25}),
        ),
        200,
    )
    .await;
    let ranked = api(&f, "GET", &index, Some(&owner), None, 200).await;
    assert_eq!(ranked["ranked"][1]["id"], ids[2]);
    assert_eq!(ranked["ranked"][1]["score"], 3.75);
    let rows = api(&f, "GET", &list, Some(&owner), None, 200).await;
    assert_eq!(rows["records"][0]["id"], ids[0]);
    assert_eq!(rows["records"][1]["rankingRating"], 3.75);
    let discovered = api(
        &f,
        "GET",
        &format!(
            "/api/explore?record={}",
            rows["records"][1]["id"].as_str().unwrap()
        ),
        Some(&owner),
        None,
        200,
    )
    .await;
    assert_eq!(discovered["results"][0]["record"]["rankingRating"], 3.75);
    api(
        &f,
        "PUT",
        &(write.clone() + "/ranking"),
        Some(&owner),
        Some(json!({"revision":rev+2,"record":ids[2],"above":null,"below":ids[0],"closeness":50})),
        409,
    )
    .await;
    api(
        &f,
        "PUT",
        &(write.clone() + "/ranking"),
        Some(&owner),
        Some(
            json!({"revision":rev+3,"record":ids[2],"above":ids[1],"below":ids[0],"closeness":50}),
        ),
        400,
    )
    .await;
    api(
        &f,
        "PUT",
        &(write.clone() + "/ranking"),
        Some(&owner),
        Some(json!({"revision":rev+3,"record":ids[2],"above":null,"below":ids[0],"closeness":50})),
        200,
    )
    .await;
    let changed = api(&f, "GET", &index, Some(&owner), None, 200).await;
    assert_eq!(changed["ranked"][0]["id"], ids[2]);
    assert_eq!(changed["ranked"][0]["score"], 5.0);
    assert!(changed["ranked"][1]["score"].as_f64().unwrap() < 5.0);

    let mut lower = ids[0].clone();
    let mut latest = Value::Null;
    for title in ["Nearly top", "Even closer"] {
        let added = api(
            &f,
            "POST",
            &(write.clone() + "/records"),
            Some(&owner),
            Some(json!({"title":title,"body":"Review","values":{}})),
            200,
        )
        .await;
        let snapshot = api(&f, "GET", &index, Some(&owner), None, 200).await;
        api(&f,"PUT",&(write.clone()+"/ranking"),Some(&owner),Some(json!({"revision":snapshot["revision"],"record":added["id"],"above":ids[2],"below":lower,"closeness":1})),200).await;
        lower = added["id"].clone();
        latest = lower.clone();
    }
    let precise = api(&f, "GET", &list, Some(&owner), None, 200).await;
    assert_eq!(precise["records"][0]["id"], ids[2]);
    assert_eq!(precise["records"][1]["id"], latest);
    assert_eq!(
        precise["records"][0]["rankingRating"],
        precise["records"][1]["rankingRating"]
    );
    api(
        &f,
        "POST",
        "/api/admin/sites/blog-kit-fixture/publish",
        Some(&owner),
        Some(json!({"revision":1})),
        200,
    )
    .await;
    api(
        &f,
        "PUT",
        "/api/admin/sites/blog-kit-fixture/sharing",
        Some(&owner),
        Some(json!({"visibility":"public"})),
        200,
    )
    .await;
    assert_eq!(
        api(&f, "GET", &index, None, None, 200).await["canRank"],
        false
    );
    // Link access permits scoped discovery. Global browsing cannot enumerate
    // the records of someone else's link-shared documents.
    let record_search = format!("/api/explore?record={}", ids[0].as_str().unwrap());
    let scoped_search = format!("{record_search}&site=blog-kit-fixture");
    assert!(
        api(&f, "GET", &record_search, None, None, 200).await["results"]
            .as_array()
            .unwrap()
            .is_empty()
    );
    assert_eq!(
        api(&f, "GET", &scoped_search, None, None, 200).await["results"][0]["id"],
        ids[0]
    );
    assert_eq!(
        api(&f, "GET", &record_search, Some(&viewer), None, 200).await["results"][0]["id"],
        ids[0]
    );
    let music = kit["resources"][4]["id"].as_str().unwrap();
    let musicwrite = format!("/api/admin/sites/blog-kit-fixture/resources/{music}/records");
    let song = api(
        &f,
        "POST",
        &musicwrite,
        Some(&owner),
        Some(
            json!({"title":"A song","body":"Review","values":{"lyrics":"Words worth annotating"}}),
        ),
        200,
    )
    .await;
    let songid = song["id"].as_str().unwrap();
    api(
        &f,
        "POST",
        &format!("{musicwrite}/{songid}/comments"),
        Some(&viewer),
        Some(json!({"body":"A musical detail","quote":"worth annotating","timestampMs":12500})),
        200,
    )
    .await;
    let activity = api(
        &f,
        "GET",
        &format!("/api/sites/blog-kit-fixture/resources/{music}/records/{songid}/activity"),
        Some(&viewer),
        None,
        200,
    )
    .await;
    assert_eq!(activity["comments"][0]["timestampMs"], 12500);
    api(
        &f,
        "POST",
        &format!("{musicwrite}/{songid}/comments"),
        Some(&viewer),
        Some(json!({"body":"Invalid","timestampMs":-1})),
        400,
    )
    .await;
    let diary = kit["resources"][5]["id"].as_str().unwrap();
    api(&f,"POST",&format!("/api/admin/sites/blog-kit-fixture/resources/{diary}/records"),Some(&owner),Some(json!({"title":"Private day","body":"Not a public entry","values":{"date":"2026-12-01"}})),200).await;
    let diary_read = format!("/api/sites/blog-kit-fixture/resources/{diary}");
    api(&f, "GET", &diary_read, None, None, 401).await;
    assert_eq!(
        api(&f, "GET", &diary_read, Some(&viewer), None, 200).await["total"],
        0
    );
    f.close().await;
}

#[tokio::test]
async fn game_economy_is_authoritative_revisioned_isolated_and_server_timed() {
    let f = Fixture::new(false).await;
    let owner = f.login().await;
    let (alice, _) = collaborator(&f, &owner, "game-alice", "editor").await;
    let (bob, _) = collaborator(&f, &owner, "game-bob", "editor").await;
    let (viewer, _) = collaborator(&f, &owner, "game-viewer", "viewer").await;
    let cases: Value =
        serde_json::from_str(include_str!("../../tests/fixtures/game-cases.json")).unwrap();
    let mut game = cases[0]["definition"].clone();
    for r in game["resources"].as_array_mut().unwrap() {
        r["perHour"] = json!(0);
    }
    let definition = json!({"name":"Test world","description":"","scope":"all","read":"public","write":"members","fields":[],"game":game});
    let source = api(
        &f,
        "POST",
        "/api/admin/sites/main/resources",
        Some(&owner),
        Some(definition.clone()),
        200,
    )
    .await;
    let id = source["id"].as_str().unwrap();
    let route = format!("/api/admin/sites/main/resources/{id}/game");
    let read = format!("/api/sites/main/resources/{id}/game");
    api(&f, "GET", &read, None, None, 401).await;
    api(
        &f,
        "POST",
        &route,
        Some(&viewer),
        Some(json!({"revision":0,"sourceRevision":1,"operation":"join"})),
        403,
    )
    .await;
    api(
        &f,
        "POST",
        &route,
        None,
        Some(json!({"revision":0,"sourceRevision":1,"operation":"join"})),
        401,
    )
    .await;
    let mut p = api(
        &f,
        "POST",
        &route,
        Some(&alice),
        Some(json!({"revision":0,"sourceRevision":1,"operation":"join"})),
        200,
    )
    .await;
    assert_eq!(p["player"]["balances"]["gold"], 120);
    api(
        &f,
        "POST",
        &route,
        Some(&alice),
        Some(json!({"revision":0,"sourceRevision":1,"operation":"join"})),
        409,
    )
    .await;
    api(
        &f,
        "POST",
        &route,
        Some(&alice),
        Some(json!({"revision":1,"sourceRevision":1,"operation":"start","actionId":"outpost"})),
        400,
    )
    .await;
    api(&f,"POST",&route,Some(&alice),Some(json!({"revision":1,"sourceRevision":1,"operation":"start","actionId":"recruit","balances":{"gold":999}})),422).await;
    let denied = raw(
        &f.app,
        "POST",
        &route,
        Some(&alice),
        Some("https://other.invalid"),
        Some(json!({"revision":1,"sourceRevision":1,"operation":"start","actionId":"recruit"})),
        None,
    )
    .await;
    assert_eq!(denied.0, 403);
    p = api(
        &f,
        "POST",
        &route,
        Some(&alice),
        Some(json!({"revision":1,"sourceRevision":1,"operation":"start","actionId":"recruit"})),
        200,
    )
    .await;
    assert_eq!(p["player"]["balances"]["gold"], 110);
    assert_eq!(p["player"]["balances"]["troops"], 0);
    let ends = p["player"]["pending"]["endsAt"].as_i64().unwrap();
    assert!((14000..=16000).contains(&(ends - p["serverTime"].as_i64().unwrap())));
    api(
        &f,
        "POST",
        &route,
        Some(&alice),
        Some(json!({"revision":2,"sourceRevision":1,"operation":"start","actionId":"scout"})),
        400,
    )
    .await;
    api(
        &f,
        "POST",
        &route,
        Some(&alice),
        Some(json!({"revision":2,"sourceRevision":1,"operation":"sync","now":ends+1000})),
        422,
    )
    .await;
    // Fast-forward only the fixture's persisted deadline. Clients have no clock/finish field.
    sqlx::query("UPDATE app_game_players SET state=jsonb_set(state,'{pending,endsAt}',to_jsonb((extract(epoch FROM now())*1000)::bigint-1)) WHERE resource_id=$1").bind(Uuid::parse_str(id).unwrap()).execute(&f.state.pool).await.unwrap();
    p = api(
        &f,
        "POST",
        &route,
        Some(&alice),
        Some(json!({"revision":2,"sourceRevision":1,"operation":"sync"})),
        200,
    )
    .await;
    assert_eq!(p["player"]["balances"]["troops"], 5);
    assert!(p["player"]["pending"].is_null());
    assert_eq!(p["player"]["completed"]["recruit"], 1);
    p = api(
        &f,
        "POST",
        &route,
        Some(&alice),
        Some(json!({"revision":3,"sourceRevision":1,"operation":"sync"})),
        200,
    )
    .await;
    assert_eq!(p["player"]["balances"]["troops"], 5);
    let bobp = api(
        &f,
        "POST",
        &route,
        Some(&bob),
        Some(json!({"revision":0,"sourceRevision":1,"operation":"join"})),
        200,
    )
    .await;
    assert_eq!(bobp["player"]["balances"]["gold"], 120);
    assert_eq!(bobp["player"]["balances"]["troops"], 0);
    p = api(
        &f,
        "POST",
        &route,
        Some(&alice),
        Some(json!({"revision":4,"sourceRevision":1,"operation":"start","actionId":"scout"})),
        200,
    )
    .await;
    let food = p["player"]["balances"]["food"].clone();
    p = api(
        &f,
        "POST",
        &route,
        Some(&alice),
        Some(json!({"revision":5,"sourceRevision":1,"operation":"cancel"})),
        200,
    )
    .await;
    assert_eq!(p["player"]["balances"]["food"], food);
    assert!(p["player"]["pending"].is_null());
    let command = json!({"revision":6,"sourceRevision":1,"operation":"start","actionId":"trade"});
    let (left, right) = tokio::join!(
        raw(
            &f.app,
            "POST",
            &route,
            Some(&alice),
            Some(ORIGIN),
            Some(command.clone()),
            None
        ),
        raw(
            &f.app,
            "POST",
            &route,
            Some(&alice),
            Some(ORIGIN),
            Some(command),
            None
        )
    );
    let mut statuses = [left.0.as_u16(), right.0.as_u16()];
    statuses.sort();
    assert_eq!(statuses, [200, 409]);
    let after = api(&f, "GET", &read, Some(&alice), None, 200).await;
    assert_eq!(after["player"]["balances"]["gold"], 120);
    let mut changed = definition.clone();
    changed["game"]["name"] = json!("Different rules");
    api(
        &f,
        "PUT",
        &format!("/api/admin/sites/main/resources/{id}"),
        Some(&owner),
        Some(json!({"revision":1,"definition":changed})),
        400,
    )
    .await;
    let mut site = api(&f, "GET", "/api/admin/sites/main", Some(&owner), None, 200).await;
    site["draft"]["pages"][0]["blocks"].as_array_mut().unwrap().push(json!({"id":"world","kind":"game","title":"World","text":"","href":"","imageUrl":null,"collectionId":"","feature":"journal","layout":"grid","settings":{"resourceId":id,"gamePart":"status"},"children":[]}));
    let site = api(
        &f,
        "PUT",
        "/api/admin/sites/main",
        Some(&owner),
        Some(json!({"revision":site["revision"],"definition":site["draft"]})),
        200,
    )
    .await;
    api(
        &f,
        "POST",
        "/api/admin/sites/main/publish",
        Some(&owner),
        Some(json!({"revision":site["revision"]})),
        200,
    )
    .await;
    let public = api(&f, "GET", &read, None, None, 200).await;
    assert!(public["player"].is_null());
    assert_eq!(public["canPlay"], false);
    assert_eq!(public["leaderboard"].as_array().unwrap().len(), 2);
    f.close().await;
}

#[tokio::test]
async fn private_example_kit_and_project_files_preserve_contracts_and_atomicity() {
    let f = Fixture::new(false).await;
    let owner = f.login().await;
    let mut kit: Value =
        serde_json::from_str(include_str!("../../tests/fixtures/private-examples.json")).unwrap();
    let saved = api(
        &f,
        "POST",
        "/api/admin/site-kits",
        Some(&owner),
        Some(kit.clone()),
        200,
    )
    .await;
    assert_eq!(saved["draft"]["pages"].as_array().unwrap().len(), 18);
    let site = "test-example-kit";
    let source = kit["resources"]
        .as_array()
        .unwrap()
        .iter()
        .find(|r| r["definition"]["project"] == true)
        .unwrap();
    let id = source["id"].as_str().unwrap();
    let files = format!("/api/sites/{site}/resources/{id}/files");
    let admin = format!("/api/admin/sites/{site}/resources/{id}");
    let page = api(&f, "GET", &files, Some(&owner), None, 200).await;
    assert_eq!(page["total"], 3);
    let file = page["records"][0].clone();
    api(&f, "GET", &files, None, None, 401).await;
    let (viewer, _) = collaborator(&f, &owner, "project-viewer", "viewer").await;
    api(&f, "GET", &files, Some(&viewer), None, 404).await;
    api(
        &f,
        "PUT",
        "/api/admin/sites/test-example-kit/sharing",
        Some(&owner),
        Some(json!({"username":"project-viewer","role":"viewer"})),
        200,
    )
    .await;
    let read = api(&f, "GET", &files, Some(&viewer), None, 200).await;
    assert_eq!(read["canCreate"], false);
    assert_eq!(read["records"][0]["canEdit"], false);
    let mut input = json!({"title":file["title"],"body":"new writing","values":file["values"]});
    api(
        &f,
        "POST",
        &format!("{admin}/records"),
        Some(&viewer),
        Some(input.clone()),
        403,
    )
    .await;
    api(
        &f,
        "POST",
        &format!("{admin}/records"),
        Some(&owner),
        Some(input.clone()),
        409,
    )
    .await;
    input["title"] = json!("escape.txt");
    input["values"]["path"] = json!("../escape.txt");
    api(
        &f,
        "POST",
        &format!("{admin}/records"),
        Some(&owner),
        Some(input.clone()),
        400,
    )
    .await;
    input["values"]["path"] = json!("src");
    input["title"] = json!("src");
    api(
        &f,
        "POST",
        &format!("{admin}/records"),
        Some(&owner),
        Some(input.clone()),
        409,
    )
    .await;
    input = json!({"title":file["title"],"body":"new writing","values":file["values"]});
    let update = json!({"revision":file["revision"],"record":input});
    let route = format!("{admin}/records/{}", file["id"].as_str().unwrap());
    api(&f, "PUT", &route, Some(&owner), Some(update.clone()), 200).await;
    api(&f, "PUT", &route, Some(&owner), Some(update), 409).await;
    let mut last = Vec::new();
    for range in [0..100, 100..197] {
        let records = range
            .map(|n| {
                let path = format!("capacity-{n}.txt");
                json!({"title":path,"body":"sample","values":{"path":path,"syntax":"text"}})
            })
            .collect::<Vec<_>>();
        api(
            &f,
            "POST",
            &format!("{admin}/import"),
            Some(&owner),
            Some(json!({"records":records})),
            200,
        )
        .await;
        last = records;
    }
    let unchanged = api(
        &f,
        "POST",
        &format!("{admin}/import"),
        Some(&owner),
        Some(json!({"records":last})),
        200,
    )
    .await;
    assert_eq!(unchanged["created"], 0);
    api(&f,"POST",&format!("{admin}/records"),Some(&owner),Some(json!({"title":"overflow.txt","body":"","values":{"path":"overflow.txt","syntax":"text"}})),400).await;
    let mut public = source["definition"].clone();
    public["read"] = json!("public");
    api(
        &f,
        "PUT",
        &admin,
        Some(&owner),
        Some(json!({"revision":1,"definition":public})),
        400,
    )
    .await;
    api(
        &f,
        "POST",
        &format!("/api/admin/sites/{site}/publish"),
        Some(&owner),
        Some(json!({"revision":1})),
        200,
    )
    .await;
    for r in kit["resources"].as_array().unwrap() {
        api(
            &f,
            "GET",
            &format!("/api/sites/{site}/resources/{}", r["id"].as_str().unwrap()),
            None,
            None,
            401,
        )
        .await;
    }
    kit["site"]["id"] = json!("broken-example-kit");
    for r in kit["resources"].as_array_mut().unwrap() {
        if r["definition"]["name"] == "Recipe blog" {
            r["records"][0]["values"]["ingredients"] = json!([]);
        }
    }
    // Fresh identities are needed to test record validation rather than primary-key conflicts.
    let old = kit["resources"]
        .as_array()
        .unwrap()
        .iter()
        .map(|r| r["id"].as_str().unwrap().to_string())
        .collect::<Vec<_>>();
    let mut text = serde_json::to_string(&kit).unwrap();
    for id in old {
        text = text.replace(&id, &Uuid::new_v4().to_string());
    }
    api(
        &f,
        "POST",
        "/api/admin/site-kits",
        Some(&owner),
        Some(serde_json::from_str(&text).unwrap()),
        400,
    )
    .await;
    api(
        &f,
        "GET",
        "/api/admin/sites/broken-example-kit",
        Some(&owner),
        None,
        404,
    )
    .await;
    let rows: i64 =
        sqlx::query_scalar("SELECT count(*) FROM app_resources WHERE site_id='broken-example-kit'")
            .fetch_one(&f.state.pool)
            .await
            .unwrap();
    assert_eq!(rows, 0);
    f.close().await;
}

#[tokio::test]
async fn editorial_drafts_keep_live_records_media_and_history_isolated_until_publication() {
    let f = Fixture::new(false).await;
    let owner = f.login().await;
    let (reader, _) = collaborator(&f, &owner, "draft-reader", "viewer").await;
    let source=api(&f,"POST","/api/admin/sites/main/resources",Some(&owner),Some(json!({"name":"Editorial","description":"","read":"workspace","write":"editors","scope":"all","fields":[],"features":["discussion"]})),200).await;
    let resource = source["id"].as_str().unwrap();
    let base = format!("/api/admin/sites/main/resources/{resource}");
    let mut draft = api(
        &f,
        "POST",
        &(base.clone() + "/drafts"),
        Some(&owner),
        Some(json!({"record":{"title":"A private draft","body":"Unpublished words","values":{}}})),
        200,
    )
    .await;
    let mut incompatible = source.clone();
    api(
        &f,
        "GET",
        "/api/admin/sites/main/publication-review",
        None,
        None,
        401,
    )
    .await;
    let review = api(
        &f,
        "GET",
        "/api/admin/sites/main/publication-review",
        Some(&owner),
        None,
        200,
    )
    .await;
    let section = review["sections"]
        .as_array()
        .unwrap()
        .iter()
        .find(|v| v["resource"]["id"] == resource)
        .unwrap();
    assert_eq!(section["pendingDrafts"], 1);
    assert_eq!(section["publicEligible"], false);
    assert_eq!(section["liveEntries"], 0);
    assert!(!review.to_string().contains("Unpublished words"));
    let reader_review = api(
        &f,
        "GET",
        "/api/admin/sites/main/publication-review",
        Some(&reader),
        None,
        200,
    )
    .await;
    let reader_section = reader_review["sections"]
        .as_array()
        .unwrap()
        .iter()
        .find(|v| v["resource"]["id"] == resource)
        .unwrap();
    assert_eq!(reader_section["pendingDrafts"], 0);
    incompatible.as_object_mut().unwrap().remove("id");
    incompatible.as_object_mut().unwrap().remove("siteId");
    incompatible.as_object_mut().unwrap().remove("revision");
    incompatible["fields"] =
        json!([{"id":"required-new","label":"New required field","type":"text","required":true}]);
    api(
        &f,
        "PUT",
        &base,
        Some(&owner),
        Some(json!({"revision":1,"definition":incompatible})),
        400,
    )
    .await;
    let id = draft["id"].as_str().unwrap().to_string();
    let path = format!("{base}/drafts/{id}");
    assert_eq!(
        api(
            &f,
            "GET",
            &format!("/api/sites/main/resources/{resource}"),
            Some(&reader),
            None,
            200
        )
        .await["total"],
        0
    );
    api(
        &f,
        "GET",
        &(base.clone() + "/drafts"),
        Some(&reader),
        None,
        403,
    )
    .await;
    api(
        &f,
        "POST",
        &(path.clone() + "/publish"),
        Some(&owner),
        Some(json!({"revision":draft["revision"]})),
        200,
    )
    .await;
    let published = api(
        &f,
        "GET",
        &format!("/api/sites/main/resources/{resource}"),
        Some(&reader),
        None,
        200,
    )
    .await["records"][0]
        .clone();
    assert_eq!(published["body"], "Unpublished words");
    draft=api(&f,"POST",&(base.clone()+"/drafts"),Some(&owner),Some(json!({"recordId":id,"baseRevision":1,"record":{"title":"Edited title","body":"Still private","values":{}}})),200).await;
    assert_eq!(
        api(
            &f,
            "GET",
            &format!("/api/sites/main/resources/{resource}"),
            Some(&reader),
            None,
            200
        )
        .await["records"][0]["body"],
        "Unpublished words"
    );
    api(&f,"POST",&(base.clone()+"/drafts"),Some(&owner),Some(json!({"recordId":id,"baseRevision":1,"record":{"title":"Overwrite attempt","body":"","values":{}}})),409).await;
    // A concurrent live edit prevents a stale draft replacing it.
    api(&f,"PUT",&format!("{base}/records/{id}"),Some(&owner),Some(json!({"revision":1,"record":{"title":"Live edit","body":"Newer live writing","values":{}}})),200).await;
    api(
        &f,
        "POST",
        &(path.clone() + "/publish"),
        Some(&owner),
        Some(json!({"revision":draft["revision"]})),
        409,
    )
    .await;
    api(
        &f,
        "DELETE",
        &format!("{path}?revision=1"),
        Some(&owner),
        None,
        204,
    )
    .await;
    let history = api(
        &f,
        "GET",
        &format!("{base}/records/{id}/history"),
        Some(&owner),
        None,
        200,
    )
    .await;
    assert_eq!(history["versions"].as_array().unwrap().len(), 2);
    api(
        &f,
        "POST",
        &format!("{base}/records/{id}/restore"),
        Some(&owner),
        Some(json!({"revision":2,"fromRevision":1})),
        200,
    )
    .await;
    api(
        &f,
        "POST",
        &(path.clone() + "/publish"),
        Some(&owner),
        Some(
            json!({"revision":1,"at":(chrono::Utc::now()+chrono::Duration::hours(1)).to_rfc3339()}),
        ),
        200,
    )
    .await;
    sqlx::query("UPDATE content_drafts SET publish_at=now()-interval '1 second' WHERE id=$1")
        .bind(Uuid::parse_str(&id).unwrap())
        .execute(&f.state.pool)
        .await
        .unwrap();
    in_between_api::drafts::settle(&f.state).await.unwrap();
    let live = api(
        &f,
        "GET",
        &format!("/api/sites/main/resources/{resource}"),
        Some(&reader),
        None,
        200,
    )
    .await;
    assert_eq!(live["records"][0]["revision"], 3);
    assert_eq!(live["records"][0]["body"], "Unpublished words");
    assert!(
        api(
            &f,
            "GET",
            &(base.clone() + "/drafts"),
            Some(&owner),
            None,
            200
        )
        .await["drafts"]
            .as_array()
            .unwrap()
            .is_empty()
    );
    api(&f,"POST",&(base.clone()+"/drafts"),Some(&owner),Some(json!({"recordId":id,"baseRevision":3,"record":{"title":"A pending edit","body":"Still unpublished","values":{}}})),200).await;
    api(
        &f,
        "DELETE",
        &format!("{base}/records/{id}?revision=3"),
        Some(&owner),
        None,
        204,
    )
    .await;
    assert!(
        api(
            &f,
            "GET",
            &(base.clone() + "/drafts"),
            Some(&owner),
            None,
            200
        )
        .await["drafts"]
            .as_array()
            .unwrap()
            .is_empty()
    );
    f.close().await;
}

#[tokio::test]
async fn discovery_connections_reminders_and_palace_drafts_respect_identity_and_scope() {
    let f = Fixture::new(false).await;
    let owner = f.login().await;
    let (alice, _) = collaborator(&f, &owner, "connections-alice", "viewer").await;
    let (bob, _) = collaborator(&f, &owner, "connections-bob", "viewer").await;
    let own=api(&f,"POST","/api/admin/sites/main/resources",Some(&owner),Some(json!({"name":"Personal entries","description":"","read":"workspace","write":"members","scope":"own","fields":[]})),200).await;
    let resource = own["id"].as_str().unwrap();
    let base = format!("/api/admin/sites/main/resources/{resource}/records");
    let a = api(
        &f,
        "POST",
        &base,
        Some(&alice),
        Some(json!({"title":"A unique constellation","body":"Private Alice","values":{}})),
        200,
    )
    .await;
    let b = api(
        &f,
        "POST",
        &base,
        Some(&bob),
        Some(json!({"title":"A unique constellation","body":"Private Bob","values":{}})),
        200,
    )
    .await;
    let another = api(
        &f,
        "POST",
        &base,
        Some(&alice),
        Some(json!({"title":"Another note","body":"","values":{}})),
        200,
    )
    .await;
    let results = api(
        &f,
        "GET",
        "/api/explore?q=constellation",
        Some(&alice),
        None,
        200,
    )
    .await;
    assert_eq!(results["results"].as_array().unwrap().len(), 1);
    assert_eq!(results["results"][0]["record"]["body"], "Private Alice");
    assert!(
        api(&f, "GET", "/api/explore?q=constellation", None, None, 200).await["results"]
            .as_array()
            .unwrap()
            .is_empty()
    );
    let path = format!(
        "/api/sites/main/resources/{resource}/records/{}/links",
        a["id"].as_str().unwrap()
    );
    api(
        &f,
        "POST",
        &path,
        Some(&alice),
        Some(json!({"resourceId":resource,"recordId":b["id"],"label":"Related"})),
        403,
    )
    .await;
    api(
        &f,
        "POST",
        &path,
        Some(&alice),
        Some(json!({"resourceId":resource,"recordId":another["id"],"label":"Uses convention"})),
        200,
    )
    .await;
    let back = format!(
        "/api/sites/main/resources/{resource}/records/{}/links",
        another["id"].as_str().unwrap()
    );
    assert_eq!(
        api(&f, "GET", &back, Some(&alice), None, 200).await["links"][0]["incoming"],
        true
    );
    api(&f, "GET", &path, Some(&bob), None, 403).await;
    let reminder=api(&f,"POST","/api/personal/reminders",Some(&alice),Some(json!({"title":"Revisit this pattern","body":"A private reminder","dueAt":(chrono::Utc::now()+chrono::Duration::hours(1)).to_rfc3339()})),200).await;
    sqlx::query("UPDATE personal_reminders SET due_at=now()-interval '1 second' WHERE id=$1")
        .bind(Uuid::parse_str(reminder["id"].as_str().unwrap()).unwrap())
        .execute(&f.state.pool)
        .await
        .unwrap();
    in_between_api::personal_events::settle(&f.state)
        .await
        .unwrap();
    in_between_api::personal_events::settle(&f.state)
        .await
        .unwrap();
    assert_eq!(
        api(&f, "GET", "/api/personal/inbox", Some(&alice), None, 200).await["events"]
            .as_array()
            .unwrap()
            .len(),
        1
    );
    assert!(
        api(&f, "GET", "/api/personal/inbox", Some(&bob), None, 200).await["events"]
            .as_array()
            .unwrap()
            .is_empty()
    );
    let layout = json!({"rooms":[{"id":"atrium","name":"My room","width":10,"depth":10,"style":"gallery"}],"doors":[],"placements":{}});
    let palace = format!("/api/sites/main/resources/{resource}/palace");
    api(
        &f,
        "PUT",
        &palace,
        Some(&alice),
        Some(json!({"revision":0,"layout":layout})),
        200,
    )
    .await;
    assert_eq!(
        api(&f, "GET", &palace, Some(&alice), None, 200).await["draft"],
        true
    );
    assert!(api(&f, "GET", &palace, Some(&bob), None, 200).await["layout"].is_null());
    api(
        &f,
        "POST",
        &(palace.clone() + "/publish"),
        Some(&alice),
        Some(json!({"revision":1})),
        204,
    )
    .await;
    assert_eq!(
        api(&f, "GET", &palace, Some(&alice), None, 200).await["draft"],
        false
    );
    api(
        &f,
        "PUT",
        &palace,
        Some(&alice),
        Some(json!({"revision":1,"layout":layout})),
        409,
    )
    .await;
    f.close().await;
}

#[tokio::test]
async fn opt_in_people_matching_pairing_and_blocks_share_private_room_contracts() {
    let f = Fixture::new(false).await;
    let owner = f.login().await;
    let (alice, alice_id) = collaborator(&f, &owner, "people-alice", "viewer").await;
    let (bob, bob_id) = collaborator(&f, &owner, "people-bob", "viewer").await;
    let (chris, _) = collaborator(&f, &owner, "people-chris", "viewer").await;
    let source=api(&f,"POST","/api/admin/sites/main/resources",Some(&owner),Some(json!({"name":"People","description":"","read":"workspace","write":"members","scope":"all","fields":[],"people":true})),200).await;
    let resource = source["id"].as_str().unwrap();
    let base = format!("/api/sites/main/resources/{resource}");
    let path = base.clone() + "/people";
    for (cookie, name) in [(&alice, "Alice"), (&bob, "Bob"), (&chris, "Chris")] {
        api(&f,"PUT",&path,Some(cookie),Some(json!({"name":name,"bio":"An invited member","discoverable":true,"matching":true,"revision":0})),204).await;
    }
    api(&f, "GET", &path, None, None, 401).await;
    assert_eq!(
        api(&f, "GET", &path, Some(&alice), None, 200).await["people"]
            .as_array()
            .unwrap()
            .len(),
        2
    );
    let feed=api(&f,"POST","/api/admin/sites/main/resources",Some(&owner),Some(json!({"name":"Shared posts","description":"","read":"workspace","write":"members","scope":"all","fields":[]})),200).await;
    let feed_id = feed["id"].as_str().unwrap();
    for (cookie, title) in [(&bob, "Bob's note"), (&chris, "Chris's note")] {
        api(
            &f,
            "POST",
            &format!("/api/admin/sites/main/resources/{feed_id}/records"),
            Some(cookie),
            Some(json!({"title":title,"body":"An ordinary post","values":{}})),
            200,
        )
        .await;
    }
    api(
        &f,
        "POST",
        &(path.clone() + "/decision"),
        Some(&alice),
        Some(json!({"target":bob_id,"choice":"follow"})),
        200,
    )
    .await;
    let following = api(
        &f,
        "GET",
        &format!("/api/sites/main/resources/{feed_id}?following={resource}"),
        Some(&alice),
        None,
        200,
    )
    .await;
    assert_eq!(following["total"], 1);
    assert_eq!(following["records"][0]["title"], "Bob's note");
    api(
        &f,
        "GET",
        &format!(
            "/api/sites/main/resources/{feed_id}?following={}",
            Uuid::new_v4()
        ),
        Some(&alice),
        None,
        400,
    )
    .await;
    let first = api(
        &f,
        "POST",
        &(path.clone() + "/decision"),
        Some(&alice),
        Some(json!({"target":bob_id,"choice":"like"})),
        200,
    )
    .await;
    assert!(first["matched"].is_null());
    let matched = api(
        &f,
        "POST",
        &(path.clone() + "/decision"),
        Some(&bob),
        Some(json!({"target":alice_id,"choice":"like"})),
        200,
    )
    .await;
    let room = matched["matched"].as_str().unwrap();
    let messages = format!("{base}/conversations/{room}");
    api(&f, "GET", &messages, Some(&owner), None, 404).await;
    api(
        &f,
        "POST",
        &messages,
        Some(&alice),
        Some(json!({"id":Uuid::new_v4(),"body":"A mutual conversation"})),
        200,
    )
    .await;
    assert_eq!(
        api(&f, "GET", &messages, Some(&bob), None, 200).await["messages"]
            .as_array()
            .unwrap()
            .len(),
        1
    );
    api(
        &f,
        "POST",
        &(path.clone() + "/decision"),
        Some(&alice),
        Some(json!({"target":bob_id,"choice":"block"})),
        200,
    )
    .await;
    api(
        &f,
        "POST",
        &messages,
        Some(&bob),
        Some(json!({"id":Uuid::new_v4(),"body":"Must not send after blocking"})),
        403,
    )
    .await;
    assert_eq!(
        api(&f, "GET", &path, Some(&alice), None, 200).await["people"]
            .as_array()
            .unwrap()
            .len(),
        1
    );
    let queued = api(
        &f,
        "POST",
        &(path.clone() + "/pair"),
        Some(&alice),
        Some(json!({"enabled":true})),
        200,
    )
    .await;
    assert_eq!(queued["queued"], true);
    let paired = api(
        &f,
        "POST",
        &(path.clone() + "/pair"),
        Some(&chris),
        Some(json!({"enabled":true})),
        200,
    )
    .await;
    assert!(paired["room"].is_string());
    let collected = api(
        &f,
        "POST",
        &(path.clone() + "/pair"),
        Some(&alice),
        Some(json!({"enabled":true})),
        200,
    )
    .await;
    assert_eq!(collected["room"], paired["room"]);
    api(
        &f,
        "POST",
        &(base.clone() + "/conversations"),
        Some(&alice),
        Some(json!({"title":"Bypass matching","participants":[bob_id.to_string()]})),
        403,
    )
    .await;
    f.close().await;
}

#[tokio::test]
async fn reviewed_content_packages_install_atomically_as_private_copies() {
    let f = Fixture::new(false).await;
    let owner = f.login().await;
    let (reader, _) = collaborator(&f, &owner, "package-reader", "viewer").await;
    let source=api(&f,"POST","/api/admin/sites/main/resources",Some(&owner),Some(json!({"name":"A source to transfer","description":"","read":"workspace","write":"editors","scope":"all","fields":[]})),200).await;
    let resource = source["id"].as_str().unwrap();
    let base = format!("/api/admin/sites/main/resources/{resource}/records");
    let a = api(
        &f,
        "POST",
        &base,
        Some(&owner),
        Some(json!({"title":"First","body":"My own writing","values":{}})),
        200,
    )
    .await;
    let b = api(
        &f,
        "POST",
        &base,
        Some(&owner),
        Some(json!({"title":"Second","body":"A related memory","values":{}})),
        200,
    )
    .await;
    api(
        &f,
        "POST",
        &format!(
            "/api/sites/main/resources/{resource}/records/{}/links",
            a["id"].as_str().unwrap()
        ),
        Some(&owner),
        Some(json!({"resourceId":resource,"recordId":b["id"],"label":"Part of"})),
        200,
    )
    .await;
    let pack = api(
        &f,
        "GET",
        "/api/admin/sites/main/content-package?entries=true",
        Some(&owner),
        None,
        200,
    )
    .await;
    assert_eq!(pack["resources"][0]["records"].as_array().unwrap().len(), 2);
    assert_eq!(pack["links"].as_array().unwrap().len(), 1);
    api(
        &f,
        "GET",
        "/api/admin/sites/main/content-package?entries=true",
        Some(&reader),
        None,
        403,
    )
    .await;
    let mut site = pack["site"].clone();
    site["id"] = json!("transferred");
    let id = Uuid::new_v4();
    let first = Uuid::new_v4();
    let second = Uuid::new_v4();
    let mut definition = pack["resources"][0]["definition"].clone();
    definition["read"] = json!("public");
    let payload = json!({"site":site,"resources":[{"id":id,"definition":definition,"recordIds":[first,second],"records":pack["resources"][0]["records"]}],"links":[{"from":first,"to":second,"label":"Part of"}],"palaces":[]});
    let installed = api(
        &f,
        "POST",
        "/api/admin/content-packages/install",
        Some(&owner),
        Some(payload.clone()),
        200,
    )
    .await;
    assert!(installed["publishedRevision"].is_null());
    let resources = api(
        &f,
        "GET",
        "/api/admin/sites/transferred/resources",
        Some(&owner),
        None,
        200,
    )
    .await;
    assert_eq!(resources["resources"][0]["read"], "workspace");
    api(
        &f,
        "GET",
        &format!("/api/sites/transferred/resources/{id}"),
        None,
        None,
        401,
    )
    .await;
    assert_eq!(
        api(
            &f,
            "GET",
            &format!("/api/sites/transferred/resources/{id}/records/{first}/links"),
            Some(&owner),
            None,
            200
        )
        .await["links"][0]["targetId"],
        second.to_string()
    );
    let mut bad = payload;
    bad["site"]["id"] = json!("must-rollback");
    bad["resources"][0]["id"] = json!(Uuid::new_v4());
    bad["resources"][0]["recordIds"] = json!([Uuid::new_v4(), Uuid::new_v4()]);
    // Stale/cross-site record identities cannot be smuggled into a newly created site.
    api(
        &f,
        "POST",
        "/api/admin/content-packages/install",
        Some(&owner),
        Some(bad),
        400,
    )
    .await;
    assert!(
        !sqlx::query_scalar::<_, bool>(
            "SELECT EXISTS(SELECT 1 FROM site_projects WHERE id='must-rollback')"
        )
        .fetch_one(&f.state.pool)
        .await
        .unwrap()
    );
    assert_eq!(
        api(
            &f,
            "GET",
            &format!("/api/sites/main/resources/{resource}"),
            Some(&owner),
            None,
            200
        )
        .await["total"],
        2
    );
    f.close().await;
}

#[tokio::test]
async fn personal_push_requires_both_browser_capability_and_account_consent() {
    let f = Fixture::new(true).await;
    let owner = f.login().await;
    let (alice, alice_id) = collaborator(&f, &owner, "push-alice", "viewer").await;
    let (bob, _) = collaborator(&f, &owner, "push-bob", "viewer").await;
    let id = Uuid::new_v4();
    let token = "f".repeat(64);
    use sha2::{Digest, Sha256};
    let digest = format!("{:x}", Sha256::digest(token.as_bytes()));
    sqlx::query("INSERT INTO push_subscriptions(id,endpoint,subscription,token_hash,expires_at) VALUES($1,'https://fcm.googleapis.com/personal-test','{}',$2,now()+interval '1 day')").bind(id).bind(digest).execute(&f.state.pool).await.unwrap();
    let path = format!("/api/notifications/devices/{id}/personal");
    api(
        &f,
        "PUT",
        &path,
        None,
        Some(json!({"token":token,"enabled":true})),
        401,
    )
    .await;
    api(
        &f,
        "PUT",
        &path,
        Some(&alice),
        Some(json!({"token":"e".repeat(64),"enabled":true})),
        403,
    )
    .await;
    api(
        &f,
        "PUT",
        &path,
        Some(&alice),
        Some(json!({"token":token,"enabled":true})),
        200,
    )
    .await;
    assert_eq!(
        api(
            &f,
            "POST",
            &(path.clone() + "/status"),
            Some(&bob),
            Some(json!({"token":token})),
            200
        )
        .await["enabled"],
        false
    );
    let reminder=api(&f,"POST","/api/personal/reminders",Some(&alice),Some(json!({"title":"Secret appointment","body":"Private notes must never appear in push payloads","dueAt":(chrono::Utc::now()+chrono::Duration::hours(1)).to_rfc3339()})),200).await;
    sqlx::query("UPDATE personal_reminders SET due_at=now()-interval '1 second' WHERE id=$1")
        .bind(Uuid::parse_str(reminder["id"].as_str().unwrap()).unwrap())
        .execute(&f.state.pool)
        .await
        .unwrap();
    in_between_api::personal_events::settle(&f.state)
        .await
        .unwrap();
    in_between_api::personal_events::settle(&f.state)
        .await
        .unwrap();
    let jobs = sqlx::query("SELECT payload,recipient FROM push_outbox WHERE subscription_id=$1")
        .bind(id)
        .fetch_all(&f.state.pool)
        .await
        .unwrap();
    assert_eq!(jobs.len(), 1);
    assert_eq!(jobs[0].get::<String, _>("recipient"), alice_id.to_string());
    assert!(
        !jobs[0]
            .get::<Value, _>("payload")
            .to_string()
            .contains("Secret appointment")
    );
    // Connecting a shared browser to another account removes pending jobs from the previous account.
    api(
        &f,
        "PUT",
        &path,
        Some(&bob),
        Some(json!({"token":token,"enabled":true})),
        200,
    )
    .await;
    assert_eq!(
        sqlx::query_scalar::<_, i64>("SELECT count(*) FROM push_outbox WHERE subscription_id=$1")
            .bind(id)
            .fetch_one(&f.state.pool)
            .await
            .unwrap(),
        0
    );
    assert_eq!(
        api(
            &f,
            "POST",
            &(path.clone() + "/status"),
            Some(&alice),
            Some(json!({"token":token})),
            200
        )
        .await["enabled"],
        false
    );
    api(
        &f,
        "PUT",
        &path,
        Some(&bob),
        Some(json!({"token":token,"enabled":false})),
        200,
    )
    .await;
    f.close().await;
}

#[tokio::test]
async fn owner_sign_in_throttles_failed_guesses_without_counting_successes() {
    let f = Fixture::new(false).await;
    for _ in 0..12 {
        f.login().await;
    }
    let owner = f.login().await;
    for n in 0..11 {
        api(
            &f,
            "POST",
            "/api/auth/login",
            None,
            Some(json!({"key":"an-invalid-key"})),
            if n < 10 { 401 } else { 429 },
        )
        .await;
    }
    api(
        &f,
        "POST",
        "/api/auth/login",
        None,
        Some(json!({"key":KEY})),
        429,
    )
    .await;
    api(&f, "GET", "/api/accounts/me", Some(&owner), None, 200).await;
    f.close().await;
}

#[tokio::test]
async fn draft_only_uploads_stay_private_until_a_live_typed_attachment_is_published() {
    let f = Fixture::new(false).await;
    let owner = f.login().await;
    let (reader, _) = collaborator(&f, &owner, "media-draft-reader", "viewer").await;
    let source=api(&f,"POST","/api/admin/sites/main/resources",Some(&owner),Some(json!({"name":"Public photographs","description":"","read":"public","write":"editors","scope":"all","fields":[{"id":"cover","label":"Cover","type":"image","required":false}]})),200).await;
    let resource = source["id"].as_str().unwrap();
    let site = api(&f, "GET", "/api/admin/sites/main", Some(&owner), None, 200).await;
    let mut definition = site["draft"].clone();
    definition["pages"][0]["blocks"][0]["kind"] = json!("records");
    definition["pages"][0]["blocks"][0]["settings"] =
        json!({"resourceId":resource,"recordView":"cards"});
    let updated = api(
        &f,
        "PUT",
        "/api/admin/sites/main",
        Some(&owner),
        Some(json!({"revision":site["revision"],"definition":definition})),
        200,
    )
    .await;
    api(
        &f,
        "POST",
        "/api/admin/sites/main/publish",
        Some(&owner),
        Some(json!({"revision":updated["revision"]})),
        200,
    )
    .await;
    let image = Uuid::new_v4();
    let url = format!("/api/media/{image}");
    sqlx::query("INSERT INTO media(id,site_id,app_resource_id,app_principal) VALUES($1,'main',$2,'legacy-owner')").bind(image).bind(Uuid::parse_str(resource).unwrap()).execute(&f.state.pool).await.unwrap();
    let mut bytes = std::io::Cursor::new(vec![]);
    image::DynamicImage::new_rgb8(8, 8)
        .write_to(&mut bytes, image::ImageFormat::Jpeg)
        .unwrap();
    std::fs::write(
        f.config.upload_dir.join(format!("{image}.jpg")),
        bytes.into_inner(),
    )
    .unwrap();
    let draft=api(&f,"POST",&format!("/api/admin/sites/main/resources/{resource}/drafts"),Some(&owner),Some(json!({"record":{"title":"A private photograph","body":"Draft only","values":{"cover":url}}})),200).await;
    let public = api(
        &f,
        "GET",
        &format!("/api/sites/main/resources/{resource}"),
        None,
        None,
        200,
    )
    .await;
    assert_eq!(public["total"], 0);
    assert_eq!(
        raw(&f.app, "GET", &url, None, None, None, None).await.0,
        404
    );
    assert_eq!(
        raw(&f.app, "GET", &url, Some(&reader), None, None, None)
            .await
            .0,
        404
    );
    assert_eq!(
        raw(&f.app, "GET", &url, Some(&owner), None, None, None)
            .await
            .0,
        200
    );
    let reuse=api(&f,"POST","/api/admin/sites/main/resources",Some(&owner),Some(json!({"name":"Member uploads","description":"","read":"workspace","write":"members","scope":"all","fields":[{"id":"cover","label":"Cover","type":"image","required":false}]})),200).await;
    let reuse_path = format!(
        "/api/admin/sites/main/resources/{}/records",
        reuse["id"].as_str().unwrap()
    );
    api(&f,"POST",&reuse_path,Some(&reader),Some(json!({"title":"Must not expose someone else's draft asset","body":"","values":{"cover":url}})),403).await;
    let library = api(
        &f,
        "GET",
        "/api/admin/media-library?site=main",
        Some(&reader),
        None,
        200,
    )
    .await;
    assert!(library["media"].as_array().unwrap().is_empty());
    api(
        &f,
        "POST",
        &format!(
            "/api/admin/sites/main/resources/{resource}/drafts/{}/publish",
            draft["id"].as_str().unwrap()
        ),
        Some(&owner),
        Some(json!({"revision":draft["revision"]})),
        200,
    )
    .await;
    assert_eq!(
        raw(&f.app, "GET", &url, None, None, None, None).await.0,
        200
    );
    api(
        &f,
        "POST",
        &reuse_path,
        Some(&reader),
        Some(json!({"title":"Reuse a shared live image","body":"","values":{"cover":url}})),
        200,
    )
    .await;
    f.close().await;
}

#[tokio::test]
async fn section_catalogues_and_single_entry_views_keep_their_source_contracts() {
    let f = Fixture::new(false).await;
    let owner = f.login().await;
    let definition = json!({"name":"Film section","description":"","read":"workspace","write":"editors","scope":"all","lookup":"film","fields":[]});
    let source = api(
        &f,
        "POST",
        "/api/admin/sites/main/resources",
        Some(&owner),
        Some(definition),
        200,
    )
    .await;
    let id = source["id"].as_str().unwrap();
    let write = format!("/api/admin/sites/main/resources/{id}/records");
    let a = api(
        &f,
        "POST",
        &write,
        Some(&owner),
        Some(json!({"title":"First film","body":"A review","values":{}})),
        200,
    )
    .await;
    api(
        &f,
        "POST",
        &write,
        Some(&owner),
        Some(json!({"title":"Second film","body":"Another review","values":{}})),
        200,
    )
    .await;
    let wrong = api(
        &f,
        "POST",
        &write,
        Some(&owner),
        Some(json!({"title":"Wrong item","body":"","values":{},"catalog":{"kind":"music","provider":"apple","externalId":"1","url":"https://music.apple.com/us/album/example/1","credit":"Apple"}})),
        400,
    )
    .await;
    assert!(
        wrong["error"]
            .as_str()
            .unwrap()
            .contains("configured catalogue")
    );
    let single = api(
        &f,
        "GET",
        &format!(
            "/api/sites/main/resources/{id}?record={}",
            a["id"].as_str().unwrap()
        ),
        Some(&owner),
        None,
        200,
    )
    .await;
    assert_eq!(single["total"], 1);
    assert_eq!(single["records"][0]["title"], "First film");
    assert_eq!(
        api(
            &f,
            "GET",
            &format!("/api/sites/main/resources/{id}?record={}", Uuid::new_v4()),
            Some(&owner),
            None,
            200
        )
        .await["total"],
        0
    );
    f.close().await;
}

#[tokio::test]
async fn mailing_lists_require_confirmation_keep_addresses_private_and_cancel_queued_mail() {
    let mut f = Fixture::new(false).await;
    f.state.pool.close().await;
    f.state = in_between_api::connect_with_services(
        f.config.clone(),
        Push::new(None, None).unwrap(),
        in_between_api::mailing::Mailer::new(
            Some("test-key-never-sent".into()),
            Some("hello@example.test".into()),
            false,
        )
        .unwrap(),
    )
    .await
    .unwrap();
    f.app = router(f.state.clone());
    let owner = f.login().await;
    let l = api(
        &f,
        "POST",
        "/api/admin/sites/main/mailing-lists",
        Some(&owner),
        Some(json!({"name":"Personal updates"})),
        200,
    )
    .await;
    let id = l["id"].as_str().unwrap();
    let public = format!("/api/sites/main/mailing-lists/{id}");
    let admin = format!("/api/admin/sites/main/mailing-lists/{id}");
    api(&f, "GET", &public, None, None, 404).await;
    api(&f, "GET", &admin, None, None, 401).await;
    let mut site = api(&f, "GET", "/api/admin/sites/main", Some(&owner), None, 200).await;
    site["draft"]["pages"][0]["blocks"].as_array_mut().unwrap().push(json!({"id":"subscribe","kind":"mailing-list","title":"Updates","text":"","href":"","imageUrl":null,"collectionId":"","feature":"home","layout":"grid","settings":{"mailingListId":id},"children":[]}));
    api(
        &f,
        "PUT",
        "/api/admin/sites/main",
        Some(&owner),
        Some(json!({"revision":site["revision"],"definition":site["draft"]})),
        200,
    )
    .await;
    api(
        &f,
        "POST",
        "/api/admin/sites/main/publish",
        Some(&owner),
        Some(json!({"revision":2})),
        200,
    )
    .await;
    let info = api(&f, "GET", &public, None, None, 200).await;
    assert_eq!(info["accepting"], true);
    assert!(info.get("subscribers").is_none());
    api(
        &f,
        "POST",
        &public,
        None,
        Some(json!({"email":"reader@example.test","consent":false})),
        400,
    )
    .await;
    assert_eq!(
        raw(
            &f.app,
            "POST",
            &public,
            None,
            None,
            Some(json!({"email":"reader@example.test","consent":true})),
            None
        )
        .await
        .0,
        StatusCode::FORBIDDEN
    );
    for _ in 0..2 {
        api(
            &f,
            "POST",
            &public,
            None,
            Some(json!({"email":"Reader@example.test","consent":true})),
            202,
        )
        .await;
    }
    let jobs: i64 = sqlx::query_scalar("SELECT count(*) FROM mailing_outbox")
        .fetch_one(&f.state.pool)
        .await
        .unwrap();
    assert_eq!(jobs, 1);
    let body: String = sqlx::query_scalar("SELECT body FROM mailing_outbox")
        .fetch_one(&f.state.pool)
        .await
        .unwrap();
    let confirmation = body
        .split("#token=")
        .nth(1)
        .unwrap()
        .split_whitespace()
        .next()
        .unwrap();
    let report = api(&f, "GET", &admin, Some(&owner), None, 200).await;
    assert_eq!(report["active"], 0);
    assert_eq!(report["pending"], 1);
    api(
        &f,
        "POST",
        "/api/mailing/confirm",
        None,
        Some(json!({"token":confirmation})),
        204,
    )
    .await;
    api(
        &f,
        "POST",
        "/api/mailing/confirm",
        None,
        Some(json!({"token":confirmation})),
        400,
    )
    .await;
    let send = json!({"id":Uuid::new_v4(),"subject":"A small update","body":"Hello, reader.","recipients":1});
    api(
        &f,
        "POST",
        &(admin.clone() + "/campaigns"),
        Some(&owner),
        Some(json!({"id":Uuid::new_v4(),"subject":"Update","body":"Hello","recipients":2})),
        409,
    )
    .await;
    api(
        &f,
        "POST",
        &(admin.clone() + "/campaigns"),
        Some(&owner),
        Some(send.clone()),
        200,
    )
    .await;
    let repeated = api(
        &f,
        "POST",
        &(admin.clone() + "/campaigns"),
        Some(&owner),
        Some(send.clone()),
        200,
    )
    .await;
    assert_eq!(repeated["duplicate"], true);
    let first_body: String =
        sqlx::query_scalar("SELECT body FROM mailing_outbox WHERE campaign_id=$1")
            .bind(Uuid::parse_str(send["id"].as_str().unwrap()).unwrap())
            .fetch_one(&f.state.pool)
            .await
            .unwrap();
    let unsubscribe = first_body.split("#token=").last().unwrap().trim();
    api(&f,"POST",&(admin.clone()+"/campaigns"),Some(&owner),Some(json!({"id":Uuid::new_v4(),"subject":"Another update","body":"Hello again","recipients":1})),200).await;
    // A newer email must not invalidate the unsubscribe link in an older email.
    api(
        &f,
        "POST",
        "/api/mailing/unsubscribe",
        None,
        Some(json!({"token":unsubscribe})),
        204,
    )
    .await;
    api(
        &f,
        "POST",
        "/api/mailing/unsubscribe",
        None,
        Some(json!({"token":unsubscribe})),
        204,
    )
    .await;
    let report = api(&f, "GET", &admin, Some(&owner), None, 200).await;
    assert_eq!(report["active"], 0);
    assert_eq!(report["subscribers"][0]["email"], "reader@example.test");
    let queued: i64 = sqlx::query_scalar(
        "SELECT count(*) FROM mailing_outbox WHERE status IN ('queued','sending')",
    )
    .fetch_one(&f.state.pool)
    .await
    .unwrap();
    assert_eq!(queued, 0);
    api(
        &f,
        "POST",
        "/api/mailing/confirm",
        None,
        Some(json!({"token":confirmation})),
        400,
    )
    .await;
    api(
        &f,
        "POST",
        &public,
        None,
        Some(json!({"email":"reader@example.test","consent":true})),
        202,
    )
    .await;
    let pending: i64 =
        sqlx::query_scalar("SELECT count(*) FROM mailing_subscribers WHERE status='pending'")
            .fetch_one(&f.state.pool)
            .await
            .unwrap();
    assert_eq!(pending, 1);
    f.close().await;
}

#[tokio::test]
async fn document_merge_is_additive_revision_checked_private_and_atomic() {
    let f = Fixture::new(false).await;
    let owner = f.login().await;
    let saved = api(&f, "GET", "/api/admin/sites/main", Some(&owner), None, 200).await;
    let mut doc = saved["draft"].clone();
    let mut added = doc["pages"][0].clone();
    added["id"] = json!("merged-note");
    added["path"] = json!("/merged-note");
    added["title"] = json!("Merged note");
    added["blocks"] = json!([]);
    doc["pages"].as_array_mut().unwrap().push(added);
    let rid = Uuid::new_v4();
    let eid = Uuid::new_v4();
    let kit = json!({"site":doc,"resources":[{"id":rid,"definition":{"name":"Copied notes","description":"","read":"public","write":"editors","scope":"all","fields":[]},"recordIds":[eid],"records":[{"title":"Kept writing","body":"Independent content","values":{}}]}],"links":[],"palaces":[]});
    api(
        &f,
        "POST",
        "/api/admin/sites/main/merge",
        None,
        Some(json!({"revision":1,"kit":kit})),
        401,
    )
    .await;
    api(
        &f,
        "POST",
        "/api/admin/sites/main/merge",
        Some(&owner),
        Some(json!({"revision":99,"kit":kit})),
        409,
    )
    .await;
    let count: i64 = sqlx::query_scalar("SELECT count(*) FROM app_resources WHERE id=$1")
        .bind(rid)
        .fetch_one(&f.state.pool)
        .await
        .unwrap();
    assert_eq!(count, 0);
    let mut invalid = kit.clone();
    invalid["links"] = json!([{"from":eid,"to":Uuid::new_v4(),"label":"Invalid"}]);
    api(
        &f,
        "POST",
        "/api/admin/sites/main/merge",
        Some(&owner),
        Some(json!({"revision":1,"kit":invalid})),
        400,
    )
    .await;
    let count: i64 = sqlx::query_scalar("SELECT count(*) FROM app_records WHERE id=$1")
        .bind(eid)
        .fetch_one(&f.state.pool)
        .await
        .unwrap();
    assert_eq!(count, 0);
    let merged = api(
        &f,
        "POST",
        "/api/admin/sites/main/merge",
        Some(&owner),
        Some(json!({"revision":1,"kit":kit})),
        200,
    )
    .await;
    assert_eq!(merged["revision"], 2);
    assert_eq!(merged["publishedRevision"], saved["publishedRevision"]);
    assert_eq!(merged["draft"]["pages"][0], saved["draft"]["pages"][0]);
    let read: String =
        sqlx::query_scalar("SELECT definition->>'read' FROM app_resources WHERE id=$1")
            .bind(rid)
            .fetch_one(&f.state.pool)
            .await
            .unwrap();
    assert_eq!(read, "workspace");
    let text: String = sqlx::query_scalar("SELECT document->>'body' FROM app_records WHERE id=$1")
        .bind(eid)
        .fetch_one(&f.state.pool)
        .await
        .unwrap();
    assert_eq!(text, "Independent content");
    let mut overwritten = merged["draft"].clone();
    overwritten["pages"][0]["title"] = json!("Replaced without review");
    api(
        &f,
        "POST",
        "/api/admin/sites/main/merge",
        Some(&owner),
        Some(json!({"revision":2,"kit":{"site":overwritten,"resources":[]}})),
        400,
    )
    .await;
    f.close().await;
}

#[tokio::test]
async fn website_palaces_validate_page_identity_and_preserve_saved_snapshots() {
    let f = Fixture::new(false).await;
    let owner = f.login().await;
    let saved = api(&f, "GET", "/api/admin/sites/main", Some(&owner), None, 200).await;
    let mut document = saved["draft"].clone();
    let object = Uuid::new_v4().to_string();
    document["pagePalace"] = json!({"layout":{"rooms":[{"id":"entrance","name":"Entrance","width":10,"depth":10,"style":"gallery"}],"doors":[],"placements":{object.clone():{"room":"entrance","x":1,"z":2,"yaw":0}}},"pages":{object.clone():document["pages"][0]["id"].clone()}});
    document["pages"][0]["blocks"][0]["kind"] = json!("layout");
    document["pages"][0]["blocks"][0]["settings"]["applicationGroup"] = json!("shop");
    document["pages"][0]["blocks"][0]["settings"]["recordDesign"] =
        json!({"composition":"split","regions":{"media":"aside"}});
    let updated = api(
        &f,
        "PUT",
        "/api/admin/sites/main",
        Some(&owner),
        Some(json!({"revision":saved["revision"],"definition":document})),
        200,
    )
    .await;
    assert_eq!(
        updated["draft"]["pagePalace"]["layout"]["placements"][&object]["x"].as_f64(),
        Some(1.0)
    );
    let mut invalid = updated["draft"].clone();
    invalid["pagePalace"]["pages"][&object] = json!("missing-page");
    api(
        &f,
        "PUT",
        "/api/admin/sites/main",
        Some(&owner),
        Some(json!({"revision":updated["revision"],"definition":invalid})),
        400,
    )
    .await;
    let mut invalid_group = updated["draft"].clone();
    invalid_group["pages"][0]["blocks"][0]["settings"]["recordDesign"]["regions"]["media"] =
        json!("unknown");
    api(
        &f,
        "PUT",
        "/api/admin/sites/main",
        Some(&owner),
        Some(json!({"revision":updated["revision"],"definition":invalid_group})),
        400,
    )
    .await;
    let mut invalid_group = updated["draft"].clone();
    invalid_group["pages"][0]["blocks"][0]["kind"] = json!("markdown");
    api(
        &f,
        "PUT",
        "/api/admin/sites/main",
        Some(&owner),
        Some(json!({"revision":updated["revision"],"definition":invalid_group})),
        400,
    )
    .await;
    let current = api(&f, "GET", "/api/admin/sites/main", Some(&owner), None, 200).await;
    assert_eq!(current["revision"], updated["revision"]);
    f.close().await;
}

#[tokio::test]
async fn telemetry_is_private_revisioned_idempotent_atomic_and_portable() {
    let f = Fixture::new(false).await;
    let owner = f.login().await;
    let (viewer, _) = collaborator(&f, &owner, "telemetry-viewer", "viewer").await;
    let (editor, _) = collaborator(&f, &owner, "telemetry-editor", "editor").await;
    let definition = json!({"name":"Delivery telemetry","description":"","read":"workspace","write":"editors","scope":"all","fields":[],"telemetry":true});
    let mut public = definition.clone();
    public["read"] = json!("public");
    api(
        &f,
        "POST",
        "/api/admin/sites/main/resources",
        Some(&owner),
        Some(public),
        400,
    )
    .await;
    let source = api(
        &f,
        "POST",
        "/api/admin/sites/main/resources",
        Some(&owner),
        Some(definition.clone()),
        200,
    )
    .await;
    let id = source["id"].as_str().unwrap();
    let path = format!("/api/sites/main/resources/{id}/telemetry");
    api(&f, "GET", &path, None, None, 401).await;
    let generic = api(
        &f,
        "GET",
        &format!("/api/sites/main/resources/{id}"),
        Some(&owner),
        None,
        200,
    )
    .await;
    assert_eq!(generic["canCreate"], false);
    let initial = api(&f, "GET", &path, Some(&viewer), None, 200).await;
    assert_eq!(initial["canEdit"], false);
    assert_eq!(initial["revision"], 0);
    let config = initial["config"].clone();
    let update = json!({"revision":0,"config":config});
    api(&f, "PUT", &path, Some(&viewer), Some(update.clone()), 403).await;
    assert_eq!(
        raw(
            &f.app,
            "PUT",
            &path,
            Some(&owner),
            None,
            Some(update.clone()),
            None
        )
        .await
        .0,
        403
    );
    api(&f, "PUT", &path, Some(&editor), Some(update.clone()), 200).await;
    api(&f, "PUT", &path, Some(&owner), Some(update), 409).await;
    let fixture: Value = serde_json::from_str(include_str!(
        "../../tests/fixtures/telemetry-contracts.json"
    ))
    .unwrap();
    let mut sample = fixture["sample"].clone();
    let timestamp = (chrono::Utc::now().timestamp() / 300 - 1) * 300;
    sample["start"] = json!(
        chrono::DateTime::from_timestamp(timestamp, 0)
            .unwrap()
            .to_rfc3339()
    );
    let batch = json!({"samples":[sample]});
    let integration = format!("/api/integrations/telemetry/main/{id}");
    api(
        &f,
        "POST",
        &(path.clone() + "/samples"),
        Some(&viewer),
        Some(batch.clone()),
        403,
    )
    .await;
    assert_eq!(
        raw(
            &f.app,
            "POST",
            &integration,
            None,
            None,
            Some(batch.clone()),
            Some("bad-key")
        )
        .await
        .0,
        401
    );
    let (status, _, body) = raw(
        &f.app,
        "POST",
        &integration,
        None,
        None,
        Some(batch.clone()),
        Some(INTEGRATION),
    )
    .await;
    assert_eq!(status, 200, "{}", String::from_utf8_lossy(&body));
    let result = api(
        &f,
        "POST",
        &(path.clone() + "/samples"),
        Some(&owner),
        Some(batch.clone()),
        200,
    )
    .await;
    assert_eq!(result["written"], 0);
    assert_eq!(result["duplicates"], 1);
    assert_eq!(result["retained"], 1);
    let mut changed = sample.clone();
    changed["errors"] = json!(20);
    api(
        &f,
        "POST",
        &(path.clone() + "/samples"),
        Some(&editor),
        Some(json!({"samples":[changed.clone()]})),
        409,
    )
    .await;
    changed["revision"] = json!(2);
    api(
        &f,
        "POST",
        &(path.clone() + "/samples"),
        Some(&editor),
        Some(json!({"samples":[changed.clone()]})),
        200,
    )
    .await;
    api(
        &f,
        "POST",
        &(path.clone() + "/samples"),
        Some(&editor),
        Some(batch.clone()),
        409,
    )
    .await;
    let mut moved = changed.clone();
    moved["revision"] = json!(3);
    moved["edgeId"] = json!("london");
    api(
        &f,
        "POST",
        &(path.clone() + "/samples"),
        Some(&owner),
        Some(json!({"samples":[moved]})),
        409,
    )
    .await;
    let mut duplicate = changed.clone();
    duplicate["id"] = json!("different-external-identity");
    api(
        &f,
        "POST",
        &(path.clone() + "/samples"),
        Some(&owner),
        Some(json!({"samples":[duplicate.clone()]})),
        409,
    )
    .await;
    let mut valid_new = sample.clone();
    valid_new["id"] = json!("new-service");
    valid_new["serviceId"] = json!("media");
    api(
        &f,
        "POST",
        &(path.clone() + "/samples"),
        Some(&owner),
        Some(json!({"samples":[valid_new.clone(),duplicate]})),
        409,
    )
    .await;
    let read = api(&f, "GET", &path, Some(&viewer), None, 200).await;
    assert_eq!(read["samples"].as_array().unwrap().len(), 1);
    assert_eq!(read["samples"][0]["errors"], 20);
    assert_eq!(read["canEdit"], false);
    assert!(read.get("integrationKey").is_none());
    let mut future = valid_new.clone();
    future["start"] = json!(
        chrono::DateTime::from_timestamp(timestamp + 300, 0)
            .unwrap()
            .to_rfc3339()
    );
    api(
        &f,
        "POST",
        &(path.clone() + "/samples"),
        Some(&owner),
        Some(json!({"samples":[future]})),
        400,
    )
    .await;
    let mut invalid_config = config.clone();
    invalid_config["cdns"] = json!([{"id":"cdn-b","name":"B"}]);
    api(
        &f,
        "PUT",
        &path,
        Some(&owner),
        Some(json!({"revision":1,"config":invalid_config})),
        400,
    )
    .await;
    let mut removed = definition.clone();
    removed["telemetry"] = json!(false);
    api(
        &f,
        "PUT",
        &format!("/api/admin/sites/main/resources/{id}"),
        Some(&owner),
        Some(json!({"revision":source["revision"],"definition":removed})),
        400,
    )
    .await;
    api(
        &f,
        "POST",
        &format!("/api/admin/sites/main/resources/{id}/records"),
        Some(&owner),
        Some(json!({"title":"Not a measurement","body":"","values":{}})),
        400,
    )
    .await;
    api(
        &f,
        "GET",
        &(path.clone() + "?minutes=999"),
        Some(&owner),
        None,
        400,
    )
    .await;
    let saved = api(&f, "GET", "/api/admin/sites/main", Some(&owner), None, 200).await;
    let mut doc = saved["draft"].clone();
    doc["pages"][0]["blocks"][0]["kind"] = json!("telemetry");
    doc["pages"][0]["blocks"][0]["settings"] =
        json!({"resourceId":id,"telemetryView":"explorer","telemetryLayout":"map-first"});
    api(
        &f,
        "PUT",
        "/api/admin/sites/main",
        Some(&owner),
        Some(json!({"revision":saved["revision"],"definition":doc})),
        200,
    )
    .await;
    let exported = api(
        &f,
        "GET",
        "/api/admin/sites/main/content-package",
        Some(&owner),
        None,
        200,
    )
    .await;
    let exported_source = exported["resources"]
        .as_array()
        .unwrap()
        .iter()
        .find(|r| r["id"] == id)
        .unwrap();
    assert_eq!(exported_source["telemetryConfig"], config);
    assert!(exported_source.get("samples").is_none());
    assert_eq!(exported_source["records"], json!([]));
    let mut imported = json!({"site":exported["site"],"resources":exported["resources"],"links":exported["links"],"palaces":exported["palaces"]});
    let copy_id = Uuid::new_v4();
    imported["site"]["id"] = json!("telemetry-copy");
    imported["site"]["pages"][0]["blocks"][0]["settings"]["resourceId"] = json!(copy_id);
    imported["resources"] = json!([{ "id":copy_id,"definition":definition,"telemetryConfig":config,"records":[],"recordIds":[]}]);
    api(
        &f,
        "POST",
        "/api/admin/content-packages/install",
        Some(&owner),
        Some(imported),
        200,
    )
    .await;
    let copied = api(
        &f,
        "GET",
        &format!("/api/sites/telemetry-copy/resources/{copy_id}/telemetry"),
        Some(&owner),
        None,
        200,
    )
    .await;
    assert_eq!(copied["config"], config);
    assert_eq!(copied["samples"], json!([]));
    // A large window fails explicitly rather than silently losing traffic in an arbitrary LIMIT.
    sqlx::query("INSERT INTO telemetry_samples(resource_id,reporter,external_id,revision,bucket_start,document) SELECT $1,'bulk-'||i,'cell-'||i,1,$2,jsonb_set(jsonb_set($3::jsonb,'{reporter}',to_jsonb('bulk-'||i)),'{id}',to_jsonb('cell-'||i)) FROM generate_series(1,5000) AS i").bind(Uuid::parse_str(id).unwrap()).bind(chrono::DateTime::from_timestamp(timestamp,0).unwrap()).bind(sample.clone()).execute(&f.state.pool).await.unwrap();
    api(&f, "GET", &path, Some(&owner), None, 400).await;
    f.close().await;
}

#[tokio::test]
async fn document_sharing_separates_saved_content_from_access_and_enforces_grants() {
    let f = Fixture::new(false).await;
    let owner = f.login().await;
    let (viewer, _) = collaborator(&f, &owner, "doc-viewer", "viewer").await;
    let (editor, _) = collaborator(&f, &owner, "doc-editor", "viewer").await;
    let (outsider, _) = collaborator(&f, &owner, "doc-outsider", "editor").await;
    let mut d: Value = serde_json::from_str(include_str!("../default-site.json")).unwrap();
    d["id"] = json!("shared-document");
    api(
        &f,
        "POST",
        "/api/admin/sites",
        Some(&owner),
        Some(d.clone()),
        200,
    )
    .await;
    api(&f, "GET", "/api/sites/shared-document", None, None, 404).await;
    api(
        &f,
        "GET",
        "/api/admin/sites/shared-document",
        Some(&outsider),
        None,
        404,
    )
    .await;
    // URI escaping must not bypass the same document checks used by Path extractors.
    api(
        &f,
        "GET",
        "/api/admin/sites/shared%2Ddocument/resources",
        Some(&outsider),
        None,
        404,
    )
    .await;
    for (name, role) in [("doc-viewer", "viewer"), ("doc-editor", "editor")] {
        api(
            &f,
            "PUT",
            "/api/admin/sites/shared-document/sharing",
            Some(&owner),
            Some(json!({"username":name,"role":role})),
            200,
        )
        .await;
    }
    api(
        &f,
        "GET",
        "/api/sites/shared-document",
        Some(&viewer),
        None,
        200,
    )
    .await;
    api(
        &f,
        "GET",
        "/api/admin/sites/shared%2Ddocument/resources",
        Some(&viewer),
        None,
        200,
    )
    .await;
    let record = api(
        &f,
        "GET",
        "/api/admin/sites/shared-document",
        Some(&editor),
        None,
        200,
    )
    .await;
    assert_eq!(record["access"], "editor");
    for (session, expected) in [(&editor, "editor"), (&viewer, "viewer")] {
        let library = api(
            &f,
            "GET",
            "/api/workspace/library",
            Some(session),
            None,
            200,
        )
        .await;
        let doc = library["documents"]
            .as_array()
            .unwrap()
            .iter()
            .find(|doc| doc["id"] == "shared-document")
            .unwrap();
        assert_eq!(doc["access"], expected);
    }
    api(
        &f,
        "PUT",
        "/api/admin/sites/shared-document/sharing",
        Some(&owner),
        Some(json!({"visibility":"public","username":"doc-editor","role":"editor"})),
        400,
    )
    .await;
    d["collections"] = json!([{"id":"books","name":"Books","path":"/books","description":"Book notes","templateId":"","fields":[],"items":[{"id":"secret","title":"Secret draft","summary":"Hidden","body":"Private","status":"draft","values":{}}]}]);
    d["name"] = json!("Automatically saved");
    api(
        &f,
        "PUT",
        "/api/admin/sites/shared-document",
        Some(&viewer),
        Some(json!({"revision":1,"definition":d})),
        403,
    )
    .await;
    api(
        &f,
        "PUT",
        "/api/admin/sites/shared-document",
        Some(&editor),
        Some(json!({"revision":1,"definition":d})),
        200,
    )
    .await;
    api(
        &f,
        "PUT",
        "/api/admin/sites/shared-document",
        Some(&editor),
        Some(json!({"revision":1,"definition":d})),
        409,
    )
    .await;
    let saved = api(
        &f,
        "GET",
        "/api/sites/shared-document",
        Some(&viewer),
        None,
        200,
    )
    .await;
    assert_eq!(saved["site"]["name"], "Automatically saved");
    for path in [
        "/api/admin/sites",
        "/api/admin/sites/shared-document",
        "/api/admin/sites/shared-document/preview",
        "/api/admin/sites/shared-document/collaboration",
        "/api/sites/shared-document",
    ] {
        assert!(
            !api(&f, "GET", path, Some(&viewer), None, 200)
                .await
                .to_string()
                .contains("Secret draft"),
            "private entry returned from {path}"
        );
    }
    assert!(
        api(
            &f,
            "GET",
            "/api/admin/sites/shared-document",
            Some(&editor),
            None,
            200
        )
        .await
        .to_string()
        .contains("Secret draft")
    );
    api(
        &f,
        "PUT",
        "/api/admin/sites/shared-document/sharing",
        Some(&editor),
        Some(json!({"visibility":"public"})),
        403,
    )
    .await;
    api(
        &f,
        "PUT",
        "/api/admin/sites/shared-document/sharing",
        Some(&owner),
        Some(json!({"visibility":"public"})),
        200,
    )
    .await;
    api(&f, "GET", "/api/sites/shared-document", None, None, 200).await;
    d["name"] = json!("Latest public changes");
    api(
        &f,
        "PUT",
        "/api/admin/sites/shared-document",
        Some(&editor),
        Some(json!({"revision":2,"definition":d})),
        200,
    )
    .await;
    let public = api(&f, "GET", "/api/sites/shared-document", None, None, 200).await;
    assert_eq!(public["site"]["name"], "Latest public changes");
    // Link-only documents are never advertised by a sitemap or anonymous site index.
    assert!(
        !api(&f, "GET", "/api/sites", None, None, 200)
            .await
            .to_string()
            .contains("shared-document")
    );
    // Simulate upgrading a project with changes that predate automatic publishing.
    sqlx::query("UPDATE site_projects SET draft=jsonb_set(draft,'{name}',to_jsonb('Still private'::text)),revision=revision+1 WHERE id='shared-document'").execute(&f.state.pool).await.unwrap();
    assert_eq!(
        api(&f, "GET", "/api/sites/shared-document", None, None, 200).await["site"]["name"],
        "Latest public changes"
    );
    api(
        &f,
        "PUT",
        "/api/admin/sites/shared-document/sharing",
        Some(&owner),
        Some(json!({"visibility":"restricted"})),
        200,
    )
    .await;
    api(
        &f,
        "PUT",
        "/api/admin/sites/shared-document/sharing",
        Some(&owner),
        Some(json!({"username":"doc-viewer","role":"remove"})),
        200,
    )
    .await;
    api(
        &f,
        "GET",
        "/api/sites/shared-document",
        Some(&viewer),
        None,
        404,
    )
    .await;
    api(&f, "GET", "/api/sites/shared-document", None, None, 404).await;
    let library = api(
        &f,
        "GET",
        "/api/workspace/library",
        Some(&outsider),
        None,
        200,
    )
    .await;
    assert!(
        !library["documents"]
            .as_array()
            .unwrap()
            .iter()
            .any(|v| v["id"] == "shared-document")
    );
    // Saved themes use the same strict document theme contract and optimistic versions.
    let theme_id = Uuid::new_v4();
    let mut theme = d["theme"].clone();
    theme["surfaces"] = json!({"header":{"background":"#112233"}});
    api(
        &f,
        "POST",
        "/api/admin/themes",
        Some(&owner),
        Some(json!({"id":theme_id,"name":"Reusable","theme":theme,"revision":0})),
        200,
    )
    .await;
    api(
        &f,
        "POST",
        "/api/admin/themes",
        Some(&owner),
        Some(json!({"id":theme_id,"name":"Reusable","theme":theme,"revision":0})),
        409,
    )
    .await;
    api(
        &f,
        "POST",
        "/api/admin/themes",
        Some(&viewer),
        Some(json!({"id":Uuid::new_v4(),"name":"Not allowed","theme":theme,"revision":0})),
        403,
    )
    .await;
    // Theme designs belong to the workspace. Signing in through a named owner
    // instead of the recovery credential must not make the saved library vanish.
    api(&f,"POST","/api/accounts/owner",Some(&owner),Some(json!({"username":"theme-owner","displayName":"Theme owner","password":"theme-test-password"})),200).await;
    let (status, headers, _) = raw(
        &f.app,
        "POST",
        "/api/accounts/login",
        None,
        Some(ORIGIN),
        Some(json!({"username":"theme-owner","password":"theme-test-password"})),
        None,
    )
    .await;
    assert_eq!(status, 200);
    let named = headers["set-cookie"]
        .to_str()
        .unwrap()
        .split(';')
        .next()
        .unwrap();
    assert_eq!(
        api(&f, "GET", "/api/themes", Some(named), None, 200).await["themes"][0]["id"],
        json!(theme_id)
    );
    api(
        &f,
        "POST",
        "/api/admin/themes",
        Some(named),
        Some(json!({"id":theme_id,"name":"Updated by named owner","theme":theme,"revision":1})),
        200,
    )
    .await;
    assert_eq!(
        api(&f, "GET", "/api/themes", Some(&owner), None, 200).await["themes"][0]["revision"],
        2
    );
    d["theme"] = theme;
    api(
        &f,
        "PUT",
        "/api/admin/sites/shared-document",
        Some(&editor),
        Some(json!({"revision":4,"definition":d})),
        200,
    )
    .await;
    f.close().await;
}

#[tokio::test]
async fn document_history_groups_tasks_and_restores_without_phantom_versions() {
    let f = Fixture::new(false).await;
    let owner = f.login().await;
    let (editor, _) = collaborator(&f, &owner, "history-editor", "editor").await;
    let (viewer, _) = collaborator(&f, &owner, "history-viewer", "viewer").await;
    let mut d: Value = serde_json::from_str(include_str!("../default-site.json")).unwrap();
    d["id"] = json!("history-room");
    api(
        &f,
        "POST",
        "/api/admin/sites",
        Some(&owner),
        Some(d.clone()),
        200,
    )
    .await;
    for (name, role) in [("history-editor", "editor"), ("history-viewer", "viewer")] {
        api(
            &f,
            "PUT",
            "/api/admin/sites/history-room/sharing",
            Some(&owner),
            Some(json!({"username":name,"role":role})),
            200,
        )
        .await;
    }
    for revision in [1, 2] {
        d["pages"][0]["blocks"][0]["text"] = json!(format!("Writing {revision}"));
        api(
            &f,
            "PUT",
            "/api/admin/sites/history-room",
            Some(&owner),
            Some(json!({"revision":revision,"definition":d})),
            200,
        )
        .await;
    }
    let index = "/api/admin/sites/history-room/versions";
    let history = api(&f, "GET", index, Some(&owner), None, 200).await;
    assert_eq!(history["versions"].as_array().unwrap().len(), 2);
    assert_eq!(history["versions"][0]["revision"], 2);
    assert_eq!(history["versions"][0]["savedRevision"], 3);
    let shown = api(
        &f,
        "GET",
        &(index.to_string() + "/2"),
        Some(&owner),
        None,
        200,
    )
    .await;
    assert_eq!(shown["site"]["pages"][0]["blocks"][0]["text"], "Writing 2");
    api(
        &f,
        "GET",
        &(index.to_string() + "/2"),
        Some(&viewer),
        None,
        403,
    )
    .await;
    api(&f, "GET", index, Some(&viewer), None, 403).await;
    api(&f, "GET", &(index.to_string() + "/2"), None, None, 401).await;
    d["pages"][0]["blocks"][0]["text"] = json!("Another editor");
    api(
        &f,
        "PUT",
        "/api/admin/sites/history-room",
        Some(&editor),
        Some(json!({"revision":3,"definition":d})),
        200,
    )
    .await;
    d["theme"]["background"] = json!("#123456");
    api(
        &f,
        "PUT",
        "/api/admin/sites/history-room",
        Some(&owner),
        Some(json!({"revision":4,"definition":d})),
        200,
    )
    .await;
    // Idle time and the maximum active session length each seal the previous group.
    sqlx::query("UPDATE document_history SET updated_at=now()-interval '3 minutes' WHERE site_id='history-room' AND revision=5").execute(&f.state.pool).await.unwrap();
    d["theme"]["background"] = json!("#234567");
    api(
        &f,
        "PUT",
        "/api/admin/sites/history-room",
        Some(&owner),
        Some(json!({"revision":5,"definition":d})),
        200,
    )
    .await;
    sqlx::query("UPDATE document_history SET created_at=now()-interval '11 minutes' WHERE site_id='history-room' AND revision=6").execute(&f.state.pool).await.unwrap();
    d["theme"]["background"] = json!("#345678");
    api(
        &f,
        "PUT",
        "/api/admin/sites/history-room",
        Some(&owner),
        Some(json!({"revision":6,"definition":d})),
        200,
    )
    .await;
    let before = api(&f, "GET", index, Some(&owner), None, 200).await;
    assert_eq!(before["versions"].as_array().unwrap().len(), 6);
    let restored = api(
        &f,
        "POST",
        "/api/admin/sites/history-room/restore",
        Some(&owner),
        Some(json!({"revision":7,"fromRevision":2,"fromVersionRevision":3})),
        200,
    )
    .await;
    assert_eq!(restored["revision"], 8);
    let restored_definition: Value =
        sqlx::query_scalar("SELECT draft FROM site_projects WHERE id='history-room'")
            .fetch_one(&f.state.pool)
            .await
            .unwrap();
    assert_eq!(restored_definition, shown["site"]);
    let history = api(&f, "GET", index, Some(&owner), None, 200).await;
    assert_eq!(history["versions"].as_array().unwrap().len(), 6);
    assert_eq!(history["versions"][4]["current"], true);
    assert_eq!(history["versions"][4]["restored"], true);
    assert!(
        history["versions"]
            .as_array()
            .unwrap()
            .iter()
            .all(|v| { v["restored"] == json!(v["current"] == true) })
    );
    d = restored["draft"].clone();
    // An unchanged save after a restore cannot create a user-visible version.
    api(
        &f,
        "PUT",
        "/api/admin/sites/history-room",
        Some(&owner),
        Some(json!({"revision":8,"definition":d})),
        200,
    )
    .await;
    assert_eq!(
        api(&f, "GET", index, Some(&owner), None, 200).await["versions"]
            .as_array()
            .unwrap()
            .len(),
        6
    );
    for revision in [9, 10] {
        d["pages"][0]["blocks"][0]["text"] = json!(format!("Resumed writing {revision}"));
        api(
            &f,
            "PUT",
            "/api/admin/sites/history-room",
            Some(&owner),
            Some(json!({"revision":revision,"definition":d})),
            200,
        )
        .await;
    }
    let after = api(&f, "GET", index, Some(&owner), None, 200).await;
    assert_eq!(after["versions"].as_array().unwrap().len(), 7);
    assert_eq!(after["versions"][0]["revision"], 10);
    assert_eq!(after["versions"][0]["savedRevision"], 11);
    // A previewed open version is protected against later background saves.
    api(
        &f,
        "POST",
        "/api/admin/sites/history-room/restore",
        Some(&owner),
        Some(json!({"revision":11,"fromRevision":10,"fromVersionRevision":10})),
        409,
    )
    .await;
    assert_eq!(
        api(
            &f,
            "GET",
            &(index.to_string() + "/2"),
            Some(&owner),
            None,
            200
        )
        .await["site"],
        shown["site"]
    );
    f.close().await;
}
