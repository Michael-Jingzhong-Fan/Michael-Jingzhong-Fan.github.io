//! Bounded, private, revisioned five-minute aggregates; not a raw-log/tracing store.
use crate::*;
use axum::extract::{Path, Query};
use chrono::{DateTime, Utc};
use records::require;
use sqlx::Row;
use std::collections::HashSet;
const BUCKET: i64 = 300;

#[derive(Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Named {
    pub id: String,
    pub name: String,
}
#[derive(Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct Location {
    pub id: String,
    pub name: String,
    pub parent_id: Option<String>,
    pub latitude: f64,
    pub longitude: f64,
}
#[derive(Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct Population {
    pub location_id: String,
    pub cohort_id: String,
    pub customers: u64,
}
#[derive(Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct Thresholds {
    pub warning_error_rate: f64,
    pub critical_error_rate: f64,
    pub warning_latency_ms: f64,
    pub critical_latency_ms: f64,
}
#[derive(Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct Definition {
    pub locations: Vec<Location>,
    pub cdns: Vec<Named>,
    pub services: Vec<Named>,
    pub cohorts: Vec<Named>,
    pub population: Vec<Population>,
    pub thresholds: Thresholds,
}
fn label(s: &str, max: usize) -> bool {
    !s.trim().is_empty() && s.chars().count() <= max && !s.chars().any(|c| c.is_control())
}
fn id(s: &str) -> bool {
    !s.is_empty()
        && s.len() <= 60
        && s.split('-').all(|p| {
            !p.is_empty()
                && p.bytes()
                    .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit())
        })
}
fn external(s: &str) -> bool {
    !s.is_empty()
        && s.len() <= 160
        && s.bytes()
            .all(|b| b.is_ascii_alphanumeric() || b"._:/-".contains(&b))
}
impl Definition {
    pub(crate) fn validate(&self) -> ApiResult<()> {
        require(
            !self.locations.is_empty()
                && self.locations.len() <= 250
                && self.population.len() <= 1000,
            "Use 1–250 locations and at most 1,000 customer weights",
        )?;
        for values in [&self.cdns, &self.services, &self.cohorts] {
            require(
                !values.is_empty()
                    && values.len() <= 30
                    && values.iter().all(|n| id(&n.id) && label(&n.name, 100))
                    && values.iter().map(|n| &n.id).collect::<HashSet<_>>().len() == values.len(),
                "Use distinct, named directory entries",
            )?;
        }
        require(
            self.cdns.len() <= 20 && self.cohorts.len() <= 20,
            "Use at most 20 CDNs and 20 customer groups",
        )?;
        require(
            self.locations
                .iter()
                .map(|l| &l.id)
                .collect::<HashSet<_>>()
                .len()
                == self.locations.len(),
            "Use distinct location identities",
        )?;
        for node in &self.locations {
            require(
                id(&node.id)
                    && label(&node.name, 100)
                    && node.latitude.is_finite()
                    && node.longitude.is_finite()
                    && (-85.0..=85.0).contains(&node.latitude)
                    && (-180.0..=180.0).contains(&node.longitude),
                "Use named locations with bounded coordinates",
            )?;
            let mut current = Some(node);
            let mut seen = HashSet::new();
            while let Some(n) = current {
                require(
                    seen.len() < 6 && seen.insert(&n.id),
                    "Location hierarchies must be acyclic and at most six levels deep",
                )?;
                current = if let Some(parent) = &n.parent_id {
                    Some(
                        self.locations
                            .iter()
                            .find(|v| &v.id == parent)
                            .ok_or_else(|| bad("Choose an existing parent location"))?,
                    )
                } else {
                    None
                };
            }
        }
        let mut pairs = HashSet::new();
        for p in &self.population {
            require(
                p.customers <= 1_000_000_000
                    && self.locations.iter().any(|l| l.id == p.location_id)
                    && !self
                        .locations
                        .iter()
                        .any(|l| l.parent_id.as_ref() == Some(&p.location_id))
                    && self.cohorts.iter().any(|c| c.id == p.cohort_id)
                    && pairs.insert((&p.location_id, &p.cohort_id)),
                "Customer counts need distinct cohort/leaf-location pairs",
            )?;
        }
        let t = &self.thresholds;
        require(
            (0.0..=1.0).contains(&t.warning_error_rate)
                && (0.0..=1.0).contains(&t.critical_error_rate)
                && t.warning_error_rate <= t.critical_error_rate
                && (1.0..=10000.0).contains(&t.warning_latency_ms)
                && (1.0..=10000.0).contains(&t.critical_latency_ms)
                && t.warning_latency_ms <= t.critical_latency_ms,
            "Use ordered, bounded warning and critical thresholds",
        )
    }
}
pub(crate) fn defaults() -> Definition {
    serde_json::from_str(include_str!("../../lib/telemetry-defaults.json"))
        .expect("validated telemetry defaults")
}
#[derive(Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Issue {
    pub code: String,
    pub title: String,
    pub count: u64,
    pub severity: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub url: Option<String>,
}
#[derive(Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct Sample {
    pub id: String,
    pub reporter: String,
    pub revision: i64,
    pub start: DateTime<Utc>,
    pub audience_id: String,
    pub edge_id: String,
    pub cdn_id: String,
    pub service_id: String,
    pub cohort_id: String,
    pub requests: u64,
    pub errors: u64,
    pub cache_hits: u64,
    pub bytes: u64,
    pub latency_ms_total: f64,
    pub latency_buckets: Vec<u64>,
    pub issues: Vec<Issue>,
    #[serde(default)]
    pub synthetic: bool,
}
impl Sample {
    fn validate(&self, c: &Definition, now: DateTime<Utc>) -> ApiResult<()> {
        require(
            external(&self.id)
                && id(&self.reporter)
                && (1..=1_000_000_000).contains(&self.revision)
                && self.start.timestamp_millis() % (BUCKET * 1000) == 0
                && self.start.timestamp_subsec_nanos() == 0
                && self.start.timestamp() + BUCKET <= now.timestamp()
                && self.start >= now - chrono::Duration::days(30),
            "Use stable sample identities, positive revisions and complete five-minute buckets within 30 days",
        )?;
        require(
            c.locations.iter().any(|l| l.id == self.audience_id)
                && c.locations.iter().any(|l| l.id == self.edge_id)
                && c.cdns.iter().any(|n| n.id == self.cdn_id)
                && c.services.iter().any(|n| n.id == self.service_id)
                && c.cohorts.iter().any(|n| n.id == self.cohort_id),
            "Measurements must reference this source's configured locations, CDNs, services and customer groups",
        )?;
        require(
            self.requests <= 10_000_000
                && self.errors <= self.requests
                && self.cache_hits <= self.requests
                && self.bytes <= 1_000_000_000_000
                && self.latency_ms_total.is_finite()
                && (0.0..=1_000_000_000_000.0).contains(&self.latency_ms_total)
                && self.latency_buckets.len() == 9
                && self.latency_buckets.iter().all(|n| *n <= 10_000_000)
                && self.issues.len() <= 8,
            "Use bounded counters and a nine-bucket latency histogram",
        )?;
        let observations: u64 = self.latency_buckets.iter().sum();
        require(
            observations <= self.requests
                && (observations > 0 || self.latency_ms_total == 0.0)
                && (self.requests > 0 || self.bytes == 0),
            "Counters and histogram observations must agree",
        )?;
        require(
            self.issues.iter().all(|i| {
                external(&i.code)
                    && label(&i.title, 160)
                    && (1..=10_000_000).contains(&i.count)
                    && ["warning", "critical"].contains(&i.severity.as_str())
                    && i.url.as_deref().is_none_or(records::web_link)
            }) && self
                .issues
                .iter()
                .map(|i| &i.code)
                .collect::<HashSet<_>>()
                .len()
                == self.issues.len(),
            "Use distinct, bounded issue groups and HTTPS links",
        )?;
        require(
            self.issues.iter().map(|i| i.count).sum::<u64>() <= self.errors,
            "Classified errors cannot exceed the error counter",
        )
    }
    fn same_series(&self, other: &Self) -> bool {
        self.start == other.start
            && self.audience_id == other.audience_id
            && self.edge_id == other.edge_id
            && self.cdn_id == other.cdn_id
            && self.service_id == other.service_id
            && self.cohort_id == other.cohort_id
            && self.synthetic == other.synthetic
    }
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Batch {
    samples: Vec<Sample>,
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Update {
    revision: i64,
    config: Definition,
}
#[derive(Deserialize)]
#[serde(default, deny_unknown_fields)]
struct Window {
    minutes: i64,
}
impl Default for Window {
    fn default() -> Self {
        Self { minutes: 60 }
    }
}
pub fn routes() -> Router<AppState> {
    Router::new()
        .route(
            "/api/sites/{site}/resources/{resource}/telemetry",
            get(read).put(configure),
        )
        .route(
            "/api/sites/{site}/resources/{resource}/telemetry/samples",
            post(import),
        )
        .route(
            "/api/integrations/telemetry/{site}/{resource}",
            post(ingest),
        )
}
fn source(d: &records::Definition) -> ApiResult<()> {
    require(
        d.telemetry.unwrap_or(false) && d.read == "workspace" && d.scope == "all",
        "Connect a private telemetry source",
    )
}
async fn configuration(tx: &mut sqlx::PgConnection, id: Uuid) -> ApiResult<(Definition, i64)> {
    let row = sqlx::query("SELECT document,revision FROM telemetry_settings WHERE resource_id=$1")
        .bind(id)
        .fetch_optional(tx)
        .await?;
    if let Some(row) = row {
        Ok((
            serde_json::from_value(row.get("document"))
                .map_err(|_| bad("Invalid telemetry configuration"))?,
            row.get("revision"),
        ))
    } else {
        Ok((defaults(), 0))
    }
}
async fn read(
    State(s): State<AppState>,
    h: HeaderMap,
    Path((site, id)): Path<(String, Uuid)>,
    Query(window): Query<Window>,
) -> ApiResult<Json<Value>> {
    require(
        [15, 60, 360, 1440, 10080].contains(&window.minutes),
        "Choose a window between 15 minutes and seven days",
    )?;
    let (mut tx, d, a, _) = records::locked_source(&s, &h, &site, id, false).await?;
    source(&d)?;
    let (config, revision) = configuration(&mut tx, id).await?;
    let now = Utc::now();
    let end = DateTime::from_timestamp(now.timestamp().div_euclid(BUCKET) * BUCKET, 0).unwrap();
    let start = end - chrono::Duration::minutes(window.minutes);
    let rows=sqlx::query("SELECT document FROM telemetry_samples WHERE resource_id=$1 AND bucket_start>=$2 AND bucket_start<$3 ORDER BY bucket_start,reporter,external_id LIMIT 5001").bind(id).bind(start).bind(end).fetch_all(&mut *tx).await?;
    require(
        rows.len() <= 5000,
        "This window contains more than 5,000 measurement cells. Choose a shorter time range",
    )?;
    let updated: Option<DateTime<Utc>> =
        sqlx::query_scalar("SELECT max(received_at) FROM telemetry_samples WHERE resource_id=$1")
            .bind(id)
            .fetch_one(&mut *tx)
            .await?;
    Ok(Json(
        json!({"config":config,"revision":revision,"samples":rows.into_iter().map(|r|r.get::<Value,_>("document")).collect::<Vec<_>>(),"start":start,"end":end,"generatedAt":now,"updatedAt":updated,"canEdit":a.is_some_and(|a|records::writable(&d,&a)),"integrationEnabled":s.config.integration_key.is_some()}),
    ))
}
async fn configure(
    State(s): State<AppState>,
    h: HeaderMap,
    Path((site, id)): Path<(String, Uuid)>,
    ApiJson(input): ApiJson<Update>,
) -> ApiResult<Json<Value>> {
    let (mut tx, d, a, _) = records::locked_source(&s, &h, &site, id, true).await?;
    source(&d)?;
    records::authorize(a.is_some_and(|a| records::writable(&d, &a)))?;
    input.config.validate()?;
    let (_, revision) = configuration(&mut tx, id).await?;
    records::conflict(revision, input.revision)?;
    let locations: Vec<&str> = input
        .config
        .locations
        .iter()
        .map(|x| x.id.as_str())
        .collect();
    let cdns: Vec<&str> = input.config.cdns.iter().map(|x| x.id.as_str()).collect();
    let services: Vec<&str> = input
        .config
        .services
        .iter()
        .map(|x| x.id.as_str())
        .collect();
    let cohorts: Vec<&str> = input.config.cohorts.iter().map(|x| x.id.as_str()).collect();
    let incompatible:bool=sqlx::query_scalar("SELECT EXISTS(SELECT 1 FROM telemetry_samples WHERE resource_id=$1 AND (NOT(document->>'audienceId'=ANY($2)) OR NOT(document->>'edgeId'=ANY($2)) OR NOT(document->>'cdnId'=ANY($3)) OR NOT(document->>'serviceId'=ANY($4)) OR NOT(document->>'cohortId'=ANY($5))))").bind(id).bind(locations).bind(cdns).bind(services).bind(cohorts).fetch_one(&mut *tx).await?;
    require(
        !incompatible,
        "Locations and directory entries referenced by retained measurements cannot be removed",
    )?;
    sqlx::query("INSERT INTO telemetry_settings(resource_id,document,revision) VALUES($1,$2,$3) ON CONFLICT(resource_id) DO UPDATE SET document=EXCLUDED.document,revision=EXCLUDED.revision,updated_at=now()").bind(id).bind(serde_json::to_value(&input.config).unwrap()).bind(revision+1).execute(&mut *tx).await?;
    tx.commit().await?;
    Ok(Json(json!({"revision":revision+1,"config":input.config})))
}
async fn import(
    State(s): State<AppState>,
    h: HeaderMap,
    Path((site, id)): Path<(String, Uuid)>,
    ApiJson(batch): ApiJson<Batch>,
) -> ApiResult<Json<Value>> {
    let (mut tx, d, a, _) = records::locked_source(&s, &h, &site, id, true).await?;
    source(&d)?;
    records::authorize(a.is_some_and(|a| records::writable(&d, &a)))?;
    let result = store(&mut tx, id, batch).await?;
    tx.commit().await?;
    Ok(Json(result))
}
async fn ingest(
    State(s): State<AppState>,
    h: HeaderMap,
    Path((site, id)): Path<(String, Uuid)>,
    ApiJson(batch): ApiJson<Batch>,
) -> ApiResult<Json<Value>> {
    integrations::credential(&s, &h)?;
    let mut tx = s.pool.begin().await?;
    let (d, _) = records::load(&mut tx, &site, id).await?;
    source(&d)?;
    let result = store(&mut tx, id, batch).await?;
    tx.commit().await?;
    Ok(Json(result))
}
async fn store(
    tx: &mut sqlx::Transaction<'_, sqlx::Postgres>,
    id: Uuid,
    batch: Batch,
) -> ApiResult<Value> {
    require(
        !batch.samples.is_empty() && batch.samples.len() <= 200,
        "Send 1–200 aggregate cells at a time",
    )?;
    let (config, _) = configuration(tx, id).await?;
    let now = Utc::now();
    let mut identities = HashSet::new();
    for sample in &batch.samples {
        sample.validate(&config, now)?;
        require(
            identities.insert((&sample.reporter, &sample.id)),
            "Do not repeat sample identities in a batch",
        )?;
    }
    let mut written = 0;
    let mut duplicates = 0;
    for sample in batch.samples {
        let value = serde_json::to_value(&sample).unwrap();
        let old:Option<Value>=sqlx::query_scalar("SELECT document FROM telemetry_samples WHERE resource_id=$1 AND reporter=$2 AND external_id=$3").bind(id).bind(&sample.reporter).bind(&sample.id).fetch_optional(&mut **tx).await?;
        if let Some(old) = old {
            let prior: Sample = serde_json::from_value(old.clone())
                .map_err(|_| bad("Invalid stored measurement"))?;
            if sample.revision == prior.revision && value == old {
                duplicates += 1;
                continue;
            }
            if sample.revision <= prior.revision || !sample.same_series(&prior) {
                return Err(ApiError(
                    StatusCode::CONFLICT,
                    "For corrections, retain the series and identity and increase its revision"
                        .into(),
                ));
            }
            sqlx::query("UPDATE telemetry_samples SET revision=$4,document=$5,received_at=now() WHERE resource_id=$1 AND reporter=$2 AND external_id=$3").bind(id).bind(&sample.reporter).bind(&sample.id).bind(sample.revision).bind(value).execute(&mut **tx).await?;
        } else {
            let result=sqlx::query("INSERT INTO telemetry_samples(resource_id,reporter,external_id,revision,bucket_start,document) VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT DO NOTHING").bind(id).bind(&sample.reporter).bind(&sample.id).bind(sample.revision).bind(sample.start).bind(value).execute(&mut **tx).await?;
            if result.rows_affected() == 0 {
                return Err(ApiError(StatusCode::CONFLICT,"This reporter already supplied that bucket and dimension combination; reuse its stable identity".into()));
            }
        }
        written += 1;
    }
    sqlx::query("DELETE FROM telemetry_samples WHERE resource_id=$1 AND bucket_start<now()-interval '30 days'").bind(id).execute(&mut **tx).await?;
    let count: i64 =
        sqlx::query_scalar("SELECT count(*) FROM telemetry_samples WHERE resource_id=$1")
            .bind(id)
            .fetch_one(&mut **tx)
            .await?;
    require(
        count <= 100_000,
        "This telemetry source has reached its 100,000-cell capacity",
    )?;
    Ok(json!({"written":written,"duplicates":duplicates,"retained":count}))
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn shared_aggregate_contracts() {
        let fixture: Value = serde_json::from_str(include_str!(
            "../../tests/fixtures/telemetry-contracts.json"
        ))
        .unwrap();
        let now = fixture["now"]
            .as_str()
            .unwrap()
            .parse::<DateTime<Utc>>()
            .unwrap();
        let config = defaults();
        config.validate().unwrap();
        for case in fixture["cases"].as_array().unwrap() {
            let mut sample = fixture["sample"].clone();
            for (key, value) in case["patch"].as_object().unwrap() {
                sample[key] = value.clone();
            }
            let valid = serde_json::from_value::<Sample>(sample)
                .is_ok_and(|s| s.validate(&config, now).is_ok());
            assert_eq!(valid, case["valid"].as_bool().unwrap(), "{}", case["name"]);
        }
    }
    #[test]
    fn rejects_unknown_references_cycles_and_incomplete_buckets() {
        let mut config = defaults();
        config.locations[0].parent_id = Some(config.locations[0].id.clone());
        assert!(config.validate().is_err());
        let fixture: Value = serde_json::from_str(include_str!(
            "../../tests/fixtures/telemetry-contracts.json"
        ))
        .unwrap();
        let mut sample: Sample = serde_json::from_value(fixture["sample"].clone()).unwrap();
        assert!(sample.validate(&defaults(), sample.start).is_err());
        sample.cdn_id = "missing".into();
        assert!(
            sample
                .validate(&defaults(), sample.start + chrono::Duration::hours(1))
                .is_err()
        );
        sample.cdn_id = "cdn-a".into();
        assert!(
            sample
                .validate(&defaults(), sample.start + chrono::Duration::days(31))
                .is_err()
        );
    }
}
