//! Explicit, cached public catalogue lookups. Provider adapters never run on a schedule.
use crate::*;
use scraper::Html;
use std::sync::OnceLock;
#[derive(Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct Attachment {
    pub kind: String,
    pub provider: String,
    pub external_id: String,
    pub url: String,
    pub credit: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub artwork_url: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub lyrics_source: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub playback: Option<Playback>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub statement: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub snippets: Option<Snippets>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub difficulty: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub topics: Option<Vec<String>>,
}
#[derive(Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct Playback {
    pub kind: String,
    pub url: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub duration_ms: Option<i64>,
}
#[derive(Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Snippets {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub python: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub cpp: Option<String>,
}
#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Candidate {
    pub id: Uuid,
    pub title: String,
    pub summary: String,
    pub author: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub year: Option<i32>,
    pub catalog: Attachment,
}
fn text(v: &str, min: usize, max: usize) -> bool {
    !v.contains('\0') && v.trim().chars().count() >= min && v.chars().count() <= max
}
pub fn https(raw: &str) -> bool {
    records::web_link(raw) && url::Url::parse(raw).is_ok_and(|u| u.port().is_none())
}
pub fn preview(raw: &str) -> bool {
    https(raw)
        && url::Url::parse(raw).is_ok_and(|u| {
            ["audio-ssl.itunes.apple.com", "audio.itunes.apple.com"]
                .contains(&u.host_str().unwrap_or(""))
                && [".m4a", ".mp3", ".aac"]
                    .iter()
                    .any(|e| u.path().to_ascii_lowercase().ends_with(e))
        })
}
pub fn soundcloud(raw: &str) -> bool {
    https(raw)
        && url::Url::parse(raw).is_ok_and(|u| {
            ["soundcloud.com", "www.soundcloud.com"].contains(&u.host_str().unwrap_or(""))
                && u.query().is_none()
                && u.fragment().is_none()
                && u.path().strip_prefix('/').is_some_and(|p| {
                    let parts = p
                        .strip_suffix('/')
                        .unwrap_or(p)
                        .split('/')
                        .collect::<Vec<_>>();
                    parts.len() == 2 && parts.iter().all(|v| !v.is_empty())
                })
        })
}
pub fn validate(a: &Attachment) -> ApiResult<()> {
    records::require(
        ["film", "music", "image", "problem"].contains(&a.kind.as_str())
            && ["apple", "tmdb", "commons", "leetcode", "web"].contains(&a.provider.as_str())
            && text(&a.external_id, 1, 200)
            && https(&a.url)
            && text(&a.credit, 0, 500)
            && a.artwork_url.as_deref().is_none_or(https)
            && a.lyrics_source.as_deref().is_none_or(https)
            && a.statement.as_deref().is_none_or(|v| text(v, 0, 20000))
            && a.difficulty
                .as_deref()
                .is_none_or(|v| ["Easy", "Medium", "Hard"].contains(&v)),
        "Invalid catalogue metadata",
    )?;
    if let Some(p) = &a.playback {
        records::require(
            (p.kind == "preview" && preview(&p.url)
                || p.kind == "soundcloud" && soundcloud(&p.url))
                && p.duration_ms.is_none_or(|v| (0..=86400000).contains(&v)),
            "Unsupported playback URL",
        )?;
    }
    if let Some(s) = &a.snippets {
        records::require(
            [s.python.as_deref(), s.cpp.as_deref()]
                .into_iter()
                .flatten()
                .all(|s| text(s, 0, 20000)),
            "Starter code is too large",
        )?;
    }
    if let Some(t) = &a.topics {
        records::require(
            t.len() <= 20 && t.iter().all(|v| text(v, 1, 80)),
            "Invalid problem topics",
        )?;
    }
    Ok(())
}
pub fn approved_image(raw: &str) -> bool {
    https(raw)
        && url::Url::parse(raw).is_ok_and(|u| {
            let h = u.host_str().unwrap_or("");
            [
                "image.tmdb.org",
                "upload.wikimedia.org",
                "i1.sndcdn.com",
                "i.pinimg.com",
            ]
            .contains(&h)
                || (1..=5).any(|n| {
                    h == format!("is{n}-ssl.mzstatic.com") || h == format!("is{n}.mzstatic.com")
                })
        })
}
fn api_host(host: &str) -> bool {
    [
        "itunes.apple.com",
        "api.themoviedb.org",
        "commons.wikimedia.org",
        "lrclib.net",
        "leetcode.com",
    ]
    .contains(&host)
}
/// Only fixed provider hosts or known image CDNs use the environment-aware HTTPS client.
/// Arbitrary-page crawling retains sources.rs's DNS-pinned/robots-aware transport.
pub async fn fetch(raw: &str, body: Option<Value>, image: bool) -> ApiResult<(String, Vec<u8>)> {
    let u = url::Url::parse(raw).map_err(|_| bad("Invalid provider address"))?;
    records::require(
        https(raw)
            && if image {
                approved_image(raw)
            } else {
                api_host(u.host_str().unwrap_or(""))
            },
        "Unsupported provider host",
    )?;
    let client = reqwest::Client::builder()
        .https_only(true)
        .redirect(reqwest::redirect::Policy::none())
        .timeout(Duration::from_secs(12))
        .build()
        .map_err(|_| bad("Provider client unavailable"))?;
    let mut request = if let Some(body) = body {
        client
            .post(u.clone())
            .header("Content-Type", "application/json")
            .body(body.to_string())
    } else {
        client.get(u.clone())
    };
    request = request
        .header(
            "User-Agent",
            "InBetweenCatalog/1.0 (+https://michaelfan.dev)",
        )
        .header(
            "Accept",
            if image {
                "image/jpeg,image/png,image/webp"
            } else {
                "application/json"
            },
        );
    if u.host_str() == Some("api.themoviedb.org") {
        let key = std::env::var("TMDB_API_TOKEN")
            .map_err(|_| bad("Configure TMDB_API_TOKEN to search the film catalogue"))?;
        request = request.bearer_auth(key);
    }
    let mut response = request.send().await.map_err(|_| {
        bad("The provider could not be reached. Try again later or enter the details manually.")
    })?;
    if !response.status().is_success() {
        return Err(bad(if response.status().as_u16() == 429 {
            "Provider rate limit reached. Wait before retrying."
        } else {
            "Provider declined this request. Use a public link or enter the details manually."
        }));
    }
    let mime = response
        .headers()
        .get("content-type")
        .and_then(|v| v.to_str().ok())
        .unwrap_or("")
        .to_ascii_lowercase();
    let max = if image {
        8 * 1024 * 1024
    } else {
        4 * 1024 * 1024
    };
    records::require(
        response.content_length().is_none_or(|n| n <= max as u64),
        "Provider response is too large",
    )?;
    let mut bytes = Vec::new();
    while let Some(chunk) = response
        .chunk()
        .await
        .map_err(|_| bad("Provider response interrupted"))?
    {
        records::require(
            bytes.len() + chunk.len() <= max,
            "Provider response is too large",
        )?;
        bytes.extend_from_slice(&chunk);
    }
    Ok((mime, bytes))
}
async fn json_fetch(url: &str, body: Option<Value>) -> ApiResult<Value> {
    let (mime, data) = fetch(url, body, false).await?;
    records::require(mime.contains("json"), "Provider did not return metadata")?;
    serde_json::from_slice(&data).map_err(|_| bad("Invalid provider response"))
}
fn short(v: &str, max: usize) -> String {
    v.chars()
        .filter(|c| *c != '\0')
        .take(max)
        .collect::<String>()
}
fn value(v: &Value, k: &str, max: usize) -> String {
    short(v[k].as_str().unwrap_or(""), max)
}
fn attachment(kind: &str, provider: &str, id: String, url: String, credit: String) -> Attachment {
    Attachment {
        kind: kind.into(),
        provider: provider.into(),
        external_id: id,
        url,
        credit,
        artwork_url: None,
        lyrics_source: None,
        playback: None,
        statement: None,
        snippets: None,
        difficulty: None,
        topics: None,
    }
}
pub fn apple(data: &Value, kind: &str) -> Vec<Candidate> {
    data["results"]
        .as_array()
        .into_iter()
        .flatten()
        .filter(|v| {
            if kind == "film" {
                v["kind"] == "feature-movie"
            } else {
                v["kind"] == "song"
            }
        })
        .take(12)
        .filter_map(|v| {
            let url = value(v, "trackViewUrl", 2000);
            if !https(&url) {
                return None;
            }
            let mut a = attachment(
                kind,
                "apple",
                v["trackId"].to_string(),
                url,
                "Apple catalogue · artwork and previews belong to their respective owners".into(),
            );
            let art = value(v, "artworkUrl100", 2000).replace("100x100bb", "600x600bb");
            if approved_image(&art) {
                a.artwork_url = Some(art);
            }
            let preview_url = value(v, "previewUrl", 2000);
            if kind == "music" && preview(&preview_url) {
                a.playback = Some(Playback {
                    kind: "preview".into(),
                    url: preview_url,
                    duration_ms: None,
                });
            }
            Some(Candidate {
                id: Uuid::new_v4(),
                title: value(v, "trackName", 180),
                summary: value(v, "longDescription", 2000),
                author: value(v, "artistName", 200),
                year: v["releaseDate"]
                    .as_str()
                    .and_then(|s| s.get(..4))
                    .and_then(|s| s.parse().ok()),
                catalog: a,
            })
        })
        .collect()
}
pub fn tmdb(data: &Value) -> Vec<Candidate> {
    data["results"]
        .as_array()
        .into_iter()
        .flatten()
        .take(12)
        .map(|v| {
            let id = v["id"].to_string();
            let mut a = attachment(
                "film",
                "tmdb",
                id.clone(),
                format!("https://www.themoviedb.org/movie/{id}"),
                "TMDB · This product uses the TMDB API but is not endorsed or certified by TMDB."
                    .into(),
            );
            if let Some(path) = v["poster_path"]
                .as_str()
                .filter(|s| s.starts_with('/') && !s.contains(".."))
            {
                a.artwork_url = Some(format!("https://image.tmdb.org/t/p/w780{path}"));
            }
            Candidate {
                id: Uuid::new_v4(),
                title: value(v, "title", 180),
                summary: value(v, "overview", 2000),
                author: String::new(),
                year: v["release_date"]
                    .as_str()
                    .and_then(|s| s.get(..4))
                    .and_then(|s| s.parse().ok()),
                catalog: a,
            }
        })
        .collect()
}
fn plain_html(s: &str) -> String {
    Html::parse_fragment(s)
        .root_element()
        .text()
        .collect::<Vec<_>>()
        .join(" ")
}
pub fn commons(data: &Value) -> Vec<Candidate> {
    data["query"]["pages"]
        .as_object()
        .into_iter()
        .flat_map(|o| o.values())
        .filter_map(|v| {
            let info = &v["imageinfo"][0];
            let image = info["thumburl"].as_str().or_else(|| info["url"].as_str())?;
            if !approved_image(image)
                || !matches!(
                    info["mime"].as_str(),
                    Some("image/jpeg" | "image/png" | "image/webp")
                )
            {
                return None;
            }
            let url = info["descriptionurl"].as_str()?.to_string();
            let meta = &info["extmetadata"];
            let credit = short(
                &format!(
                    "{} · {} · Wikimedia Commons",
                    plain_html(
                        meta["Artist"]["value"]
                            .as_str()
                            .unwrap_or("See source for creator")
                    ),
                    plain_html(
                        meta["LicenseShortName"]["value"]
                            .as_str()
                            .unwrap_or("See source licence")
                    )
                ),
                500,
            );
            let mut a = attachment("image", "commons", v["pageid"].to_string(), url, credit);
            a.artwork_url = Some(image.into());
            Some(Candidate {
                id: Uuid::new_v4(),
                title: short(
                    v["title"]
                        .as_str()
                        .unwrap_or("Image")
                        .trim_start_matches("File:"),
                    180,
                ),
                summary: short(
                    &plain_html(meta["ImageDescription"]["value"].as_str().unwrap_or("")),
                    2000,
                ),
                author: String::new(),
                year: None,
                catalog: a,
            })
        })
        .take(12)
        .collect()
}
fn statement(html: &str) -> String {
    let reflow = html
        .replace("</p>", "\n\n")
        .replace("<br>", "\n")
        .replace("<br />", "\n")
        .replace("</li>", "\n")
        .replace("<pre>", "\n\n```\n")
        .replace("</pre>", "\n```\n\n");
    short(
        &Html::parse_fragment(&reflow)
            .root_element()
            .text()
            .collect::<String>(),
        20000,
    )
}
async fn problem(slug: &str) -> ApiResult<Candidate> {
    records::require(
        !slug.is_empty()
            && slug.len() <= 150
            && slug.bytes().all(|c| c.is_ascii_alphanumeric() || c == b'-'),
        "Use a canonical problem title or LeetCode link",
    )?;
    let data=json_fetch("https://leetcode.com/graphql/",Some(json!({"query":"query ($slug: String!) { question(titleSlug:$slug) { title titleSlug difficulty isPaidOnly content topicTags {name} codeSnippets {langSlug code} } }","variables":{"slug":slug}}))).await?;
    let q = &data["data"]["question"];
    records::require(
        q.is_object() && q["isPaidOnly"] == false,
        "Only public, freely accessible problem statements can be imported",
    )?;
    let title = value(q, "title", 180);
    records::require(!title.is_empty(), "Problem was not found")?;
    let mut a = attachment(
        "problem",
        "leetcode",
        slug.into(),
        format!("https://leetcode.com/problems/{slug}/"),
        "Problem statement and starter signatures: LeetCode. Personal solution notes are yours."
            .into(),
    );
    a.statement = Some(statement(q["content"].as_str().unwrap_or("")));
    a.difficulty = q["difficulty"].as_str().map(str::to_owned);
    a.topics = Some(
        q["topicTags"]
            .as_array()
            .into_iter()
            .flatten()
            .filter_map(|v| v["name"].as_str().map(|s| short(s, 80)))
            .take(20)
            .collect(),
    );
    let snippets = q["codeSnippets"].as_array();
    let code = |slug: &str| {
        snippets
            .into_iter()
            .flatten()
            .find(|s| s["langSlug"] == slug)
            .and_then(|s| s["code"].as_str())
            .map(|s| short(s, 20000))
    };
    a.snippets = Some(Snippets {
        python: code("python3"),
        cpp: code("cpp"),
    });
    Ok(Candidate {
        id: Uuid::new_v4(),
        title,
        summary: "Public problem with Python and C++ starter code".into(),
        author: "LeetCode".into(),
        year: None,
        catalog: a,
    })
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Search {
    kind: String,
    query: String,
}
pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/api/admin/catalogue/search", post(search))
        .route("/api/admin/catalogue/image", post(image))
        .route("/api/admin/catalogue/detail", post(detail))
        .route("/api/admin/catalogue/lyrics", post(lyrics))
}
async fn rate(s: &AppState, h: &HeaderMap) -> ApiResult<accounts::Actor> {
    origin(s, h)?;
    let actor = accounts::actor(s, h).await?;
    let mut tx = s.pool.begin().await?;
    sqlx::query("SELECT pg_advisory_xact_lock(783148)")
        .execute(&mut *tx)
        .await?;
    sqlx::query("DELETE FROM catalogue_requests WHERE created_at<now()-interval '1 hour'")
        .execute(&mut *tx)
        .await?;
    let count: i64 = sqlx::query_scalar(
        "SELECT count(*) FROM catalogue_requests WHERE created_at>now()-interval '1 minute'",
    )
    .fetch_one(&mut *tx)
    .await?;
    if count >= 20 {
        return Err(ApiError(
            StatusCode::TOO_MANY_REQUESTS,
            "Wait a minute before another lookup".into(),
        ));
    }
    sqlx::query("INSERT INTO catalogue_requests(id,principal) VALUES($1,$2)")
        .bind(Uuid::new_v4())
        .bind(records::principal(&actor))
        .execute(&mut *tx)
        .await?;
    tx.commit().await?;
    Ok(actor)
}
fn slots() -> &'static tokio::sync::Semaphore {
    static S: OnceLock<tokio::sync::Semaphore> = OnceLock::new();
    S.get_or_init(|| tokio::sync::Semaphore::new(2))
}
async fn cached(s: &AppState, key: &str) -> ApiResult<Option<Value>> {
    Ok(
        sqlx::query_scalar("SELECT data FROM catalogue_cache WHERE key=$1 AND expires_at>now()")
            .bind(key)
            .fetch_optional(&s.pool)
            .await?,
    )
}
async fn cache(s: &AppState, key: &str, data: &Value) -> ApiResult<()> {
    sqlx::query("DELETE FROM catalogue_cache WHERE expires_at<now()")
        .execute(&s.pool)
        .await?;
    sqlx::query("INSERT INTO catalogue_cache(key,data,expires_at) VALUES($1,$2,now()+interval '24 hours') ON CONFLICT(key) DO UPDATE SET data=excluded.data,expires_at=excluded.expires_at").bind(key).bind(data).execute(&s.pool).await?;
    sqlx::query("DELETE FROM catalogue_cache WHERE key NOT IN (SELECT key FROM catalogue_cache ORDER BY expires_at DESC LIMIT 1000)").execute(&s.pool).await?;
    Ok(())
}
async fn search(
    State(s): State<AppState>,
    h: HeaderMap,
    ApiJson(input): ApiJson<Search>,
) -> ApiResult<Json<Value>> {
    rate(&s, &h).await?;
    records::require(
        ["film", "music", "image", "problem"].contains(&input.kind.as_str())
            && text(&input.query, 2, 150),
        "Choose a search type and 2–150 characters",
    )?;
    let key = hash(&format!(
        "search-v1:{}:{}:{}",
        input.kind,
        input.query.trim().to_lowercase(),
        input.kind == "film" && std::env::var("TMDB_API_TOKEN").is_ok_and(|v| !v.is_empty())
    ));
    if let Some(v) = cached(&s, &key).await? {
        return Ok(Json(
            json!({"results":v,"cached":true,"notice":"Cached results; no provider request was needed."}),
        ));
    }
    let _slot = slots()
        .try_acquire()
        .map_err(|_| bad("Two lookups are already running; try again shortly"))?;
    let q = input.query.trim();
    let mut notice = String::new();
    let results = match input.kind.as_str() {
        "film" if std::env::var("TMDB_API_TOKEN").is_ok_and(|v| !v.is_empty()) => {
            let mut u = url::Url::parse("https://api.themoviedb.org/3/search/movie").unwrap();
            u.query_pairs_mut()
                .append_pair("query", q)
                .append_pair("include_adult", "false");
            tmdb(&json_fetch(u.as_str(), None).await?)
        }
        "film" | "music" => {
            let mut u = url::Url::parse("https://itunes.apple.com/search").unwrap();
            u.query_pairs_mut()
                .append_pair("term", q)
                .append_pair("limit", "40")
                .append_pair("media", if input.kind == "film" { "all" } else { "music" });
            if input.kind == "music" {
                u.query_pairs_mut().append_pair("entity", "song");
            }
            notice=if input.kind=="film"{"Apple film coverage is limited. The site owner can connect TMDB for a fuller film catalogue."}else{"Apple audio is a short preview. Add a SoundCloud track for provider-streamed playback."}.into();
            apple(&json_fetch(u.as_str(), None).await?, &input.kind)
        }
        "image" => {
            let mut u = url::Url::parse("https://commons.wikimedia.org/w/api.php").unwrap();
            u.query_pairs_mut()
                .extend_pairs([
                    ("action", "query"),
                    ("format", "json"),
                    ("generator", "search"),
                    ("gsrnamespace", "6"),
                    ("gsrlimit", "18"),
                    ("prop", "imageinfo"),
                    ("iiprop", "url|extmetadata|mime"),
                    ("iiurlwidth", "1024"),
                ])
                .append_pair("gsrsearch", &format!("{q} filetype:bitmap"));
            commons(&json_fetch(u.as_str(), None).await?)
        }
        _ => {
            if let Ok(u) = url::Url::parse(q) {
                records::require(
                    ["leetcode.com", "www.leetcode.com"].contains(&u.host_str().unwrap_or(""))
                        && u.path().starts_with("/problems/"),
                    "Use a public LeetCode problem link",
                )?;
                vec![problem(u.path().split('/').nth(2).unwrap_or("")).await?]
            } else {
                let index = if let Some(v) = cached(&s, "leetcode-index-v1").await? {
                    v
                } else {
                    let v = json_fetch("https://leetcode.com/api/problems/all/", None).await?;
                    cache(&s, "leetcode-index-v1", &v).await?;
                    v
                };
                problem_search(&index, q)
            }
        }
    };
    let results = results
        .into_iter()
        .filter(|r| {
            !r.title.is_empty()
                && r.year.is_none_or(|v| (1800..=2200).contains(&v))
                && validate(&r.catalog).is_ok()
        })
        .collect::<Vec<_>>();
    let data = serde_json::to_value(&results).unwrap();
    sqlx::query("DELETE FROM catalogue_candidates WHERE expires_at<now()")
        .execute(&s.pool)
        .await?;
    sqlx::query("DELETE FROM catalogue_candidates WHERE id NOT IN (SELECT id FROM catalogue_candidates ORDER BY expires_at DESC LIMIT 20000)").execute(&s.pool).await?;
    for r in &results {
        sqlx::query("INSERT INTO catalogue_candidates(id,data,expires_at) VALUES($1,$2,now()+interval '7 days')").bind(r.id).bind(serde_json::to_value(r).unwrap()).execute(&s.pool).await?;
    }
    cache(&s, &key, &data).await?;
    Ok(Json(
        json!({"results":results,"cached":false,"notice":notice}),
    ))
}
pub fn problem_search(data: &Value, query: &str) -> Vec<Candidate> {
    let words = query
        .to_lowercase()
        .split_whitespace()
        .map(str::to_owned)
        .collect::<Vec<_>>();
    data["stat_status_pairs"].as_array().into_iter().flatten().filter(|v|v["paid_only"]==false).filter_map(|v|{
        let stat=&v["stat"];let title=stat["question__title"].as_str()?;let number=stat["frontend_question_id"].to_string();let haystack=format!("{} {}",title.to_lowercase(),number);
        if !words.iter().all(|w|haystack.contains(w)){return None;}let slug=stat["question__title_slug"].as_str()?;
        let mut a=attachment("problem","leetcode",slug.into(),format!("https://leetcode.com/problems/{slug}/"),"LeetCode public problem index".into());a.difficulty=Some(match v["difficulty"]["level"].as_u64(){Some(1)=>"Easy",Some(2)=>"Medium",_=>"Hard"}.into());
        Some(Candidate{id:Uuid::new_v4(),title:short(title,180),summary:format!("{} · Public problem. Select to load the statement and Python/C++ starter code.",a.difficulty.as_deref().unwrap()),author:"LeetCode".into(),year:None,catalog:a})
    }).take(12).collect()
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct DetailInput {
    id: Uuid,
}
async fn detail(
    State(s): State<AppState>,
    h: HeaderMap,
    ApiJson(input): ApiJson<DetailInput>,
) -> ApiResult<Json<Value>> {
    rate(&s, &h).await?;
    let raw: Value = sqlx::query_scalar(
        "SELECT data FROM catalogue_candidates WHERE id=$1 AND expires_at>now()",
    )
    .bind(input.id)
    .fetch_optional(&s.pool)
    .await?
    .ok_or_else(|| bad("Search again; this selection expired"))?;
    let mut candidate: Candidate =
        serde_json::from_value(raw).map_err(|_| bad("Invalid candidate"))?;
    if candidate.catalog.kind == "problem" && candidate.catalog.statement.is_none() {
        let key = hash(&format!(
            "problem-detail-v1:{}",
            candidate.catalog.external_id
        ));
        if let Some(v) = cached(&s, &key).await? {
            let mut existing: Candidate =
                serde_json::from_value(v).map_err(|_| bad("Invalid cached problem"))?;
            existing.id = input.id;
            return Ok(Json(serde_json::to_value(existing).unwrap()));
        }
        let _slot = slots()
            .try_acquire()
            .map_err(|_| bad("Problem lookups are busy"))?;
        candidate = problem(&candidate.catalog.external_id).await?;
        candidate.id = input.id;
        cache(&s, &key, &serde_json::to_value(&candidate).unwrap()).await?;
        sqlx::query("UPDATE catalogue_candidates SET data=$2 WHERE id=$1")
            .bind(input.id)
            .bind(serde_json::to_value(&candidate).unwrap())
            .execute(&s.pool)
            .await?;
    }
    Ok(Json(serde_json::to_value(candidate).unwrap()))
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
struct ImageInput {
    id: Uuid,
    site: String,
    resource: Uuid,
}
async fn image(
    State(s): State<AppState>,
    h: HeaderMap,
    ApiJson(input): ApiJson<ImageInput>,
) -> ApiResult<Json<Value>> {
    rate(&s, &h).await?;
    let (site, principal) =
        records::upload_scope(&s, &h, Some(input.site), Some(input.resource)).await?;
    let data: Value = sqlx::query_scalar(
        "SELECT data FROM catalogue_candidates WHERE id=$1 AND expires_at>now()",
    )
    .bind(input.id)
    .fetch_optional(&s.pool)
    .await?
    .ok_or_else(|| bad("Search again; this image selection expired"))?;
    let candidate: Candidate =
        serde_json::from_value(data).map_err(|_| bad("Invalid image selection"))?;
    let image = candidate
        .catalog
        .artwork_url
        .ok_or_else(|| bad("No artwork was supplied"))?;
    let _slot = slots()
        .try_acquire()
        .map_err(|_| bad("Image lookups are busy"))?;
    let (mime, bytes) = fetch(&image, None, true).await?;
    records::require(
        ["image/jpeg", "image/png", "image/webp"]
            .iter()
            .any(|v| mime.starts_with(v)),
        "Choose a supported photograph",
    )?;
    media::store_image(&s, bytes, site, Some(input.resource), principal).await
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct LyricsInput {
    title: String,
    artist: String,
}
async fn lyrics(
    State(s): State<AppState>,
    h: HeaderMap,
    ApiJson(input): ApiJson<LyricsInput>,
) -> ApiResult<Json<Value>> {
    rate(&s, &h).await?;
    records::require(
        text(&input.title, 1, 180) && text(&input.artist, 1, 200),
        "Choose a song title and artist",
    )?;
    let key = hash(&format!(
        "lyrics-v1:{}:{}",
        input.title.to_lowercase(),
        input.artist.to_lowercase()
    ));
    if let Some(v) = cached(&s, &key).await? {
        return Ok(Json(v));
    }
    let _slot = slots()
        .try_acquire()
        .map_err(|_| bad("Lyrics lookups are busy"))?;
    let mut u = url::Url::parse("https://lrclib.net/api/search").unwrap();
    u.query_pairs_mut()
        .append_pair("track_name", &input.title)
        .append_pair("artist_name", &input.artist);
    let data = json_fetch(u.as_str(), None).await?;
    let matches=data.as_array().ok_or_else(||bad("No lyrics were returned"))?.iter().take(8).map(|v|json!({"id":v["id"],"title":value(v,"trackName",180),"artist":value(v,"artistName",200),"instrumental":v["instrumental"].as_bool().unwrap_or(false),"lyrics":value(v,"plainLyrics",5000),"source":format!("https://lrclib.net/api/get/{}",v["id"])})).collect::<Vec<_>>();
    let result =
        json!({"results":matches,"credit":"Lyrics from LRCLIB; review the match before applying."});
    cache(&s, &key, &result).await?;
    Ok(Json(result))
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn provider_adapters_bound_output_and_exclude_private_or_paid_content() {
        for url in [
            "https://127.0.0.1/a.jpg",
            "https://image.tmdb.org.evil.test/a.jpg",
            "http://image.tmdb.org/a.jpg",
            "https://user:pass@image.tmdb.org/a.jpg",
        ] {
            assert!(!approved_image(url));
        }
        assert!(approved_image("https://image.tmdb.org/t/p/w780/a.jpg"));
        assert!(soundcloud("https://soundcloud.com/artist/track"));
        for url in [
            "https://soundcloud.com/artist",
            "https://soundcloud.com//artist/track",
            "https://soundcloud.com/artist/track?secret=x",
        ] {
            assert!(!soundcloud(url));
        }
        let rows = apple(
            &json!({"results":[{"kind":"song","trackId":1,"trackName":"Track","artistName":"Artist","trackViewUrl":"https://music.apple.com/track","previewUrl":"https://evil.test/audio.mp3","artworkUrl100":"https://evil.test/image.jpg"}]}),
            "music",
        );
        assert_eq!(rows.len(), 1);
        assert!(rows[0].catalog.playback.is_none());
        assert!(rows[0].catalog.artwork_url.is_none());
        let index = json!({"stat_status_pairs":[{"paid_only":false,"stat":{"question__title":"Two Sum","question__title_slug":"two-sum","frontend_question_id":1},"difficulty":{"level":1}},{"paid_only":true,"stat":{"question__title":"Two Sum Premium","question__title_slug":"premium","frontend_question_id":2}}]});
        let problems = problem_search(&index, "Two Sum");
        assert_eq!(problems.len(), 1);
        assert_eq!(problems[0].catalog.difficulty.as_deref(), Some("Easy"));
        assert!(
            statement("<p>Example &lt;code&gt;</p><pre>a\nb</pre><script>bad()</script>")
                .contains("Example <code>")
        );
    }
}
