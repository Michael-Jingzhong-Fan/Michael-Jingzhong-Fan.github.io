//! Reviewed, bounded public metadata ingestion. No cookies, authenticated scraping or media copying.
use crate::network::public_ip;
use crate::*;
use scraper::{Html, Selector};
use sqlx::Row;
use std::{net::SocketAddr, sync::OnceLock};
const DEFAULT_HOSTS: &str = "letterboxd.com,www.letterboxd.com,en.wikipedia.org,www.themoviedb.org,soundcloud.com,open.spotify.com,www.pinterest.com";
const AGENT: &str = "InBetweenCatalog";
#[derive(Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct Candidate {
    pub title: String,
    pub summary: String,
    pub url: String,
    pub image_source: Option<String>,
    pub author: Option<String>,
    pub rating: Option<f64>,
    pub year: Option<i32>,
    pub date: Option<String>,
}
pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/api/admin/sources/inspect", post(inspect))
        .route("/api/admin/sources/history", get(history))
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Input {
    url: String,
}
fn allowed(raw: &str, hosts: &str) -> ApiResult<url::Url> {
    let mut u = url::Url::parse(raw).map_err(|_| bad("Use a complete HTTPS source URL"))?;
    if !records::web_link(raw)
        || u.port_or_known_default() != Some(443)
        || u.query().is_some()
        || u.path().contains('%')
        || !hosts
            .split(',')
            .map(str::trim)
            .any(|h| Some(h) == u.host_str())
    {
        return Err(bad(
            "Use a canonical HTTPS URL on an enabled source host, without query parameters. Other hosts can be configured with SOURCE_IMPORT_HOSTS.",
        ));
    }
    u.set_fragment(None);
    Ok(u)
}
async fn fetch(u: &url::Url, max: usize) -> ApiResult<(u16, String, String)> {
    static PACE: OnceLock<tokio::sync::Mutex<Instant>> = OnceLock::new();
    let mut last = PACE
        .get_or_init(|| tokio::sync::Mutex::new(Instant::now() - Duration::from_secs(2)))
        .lock()
        .await;
    tokio::time::sleep(Duration::from_secs(1).saturating_sub(last.elapsed())).await;
    *last = Instant::now();
    drop(last);
    let host = u.host_str().ok_or_else(|| bad("Missing source host"))?;
    let addresses =
        tokio::time::timeout(Duration::from_secs(2), tokio::net::lookup_host((host, 443)))
            .await
            .map_err(|_| bad("Source DNS timed out"))?
            .map_err(|_| bad("Source DNS unavailable"))?
            .collect::<Vec<_>>();
    if addresses.is_empty() || addresses.iter().any(|a| !public_ip(a.ip())) {
        return Err(bad(
            "Source must resolve exclusively to public internet addresses",
        ));
    }
    let address: SocketAddr = addresses[0];
    let client = reqwest::Client::builder()
        .no_proxy()
        .https_only(true)
        .redirect(reqwest::redirect::Policy::none())
        .resolve(host, address)
        .timeout(Duration::from_secs(5))
        .build()
        .map_err(|_| bad("Source client unavailable"))?;
    let mut response = client
        .get(u.clone())
        .header(
            "User-Agent",
            format!("{AGENT}/1.0 (personal catalogue metadata; +https://michaelfan.dev)"),
        )
        .header(
            "Accept",
            "text/html, application/rss+xml, application/atom+xml, text/plain;q=0.8",
        )
        .send()
        .await
        .map_err(|_| bad("Source could not be reached"))?;
    let status = response.status().as_u16();
    if response.status().is_redirection() {
        return Err(bad(
            "Source redirected. Open it in your browser and use its final canonical URL.",
        ));
    }
    let mime = response
        .headers()
        .get("content-type")
        .and_then(|v| v.to_str().ok())
        .unwrap_or("")
        .to_lowercase();
    if response.content_length().is_some_and(|v| v > max as u64) {
        return Err(bad("Source exceeds the import size limit"));
    }
    let mut bytes = Vec::new();
    while let Some(chunk) = response
        .chunk()
        .await
        .map_err(|_| bad("Source response failed"))?
    {
        if bytes.len() + chunk.len() > max {
            return Err(bad("Source exceeds the import size limit"));
        }
        bytes.extend_from_slice(&chunk);
    }
    let body = String::from_utf8(bytes).map_err(|_| bad("Source must use UTF-8 text"))?;
    Ok((status, mime, body))
}
fn glob(pattern: &str, text: &str) -> bool {
    let p = pattern.as_bytes();
    let t = text.as_bytes();
    let (mut i, mut j, mut star, mut retry) = (0, 0, None, 0);
    while j < t.len() {
        if i < p.len() && p[i] == t[j] {
            i += 1;
            j += 1;
        } else if i < p.len() && p[i] == b'*' {
            star = Some(i);
            i += 1;
            retry = j;
        } else if let Some(s) = star {
            retry += 1;
            j = retry;
            i = s + 1;
        } else {
            return false;
        }
    }
    while i < p.len() && p[i] == b'*' {
        i += 1;
    }
    i == p.len()
}
pub fn robots_allowed(body: &str, path: &str) -> bool {
    #[derive(Default)]
    struct Group {
        agents: Vec<String>,
        rules: Vec<(bool, String)>,
        slow: bool,
        directive: bool,
    }
    fn normalized(raw: &str) -> String {
        let bytes = raw.as_bytes();
        let mut out = Vec::new();
        let mut i = 0;
        while i < bytes.len() {
            let escaped = if bytes[i] == b'%' && i + 2 < bytes.len() {
                (bytes[i + 1] as char)
                    .to_digit(16)
                    .zip((bytes[i + 2] as char).to_digit(16))
                    .map(|(hi, lo)| (hi * 16 + lo) as u8)
                    .filter(|v| v.is_ascii_alphanumeric() || b"-._~".contains(v))
            } else {
                None
            };
            if let Some(v) = escaped {
                out.push(v);
                i += 3;
                continue;
            }
            out.push(bytes[i]);
            i += 1;
        }
        String::from_utf8_lossy(&out).into_owned()
    }
    let mut groups = Vec::new();
    let mut group = Group::default();
    for raw in body.trim_start_matches('\u{feff}').lines() {
        let line = raw.split('#').next().unwrap_or("").trim();
        let Some((key, value)) = line.split_once(':') else {
            continue;
        };
        let key = key.trim().to_ascii_lowercase();
        let value = value.trim();
        if key == "user-agent" {
            if group.directive {
                groups.push(std::mem::take(&mut group));
            }
            group.agents.push(value.to_ascii_lowercase());
        } else if !group.agents.is_empty()
            && ["allow", "disallow", "crawl-delay"].contains(&key.as_str())
        {
            group.directive = true;
            if key == "crawl-delay" {
                group.slow |= value.parse::<f64>().is_ok_and(|n| n > 1.0);
            } else if !value.is_empty() {
                group.rules.push((key == "allow", normalized(value)));
            }
        }
    }
    groups.push(group);
    let agent = AGENT.to_ascii_lowercase();
    let score = |g: &Group| {
        g.agents
            .iter()
            .filter_map(|a| {
                if a == "*" {
                    Some(0)
                } else if !a.is_empty() && agent.contains(a.as_str()) {
                    Some(a.len())
                } else {
                    None
                }
            })
            .max()
    };
    let best_agent = groups.iter().filter_map(&score).max();
    let mut best: Option<(usize, bool)> = None;
    for group in groups
        .iter()
        .filter(|g| score(g).is_some() && score(g) == best_agent)
    {
        if group.slow {
            return false;
        }
        for (allow, pattern) in &group.rules {
            let anchored = pattern.ends_with('$');
            let raw = pattern.trim_end_matches('$');
            let matches = glob(&format!("{raw}{}", if anchored { "" } else { "*" }), path);
            let length = raw.bytes().filter(|b| *b != b'*').count();
            if matches && best.is_none_or(|(n, a)| length > n || (length == n && *allow && !a)) {
                best = Some((length, *allow));
            }
        }
    }
    best.is_none_or(|(_, allow)| allow)
}
fn trim(v: &str, max: usize) -> String {
    v.split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
        .chars()
        .take(max)
        .collect()
}
fn linked(base: &url::Url, v: Option<&str>) -> Option<String> {
    let u = base.join(v?).ok()?;
    records::web_link(u.as_str()).then(|| u.to_string())
}
pub fn parse(body: &str, mime: &str, base: &url::Url) -> ApiResult<Vec<Candidate>> {
    if mime.contains("xml")
        || body.trim_start().starts_with("<?xml")
        || body.trim_start().starts_with("<rss")
        || body.trim_start().starts_with("<feed")
    {
        let doc =
            roxmltree::Document::parse(body).map_err(|_| bad("Invalid RSS or Atom document"))?;
        let mut out = Vec::new();
        for node in doc
            .descendants()
            .filter(|n| ["item", "entry"].contains(&n.tag_name().name()))
            .take(100)
        {
            let find = |name: &str| {
                node.children()
                    .find(|n| n.tag_name().name() == name)
                    .and_then(|n| n.text())
            };
            let url = node
                .children()
                .filter(|n| n.tag_name().name() == "link")
                .find_map(|n| {
                    if n.attribute("rel").is_none_or(|v| v == "alternate") {
                        linked(base, n.attribute("href").or(n.text()))
                    } else {
                        None
                    }
                });
            let Some(url) = url else {
                continue;
            };
            let title = trim(
                find("filmTitle")
                    .or_else(|| find("title"))
                    .unwrap_or("Untitled"),
                180,
            );
            out.push(Candidate {
                title: if title.is_empty() {
                    "Untitled".into()
                } else {
                    title
                },
                summary: trim(
                    &Html::parse_fragment(
                        find("summary")
                            .or_else(|| find("description"))
                            .unwrap_or(""),
                    )
                    .root_element()
                    .text()
                    .collect::<Vec<_>>()
                    .join(" "),
                    500,
                ),
                url,
                image_source: None,
                author: find("creator")
                    .or_else(|| find("author"))
                    .map(|v| trim(v, 100)),
                rating: find("memberRating")
                    .and_then(|v| v.parse::<f64>().ok())
                    .filter(|v| v.is_finite() && (0.0..=5.0).contains(v)),
                year: find("filmYear").and_then(|v| v.parse().ok()),
                date: find("watchedDate")
                    .filter(|v| {
                        v.len() == 10 && chrono::NaiveDate::parse_from_str(v, "%Y-%m-%d").is_ok()
                    })
                    .map(str::to_owned)
                    .or_else(|| {
                        find("pubDate")
                            .and_then(|v| chrono::DateTime::parse_from_rfc2822(v).ok())
                            .map(|d| d.format("%Y-%m-%d").to_string())
                            .or_else(|| {
                                find("published")
                                    .and_then(|v| chrono::DateTime::parse_from_rfc3339(v).ok())
                                    .map(|d| d.format("%Y-%m-%d").to_string())
                            })
                    }),
            });
        }
        if out.is_empty() {
            return Err(bad("No supported RSS/Atom entries found"));
        }
        return Ok(out);
    }
    if !mime.contains("html") {
        return Err(bad("Sources must provide HTML, RSS or Atom"));
    }
    let doc = Html::parse_document(body);
    let selector = Selector::parse("meta").unwrap();
    let meta = |keys: &[&str]| {
        doc.select(&selector).find_map(|e| {
            let k = e
                .value()
                .attr("property")
                .or_else(|| e.value().attr("name"))?;
            if keys.contains(&k) {
                e.value().attr("content").map(str::to_owned)
            } else {
                None
            }
        })
    };
    let title = meta(&["og:title", "twitter:title"])
        .filter(|v| !v.trim().is_empty())
        .or_else(|| {
            doc.select(&Selector::parse("title").unwrap())
                .next()
                .map(|n| n.text().collect::<String>())
        })
        .unwrap_or_else(|| base.host_str().unwrap_or("Source").into());
    Ok(vec![Candidate {
        title: trim(&title, 180),
        summary: trim(
            &meta(&["og:description", "description"]).unwrap_or_default(),
            500,
        ),
        url: base.to_string(),
        image_source: linked(base, meta(&["og:image", "twitter:image"]).as_deref()),
        author: meta(&["author"]).map(|v| trim(&v, 100)),
        rating: None,
        year: None,
        date: None,
    }])
}
async fn inspect(
    State(s): State<AppState>,
    h: HeaderMap,
    ApiJson(input): ApiJson<Input>,
) -> ApiResult<Json<Value>> {
    origin(&s, &h)?;
    accounts::owner(&s, &h).await?;
    let hosts = std::env::var("SOURCE_IMPORT_HOSTS").unwrap_or_else(|_| DEFAULT_HOSTS.into());
    let url = allowed(&input.url, &hosts)?;
    static SLOTS: OnceLock<tokio::sync::Semaphore> = OnceLock::new();
    let _permit = SLOTS
        .get_or_init(|| tokio::sync::Semaphore::new(2))
        .try_acquire()
        .map_err(|_| bad("Two source inspections are already running"))?;
    let mut tx = s.pool.begin().await?;
    sqlx::query("SELECT pg_advisory_xact_lock(783145)")
        .execute(&mut *tx)
        .await?;
    sqlx::query("DELETE FROM source_inspections WHERE created_at<now()-interval '30 days'")
        .execute(&mut *tx)
        .await?;
    sqlx::query("UPDATE source_inspections SET status='failed',error='Inspection interrupted; retry explicitly' WHERE status='running' AND created_at<now()-interval '2 minutes'").execute(&mut *tx).await?;
    let count: i64 = sqlx::query_scalar(
        "SELECT count(*) FROM source_inspections WHERE created_at>now()-interval '1 minute'",
    )
    .fetch_one(&mut *tx)
    .await?;
    if count >= 10 {
        return Err(ApiError(
            StatusCode::TOO_MANY_REQUESTS,
            "Try again in a minute; source imports are rate limited".into(),
        ));
    }
    let id = Uuid::new_v4();
    sqlx::query("INSERT INTO source_inspections(id,source_url,status) VALUES($1,$2,'running')")
        .bind(id)
        .bind(url.as_str())
        .execute(&mut *tx)
        .await?;
    tx.commit().await?;
    let result = tokio::time::timeout(Duration::from_secs(16), async {
        let mut robots = url.clone();
        robots.set_path("/robots.txt");
        let (status, mime, body) = fetch(&robots, 128 * 1024).await?;
        if status != 404
            && (!(200..300).contains(&status)
                || mime.contains("html")
                || body.trim_start().starts_with('<')
                || !robots_allowed(&body, url.path()))
        {
            return Err(bad(
                "This source does not permit this crawler path or cannot supply its robots policy",
            ));
        }
        let (status, mime, body) = fetch(&url, 1024 * 1024).await?;
        if !(200..300).contains(&status) {
            return Err(bad(
                "Source refused the request; use an official export or API instead",
            ));
        }
        tokio::task::spawn_blocking(move || parse(&body, &mime, &url))
            .await
            .map_err(|_| bad("Source parsing failed"))?
    })
    .await
    .unwrap_or_else(|_| Err(bad("Source inspection timed out")));
    match result {
        Ok(candidates) => {
            let result = json!({"id":id,"candidates":candidates});
            sqlx::query("UPDATE source_inspections SET status='succeeded',result=$2 WHERE id=$1")
                .bind(id)
                .bind(&result)
                .execute(&s.pool)
                .await?;
            Ok(Json(result))
        }
        Err(e) => {
            sqlx::query("UPDATE source_inspections SET status='failed',error=$2 WHERE id=$1")
                .bind(id)
                .bind(&e.1)
                .execute(&s.pool)
                .await?;
            Err(e)
        }
    }
}
async fn history(State(s): State<AppState>, h: HeaderMap) -> ApiResult<Json<Value>> {
    accounts::owner(&s, &h).await?;
    let rows=sqlx::query("SELECT id,source_url,status,created_at,error FROM source_inspections ORDER BY created_at DESC LIMIT 20").fetch_all(&s.pool).await?;
    Ok(Json(
        json!({"inspections":rows.iter().map(|r|json!({"id":r.get::<Uuid,_>("id"),"url":r.get::<String,_>("source_url"),"status":r.get::<String,_>("status"),"createdAt":r.get::<chrono::DateTime<chrono::Utc>,_>("created_at"),"error":r.get::<Option<String>,_>("error")})).collect::<Vec<_>>()}),
    ))
}
pub fn embed_url(raw: &str) -> bool {
    let Ok(u) = url::Url::parse(raw) else {
        return false;
    };
    if !records::web_link(raw) || u.port().is_some() {
        return false;
    }
    if u.path().contains("//") {
        return false;
    }
    let parts = u.path().trim_matches('/').split('/').collect::<Vec<_>>();
    match u.host_str().unwrap_or("") {
        "soundcloud.com" | "www.soundcloud.com" => {
            parts.len() == 2 && parts.iter().all(|v| !v.is_empty())
        }
        "open.spotify.com" => {
            parts.len() == 2
                && ["track", "album", "playlist", "episode", "show"].contains(&parts[0])
                && !parts[1].is_empty()
                && parts[1].bytes().all(|b| b.is_ascii_alphanumeric())
        }
        "www.youtube.com" | "youtube.com" => {
            u.path() == "/watch"
                && u.query_pairs()
                    .find(|(k, _)| k == "v")
                    .is_some_and(|(_, v)| {
                        v.len() == 11
                            && v.bytes()
                                .all(|b| b.is_ascii_alphanumeric() || b == b'_' || b == b'-')
                    })
        }
        "youtu.be" => {
            u.path().len() == 12
                && u.path()[1..]
                    .bytes()
                    .all(|b| b.is_ascii_alphanumeric() || b == b'_' || b == b'-')
        }
        "vimeo.com" => u.path().len() > 1 && u.path()[1..].bytes().all(|b| b.is_ascii_digit()),
        _ => false,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn parser_and_robots_boundaries() {
        let url = url::Url::parse("https://letterboxd.com/user/rss/").unwrap();
        let items=parse("<rss xmlns:letterboxd='https://letterboxd.com'><channel><item><title>A film</title><link>https://letterboxd.com/film/example/</link><description><![CDATA[<p>An <strong>ordinary</strong> film.</p>]]></description><letterboxd:watchedDate>2026-11-15</letterboxd:watchedDate><letterboxd:filmYear>2020</letterboxd:filmYear><letterboxd:memberRating>4.5</letterboxd:memberRating></item></channel></rss>","application/rss+xml",&url).unwrap();
        assert_eq!(items[0].rating, Some(4.5));
        assert_eq!(items[0].summary, "An ordinary film.");
        assert_eq!(items[0].date.as_deref(), Some("2026-11-15"));
        assert_eq!(items[0].year, Some(2020));
        let html=parse("<title>Fallback</title><meta content='A &amp; B' property='og:title'><meta property='og:image' content='javascript:alert(1)'>","text/html",&url).unwrap();
        assert_eq!(html[0].title, "A & B");
        assert!(html[0].image_source.is_none());
        assert!(!robots_allowed(
            "User-agent: *\nDisallow: /private",
            "/private/page"
        ));
        assert!(robots_allowed(
            "User-agent: *\nDisallow: /\nAllow: /film/",
            "/film/test"
        ));
        assert!(!robots_allowed(
            "User-agent: *\nDisallow: /*.xml$",
            "/feed.xml"
        ));
        assert!(robots_allowed(
            "User-agent: *\nDisallow: /\nUser-agent: InBetweenCatalog\nAllow: /",
            "/film"
        ));
        for raw in [
            "http://letterboxd.com/",
            "https://user:pass@letterboxd.com/",
            "https://letterboxd.com:444/",
            "https://letterboxd.com/?token=x",
            "https://127.0.0.1/",
        ] {
            assert!(allowed(raw, DEFAULT_HOSTS).is_err());
        }
        for ip in [
            "127.0.0.1",
            "10.0.0.2",
            "169.254.169.254",
            "100.100.100.200",
            "::1",
            "::ffff:127.0.0.1",
            "2001:db8::1",
            "2002:7f00:1::",
        ] {
            assert!(!public_ip(ip.parse().unwrap()));
        }
    }
}
