use crate::*;
use axum::{
    extract::{Multipart, Path},
    routing::get,
};
use image::ImageDecoder;
pub fn routes() -> Router<AppState> {
    Router::new()
        .route(
            "/api/admin/media",
            post(upload).layer(DefaultBodyLimit::max(13 * 1024 * 1024)),
        )
        .route("/api/media/{id}", get(read))
}
async fn upload(
    State(s): State<AppState>,
    h: HeaderMap,
    ApiQuery(scope): ApiQuery<accounts::UploadScope>,
    mut multipart: Multipart,
) -> ApiResult<Json<Value>> {
    origin(&s, &h)?;
    let (site, principal) = records::upload_scope(&s, &h, scope.site, scope.resource).await?;
    let field = multipart
        .next_field()
        .await
        .map_err(|_| bad("Invalid multipart upload"))?
        .ok_or_else(|| bad("Choose an image"))?;
    let bytes = field
        .bytes()
        .await
        .map_err(|_| bad("Image exceeds the upload limit"))?;
    if bytes.len() > 12 * 1024 * 1024 || bytes.is_empty() {
        return Err(bad("Image must be at most 12 MiB"));
    }
    if multipart
        .next_field()
        .await
        .map_err(|_| bad("Invalid upload"))?
        .is_some()
    {
        return Err(bad("Upload exactly one file"));
    }
    store_image(&s, bytes.to_vec(), site, scope.resource, principal).await
}
pub(crate) async fn store_image(
    s: &AppState,
    bytes: Vec<u8>,
    site: Option<String>,
    resource: Option<Uuid>,
    principal: Option<String>,
) -> ApiResult<Json<Value>> {
    if bytes.is_empty() || bytes.len() > 12 * 1024 * 1024 {
        return Err(bad("Image must be at most 12 MiB"));
    }
    let _slot = s
        .image_slots
        .acquire()
        .await
        .map_err(|_| bad("Image service unavailable"))?;
    let (full, thumb) =
        tokio::task::spawn_blocking(move || -> Result<(Vec<u8>, Vec<u8>), String> {
            let mut reader = image::ImageReader::new(std::io::Cursor::new(bytes))
                .with_guessed_format()
                .map_err(|_| "Invalid image")?;
            if !matches!(
                reader.format(),
                Some(image::ImageFormat::Png | image::ImageFormat::Jpeg | image::ImageFormat::WebP)
            ) {
                return Err("Use a JPEG, PNG or WebP image".into());
            }
            let mut limits = image::Limits::default();
            limits.max_image_width = Some(8192);
            limits.max_image_height = Some(8192);
            limits.max_alloc = Some(128 * 1024 * 1024);
            reader.limits(limits);
            let mut decoder = reader
                .into_decoder()
                .map_err(|_| "Image dimensions or data are invalid")?;
            let orientation = decoder.orientation().map_err(|_| "Invalid orientation")?;
            let mut image = image::DynamicImage::from_decoder(decoder)
                .map_err(|_| "Image could not be decoded")?;
            image.apply_orientation(orientation);
            // Bound large artwork without enlarging small originals or thumbnails.
            let image = if image.width() > 2048 || image.height() > 2048 {
                image.thumbnail(2048, 2048).to_rgb8()
            } else {
                image.to_rgb8()
            };
            let thumb = if image.width() > 512 || image.height() > 512 {
                image::imageops::thumbnail(&image, 512, 512)
            } else {
                image.clone()
            };
            let mut full = vec![];
            let mut small = vec![];
            image::codecs::jpeg::JpegEncoder::new_with_quality(&mut full, 85)
                .encode_image(&image)
                .map_err(|_| "Cannot encode image")?;
            image::codecs::jpeg::JpegEncoder::new_with_quality(&mut small, 80)
                .encode_image(&thumb)
                .map_err(|_| "Cannot encode preview")?;
            Ok((full, small))
        })
        .await
        .map_err(|_| bad("Image processing failed"))?
        .map_err(|e| bad(&e))?;
    let id = Uuid::new_v4();
    let path = s.config.upload_dir.join(format!("{id}.jpg"));
    let preview = s.config.upload_dir.join(format!("{id}-thumb.jpg"));
    if tokio::fs::write(&path, full).await.is_err()
        || tokio::fs::write(&preview, thumb).await.is_err()
    {
        let _ = tokio::fs::remove_file(&path).await;
        let _ = tokio::fs::remove_file(&preview).await;
        return Err(ApiError(
            StatusCode::SERVICE_UNAVAILABLE,
            "Image storage unavailable".into(),
        ));
    }
    if let Err(e) = sqlx::query(
        "INSERT INTO media(id,site_id,app_resource_id,app_principal) VALUES($1,$2,$3,$4)",
    )
    .bind(id)
    .bind(site)
    .bind(resource)
    .bind(principal)
    .execute(&s.pool)
    .await
    {
        let _ = tokio::fs::remove_file(path).await;
        let _ = tokio::fs::remove_file(preview).await;
        return Err(e.into());
    }
    Ok(Json(json!({"id":id,"imageUrl":format!("/api/media/{id}")})))
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Preview {
    thumb: Option<bool>,
}
async fn read(
    State(s): State<AppState>,
    h: HeaderMap,
    Path(id): Path<String>,
    ApiQuery(q): ApiQuery<Preview>,
) -> ApiResult<Response> {
    let id = Uuid::parse_str(&id).map_err(|_| missing())?;
    let url = format!("/api/media/{id}");
    let public:bool=sqlx::query_scalar("SELECT EXISTS(SELECT 1 FROM documents WHERE data->>'status'='published' AND data->>'imageUrl'=$1)").bind(url).fetch_one(&s.pool).await?;
    let public =
        public || site_builder::public_reference(&s.pool, &format!("/api/media/{id}")).await?;
    if !public {
        records::private_asset(&s, &h, "media", id).await?;
        let (scope, application): (Option<String>, bool) =
            sqlx::query_as("SELECT site_id,app_resource_id IS NOT NULL FROM media WHERE id=$1")
                .bind(id)
                .fetch_optional(&s.pool)
                .await?
                .ok_or_else(missing)?;
        if !crate::document_access::asset_visible(&s, &h, &format!("/api/media/{id}")).await? {
            accounts::private_media(&s, &h, scope.as_deref(), application).await?;
        }
    }
    let exists: bool = sqlx::query_scalar("SELECT EXISTS(SELECT 1 FROM media WHERE id=$1)")
        .bind(id)
        .fetch_one(&s.pool)
        .await?;
    if !exists {
        return Err(missing());
    }
    let path = s.config.upload_dir.join(if q.thumb.unwrap_or(false) {
        format!("{id}-thumb.jpg")
    } else {
        format!("{id}.jpg")
    });
    let bytes = tokio::fs::read(path).await.map_err(|_| {
        ApiError(
            StatusCode::SERVICE_UNAVAILABLE,
            "Image storage unavailable".into(),
        )
    })?;
    Ok(([(header::CONTENT_TYPE, "image/jpeg")], bytes).into_response())
}
