//! Explicit audio transcription; credentials and recordings never enter site documents.
use crate::*;
use axum::extract::Multipart;
use std::sync::OnceLock;
pub fn routes() -> Router<AppState> {
    Router::new().route(
        "/api/transcription",
        get(status)
            .post(transcribe)
            .layer(DefaultBodyLimit::max(11 * 1024 * 1024)),
    )
}
async fn status(State(s): State<AppState>, h: HeaderMap) -> ApiResult<Json<Value>> {
    accounts::actor(&s, &h).await?;
    Ok(Json(
        json!({"available":std::env::var("OPENAI_API_KEY").is_ok_and(|v|!v.is_empty()),"provider":"OpenAI"}),
    ))
}
async fn transcribe(
    State(s): State<AppState>,
    h: HeaderMap,
    mut form: Multipart,
) -> ApiResult<Json<Value>> {
    origin(&s, &h)?;
    let a = accounts::actor(&s, &h).await?;
    let key = std::env::var("OPENAI_API_KEY")
        .ok()
        .filter(|v| !v.is_empty())
        .ok_or_else(|| bad("Dictation has not been configured for this website"))?;
    static SLOTS: OnceLock<tokio::sync::Semaphore> = OnceLock::new();
    let _slot = SLOTS
        .get_or_init(|| tokio::sync::Semaphore::new(2))
        .try_acquire()
        .map_err(|_| bad("Transcription is busy; try again shortly"))?;
    let mut tx = s.pool.begin().await?;
    sqlx::query("SELECT pg_advisory_xact_lock(hashtextextended($1,783156))")
        .bind(records::principal(&a))
        .execute(&mut *tx)
        .await?;
    sqlx::query("DELETE FROM transcription_requests WHERE created_at<now()-interval '1 day'")
        .execute(&mut *tx)
        .await?;
    let count: i64 =
        sqlx::query_scalar("SELECT count(*) FROM transcription_requests WHERE principal=$1")
            .bind(records::principal(&a))
            .fetch_one(&mut *tx)
            .await?;
    records::require(count < 30, "Daily dictation limit reached (30 recordings)")?;
    sqlx::query("INSERT INTO transcription_requests(principal) VALUES($1)")
        .bind(records::principal(&a))
        .execute(&mut *tx)
        .await?;
    tx.commit().await?;
    let field = form
        .next_field()
        .await
        .map_err(|_| bad("Choose an audio recording"))?
        .ok_or_else(|| bad("Choose an audio recording"))?;
    records::require(field.name() == Some("audio"), "Choose an audio recording")?;
    let mime = field
        .content_type()
        .unwrap_or("")
        .split(';')
        .next()
        .unwrap_or("")
        .to_string();
    let ext = match mime.as_str() {
        "audio/webm" | "video/webm" => "webm",
        "audio/ogg" => "ogg",
        "audio/mp4" => "mp4",
        "audio/mpeg" => "mp3",
        "audio/wav" => "wav",
        _ => return Err(bad("Unsupported audio recording format")),
    };
    let bytes = field
        .bytes()
        .await
        .map_err(|_| bad("Recording is too large"))?;
    records::require(
        !bytes.is_empty() && bytes.len() <= 10 * 1024 * 1024,
        "Recording must be under 10 MiB",
    )?;
    records::require(
        form.next_field()
            .await
            .map_err(|_| bad("Invalid recording"))?
            .is_none(),
        "Send one recording at a time",
    )?;
    let boundary = format!("inbetween{}", Uuid::new_v4().simple());
    let mut body=format!("--{boundary}\r\nContent-Disposition: form-data; name=\"model\"\r\n\r\ngpt-4o-transcribe\r\n--{boundary}\r\nContent-Disposition: form-data; name=\"file\"; filename=\"recording.{ext}\"\r\nContent-Type: {mime}\r\n\r\n").into_bytes();
    body.extend_from_slice(&bytes);
    body.extend_from_slice(format!("\r\n--{boundary}--\r\n").as_bytes());
    let response=reqwest::Client::builder().https_only(true).redirect(reqwest::redirect::Policy::none()).timeout(Duration::from_secs(18)).build().map_err(|_|bad("Transcription is unavailable"))?.post("https://api.openai.com/v1/audio/transcriptions").bearer_auth(key).header("content-type",format!("multipart/form-data; boundary={boundary}")).body(body).send().await.map_err(|_|bad("Transcription timed out or could not connect; your recording is still in this browser"))?;
    records::require(
        response.status().is_success(),
        "The transcription provider declined the request; check server configuration and usage limits",
    )?;
    let mut response = response;
    let mut result = Vec::new();
    while let Some(chunk) = response
        .chunk()
        .await
        .map_err(|_| bad("Transcription response failed"))?
    {
        records::require(
            result.len() + chunk.len() <= 128 * 1024,
            "Transcription response too large",
        )?;
        result.extend_from_slice(&chunk);
    }
    let value: Value =
        serde_json::from_slice(&result).map_err(|_| bad("Invalid transcription response"))?;
    let text = value["text"]
        .as_str()
        .ok_or_else(|| bad("No transcription was returned"))?;
    records::require(text.chars().count() <= 20000, "Transcript is too long")?;
    Ok(Json(json!({"text":text})))
}
