//! Bounded audio/video uploads and authenticated, seekable byte-range playback.
use crate::*;
use axum::{
    body::Body,
    extract::{Multipart, Path},
    http::HeaderValue,
};
use sqlx::Row;
use tokio::io::{AsyncReadExt, AsyncSeekExt};
use tokio_util::io::ReaderStream;
const MAX: usize = 64 * 1024 * 1024;
pub fn routes() -> Router<AppState> {
    Router::new()
        .route(
            "/api/admin/assets",
            post(upload).layer(DefaultBodyLimit::max(MAX + 1024 * 1024)),
        )
        .route("/api/assets/{id}", get(read))
}
pub(crate) fn extension(mime: &str) -> &str {
    match mime {
        "video/mp4" | "audio/mp4" => "mp4",
        "audio/mpeg" => "mp3",
        "audio/ogg" => "ogg",
        "audio/wav" => "wav",
        _ => "webm",
    }
}
async fn upload(
    State(s): State<AppState>,
    h: HeaderMap,
    ApiQuery(scope): ApiQuery<accounts::UploadScope>,
    mut form: Multipart,
) -> ApiResult<Json<Value>> {
    origin(&s, &h)?;
    let (site, principal) = records::upload_scope(&s, &h, scope.site, scope.resource).await?;
    let _slot = s
        .image_slots
        .acquire()
        .await
        .map_err(|_| bad("Upload service unavailable"))?;
    let field = form
        .next_field()
        .await
        .map_err(|_| bad("Invalid video upload"))?
        .ok_or_else(|| bad("Choose a video"))?;
    let bytes = field
        .bytes()
        .await
        .map_err(|_| bad("Video exceeds 64 MiB"))?;
    require_size(&bytes)?;
    if form
        .next_field()
        .await
        .map_err(|_| bad("Invalid upload"))?
        .is_some()
    {
        return Err(bad("Upload exactly one video"));
    }
    let mime = if bytes.starts_with(b"ID3")
        || (bytes.len() > 2 && bytes[0] == 0xff && bytes[1] & 0xe0 == 0xe0)
    {
        "audio/mpeg"
    } else if bytes.starts_with(b"OggS")
        && (bytes[..bytes.len().min(4096)]
            .windows(8)
            .any(|v| v == b"OpusHead")
            || bytes[..bytes.len().min(4096)]
                .windows(7)
                .any(|v| v == b"\x01vorbis"))
    {
        "audio/ogg"
    } else if bytes.len() >= 12 && &bytes[..4] == b"RIFF" && &bytes[8..12] == b"WAVE" {
        "audio/wav"
    } else if bytes.len() >= 12 && &bytes[4..8] == b"ftyp" && &bytes[8..12] == b"M4A " {
        "audio/mp4"
    } else if bytes.len() >= 12
        && &bytes[4..8] == b"ftyp"
        && [b"isom", b"iso2", b"mp41", b"mp42", b"avc1", b"M4V "]
            .iter()
            .any(|brand| brand.as_slice() == &bytes[8..12])
    {
        "video/mp4"
    } else if bytes.starts_with(&[0x1a, 0x45, 0xdf, 0xa3])
        && bytes[..bytes.len().min(4096)]
            .windows(4)
            .any(|v| v == b"webm")
    {
        "video/webm"
    } else {
        return Err(bad("Choose MP4/WebM video or MP3/Ogg/WAV/M4A audio"));
    };
    let id = Uuid::new_v4();
    let path = s
        .config
        .upload_dir
        .join(format!("{id}.{}", extension(mime)));
    let temporary = s.config.upload_dir.join(format!("{id}.upload"));
    tokio::fs::write(&temporary, &bytes)
        .await
        .map_err(|_| bad("Video storage unavailable"))?;
    tokio::fs::rename(&temporary, &path)
        .await
        .map_err(|_| bad("Video storage unavailable"))?;
    if let Err(e) =
        sqlx::query("INSERT INTO video_assets(id,mime,bytes,site_id,app_resource_id,app_principal) VALUES($1,$2,$3,$4,$5,$6)")
            .bind(id)
            .bind(mime)
            .bind(bytes.len() as i64)
            .bind(site)
            .bind(scope.resource).bind(principal)
            .execute(&s.pool)
            .await
    {
        let _ = tokio::fs::remove_file(path).await;
        return Err(e.into());
    }
    Ok(Json(
        json!({"videoUrl":format!("/api/assets/{id}"),"audioUrl":format!("/api/assets/{id}"),"bytes":bytes.len(),"mime":mime}),
    ))
}
fn require_size(bytes: &[u8]) -> ApiResult<()> {
    if bytes.is_empty() || bytes.len() > MAX {
        Err(bad("Videos must be 1 byte–64 MiB"))
    } else {
        Ok(())
    }
}
pub fn byte_range(raw: &str, size: u64) -> Option<(u64, u64)> {
    let range = raw.strip_prefix("bytes=")?;
    if range.contains(',') {
        return None;
    }
    let (start, end) = range.split_once('-')?;
    if start.is_empty() {
        let suffix = end.parse::<u64>().ok()?;
        if suffix == 0 {
            return None;
        }
        return Some((size.saturating_sub(suffix), size.checked_sub(1)?));
    }
    let start = start.parse::<u64>().ok()?;
    let end = if end.is_empty() {
        size.checked_sub(1)?
    } else {
        end.parse::<u64>().ok()?.min(size.checked_sub(1)?)
    };
    (start <= end && start < size).then_some((start, end))
}
async fn read(
    State(s): State<AppState>,
    h: HeaderMap,
    Path(id): Path<String>,
) -> ApiResult<Response> {
    let id = Uuid::parse_str(&id).map_err(|_| missing())?;
    let url = format!("/api/assets/{id}");
    let row =
        sqlx::query("SELECT mime,bytes,site_id,app_resource_id FROM video_assets WHERE id=$1")
            .bind(id)
            .fetch_optional(&s.pool)
            .await?
            .ok_or_else(missing)?;
    if !site_builder::public_reference(&s.pool, &url).await? {
        records::private_asset(&s, &h, "video_assets", id).await?;
        let scope: Option<String> = row.get("site_id");
        if !crate::document_access::asset_visible(&s, &h, &format!("/api/assets/{id}")).await? {
            accounts::private_media(
                &s,
                &h,
                scope.as_deref(),
                row.get::<Option<Uuid>, _>("app_resource_id").is_some(),
            )
            .await?;
        }
    }
    let mime: String = row.get("mime");
    let size = row.get::<i64, _>("bytes") as u64;
    let etag = format!("\"{id}\"");
    let range = h
        .get(header::RANGE)
        .and_then(|v| v.to_str().ok())
        .filter(|_| {
            h.get(header::IF_RANGE)
                .is_none_or(|v| v.as_bytes() == etag.as_bytes())
        });
    let (start, end, status) = if let Some(raw) = range {
        match byte_range(raw, size) {
            Some((a, b)) => (a, b, StatusCode::PARTIAL_CONTENT),
            None => {
                let mut response = StatusCode::RANGE_NOT_SATISFIABLE.into_response();
                response.headers_mut().insert(
                    header::CONTENT_RANGE,
                    HeaderValue::from_str(&format!("bytes */{size}"))
                        .map_err(|_| bad("Invalid range"))?,
                );
                return Ok(response);
            }
        }
    } else {
        (0, size - 1, StatusCode::OK)
    };
    let mut file = tokio::fs::File::open(
        s.config
            .upload_dir
            .join(format!("{id}.{}", extension(&mime))),
    )
    .await
    .map_err(|_| bad("Video storage unavailable"))?;
    file.seek(std::io::SeekFrom::Start(start))
        .await
        .map_err(|_| bad("Video storage unavailable"))?;
    let mut response = Response::builder()
        .status(status)
        .header(header::CONTENT_TYPE, mime)
        .header(header::CONTENT_LENGTH, (end - start + 1).to_string())
        .header(header::ACCEPT_RANGES, "bytes")
        .header(header::ETAG, etag);
    if status == StatusCode::PARTIAL_CONTENT {
        response = response.header(header::CONTENT_RANGE, format!("bytes {start}-{end}/{size}"));
    }
    response
        .body(Body::from_stream(ReaderStream::new(
            file.take(end - start + 1),
        )))
        .map_err(|_| bad("Video unavailable"))
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn ranges_are_bounded_and_support_browser_seeking() {
        assert_eq!(byte_range("bytes=2-5", 10), Some((2, 5)));
        assert_eq!(byte_range("bytes=-4", 10), Some((6, 9)));
        assert_eq!(byte_range("bytes=2-", 10), Some((2, 9)));
        assert_eq!(byte_range("bytes=0-99", 10), Some((0, 9)));
        for raw in [
            "bytes=20-",
            "bytes=7-2",
            "bytes=-0",
            "bytes=0-1,4-5",
            "garbage",
        ] {
            assert_eq!(byte_range(raw, 10), None);
        }
    }
}
