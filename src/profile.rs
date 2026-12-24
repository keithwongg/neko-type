use std::collections::HashMap;
use std::env;
use std::net::{IpAddr, SocketAddr};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use axum::body::Bytes;
use axum::extract::{ConnectInfo, Path, Query, Request, State};
use axum::http::header::{
    CACHE_CONTROL, CONTENT_DISPOSITION, CONTENT_TYPE, COOKIE, HOST, ORIGIN, RETRY_AFTER, SET_COOKIE,
};
use axum::http::{Extensions, HeaderMap, HeaderValue, Method, StatusCode};
use axum::middleware::Next;
use axum::response::{IntoResponse, Response};
use axum::Json;
use serde::{Deserialize, Serialize};

use crate::catalog;
use crate::db::{self, BackupSecret, Db, Placement, ProfilePayload, RestoreMode, SignedBackupEnvelope};
use crate::AppState;

const SESSION_COOKIE: &str = "neko_session";
const LINK_WINDOW: Duration = Duration::from_secs(300);
const LINK_MAX_FAILURES: usize = 5;
const LINK_MAX_TRACKED_IPS: usize = 4_096;
const SWEEP_COOLDOWN: Duration = Duration::from_secs(5);
pub(crate) const API_READ_MAX_PER_MIN: usize = 240;
pub(crate) const API_WRITE_MAX_PER_MIN: usize = 90;

#[derive(Clone, Copy)]
struct FixedWindowBucket {
    window_start: Instant,
    count: u32,
}

struct LimiterState {
    buckets: HashMap<String, FixedWindowBucket>,
    last_sweep: Option<Instant>,
}

// ponytail: in-memory fixed-window per-IP rate limiter; move to Redis/edge WAF only if multi-instance
pub struct LinkRateLimiter {
    window: Duration,
    max_hits: usize,
    max_tracked: usize,
    state: Mutex<LimiterState>,
}

impl LinkRateLimiter {
    pub fn new() -> Self {
        Self::with_limits(LINK_WINDOW, LINK_MAX_FAILURES)
    }

    pub(crate) fn with_limits(window: Duration, max_hits: usize) -> Self {
        Self::with_capacity(window, max_hits, LINK_MAX_TRACKED_IPS)
    }

    pub(crate) fn with_capacity(window: Duration, max_hits: usize, max_tracked: usize) -> Self {
        Self {
            window,
            max_hits,
            max_tracked,
            state: Mutex::new(LimiterState {
                buckets: HashMap::new(),
                last_sweep: None,
            }),
        }
    }

    pub(crate) fn check_and_record_with_retry(&self, ip: &str, now: Instant) -> Result<(), u64> {
        let mut guard = self.state.lock().unwrap_or_else(|e| e.into_inner());
        if guard.buckets.len() >= self.max_tracked && !guard.buckets.contains_key(ip) {
            let may_sweep = guard
                .last_sweep
                .is_none_or(|t| now.saturating_duration_since(t) >= SWEEP_COOLDOWN);
            if may_sweep {
                guard.last_sweep = Some(now);
                let window = self.window;
                guard
                    .buckets
                    .retain(|_, b| now.saturating_duration_since(b.window_start) < window);
            }
            if guard.buckets.len() >= self.max_tracked {
                return Err(self.window.as_secs().max(1));
            }
        }
        let bucket = guard.buckets.entry(ip.to_string()).or_insert(FixedWindowBucket {
            window_start: now,
            count: 0,
        });
        if now.saturating_duration_since(bucket.window_start) >= self.window {
            bucket.window_start = now;
            bucket.count = 0;
        }
        if (bucket.count as usize) >= self.max_hits {
            let rem = self
                .window
                .saturating_sub(now.saturating_duration_since(bucket.window_start));
            return Err(rem.as_secs().max(1));
        }
        bucket.count = bucket.count.saturating_add(1);
        Ok(())
    }

    pub(crate) fn check_and_record(&self, ip: &str, now: Instant) -> bool {
        self.check_and_record_with_retry(ip, now).is_ok()
    }
}

fn normalize_ip_key(raw: &str) -> String {
    match raw.parse::<IpAddr>() {
        Ok(IpAddr::V4(v4)) => v4.to_string(),
        Ok(IpAddr::V6(v6)) => {
            if let Some(v4) = v6.to_ipv4_mapped() {
                return v4.to_string();
            }
            let segs = v6.segments();
            format!("{:x}:{:x}:{:x}:{:x}::/64", segs[0], segs[1], segs[2], segs[3])
        }
        Err(_) => raw.to_string(),
    }
}

pub(crate) fn client_ip_with_proxy(
    headers: &HeaderMap,
    peer: Option<SocketAddr>,
    trust_fly_header: bool,
) -> String {
    if trust_fly_header {
        if let Some(fly_ip) = headers.get("fly-client-ip").and_then(|v| v.to_str().ok()) {
            let trimmed = fly_ip.trim();
            if !trimmed.is_empty() && trimmed.len() <= 64 {
                return normalize_ip_key(trimmed);
            }
        }
    }
    peer.map(|a| normalize_ip_key(&a.ip().to_string()))
        .unwrap_or_else(|| "unknown".to_string())
}

pub async fn rate_limit_api(
    State(state): State<AppState>,
    req: Request,
    next: Next,
) -> Response {
    let ip = client_ip_from_ext(req.headers(), req.extensions());
    let limiter = if matches!(*req.method(), Method::GET | Method::HEAD) {
        &state.api_read_limiter
    } else {
        &state.api_write_limiter
    };
    if let Err(retry) = limiter.check_and_record_with_retry(&ip, Instant::now()) {
        return too_many_requests(retry, "too many requests — slow down");
    }
    next.run(req).await
}

pub async fn guard_backup_restore(
    State(state): State<AppState>,
    req: Request,
    next: Next,
) -> Response {
    let is_json = req
        .headers()
        .get(CONTENT_TYPE)
        .and_then(|v| v.to_str().ok())
        .is_some_and(|ct| {
            ct.split(';')
                .next()
                .map(str::trim)
                .is_some_and(|m| m.eq_ignore_ascii_case("application/json"))
        });
    if !is_json {
        return api_err(StatusCode::UNSUPPORTED_MEDIA_TYPE, "expected application/json")
            .into_response();
    }
    let ip = client_ip_from_ext(req.headers(), req.extensions());
    if let Err(retry_secs) = state
        .link_limiter
        .check_and_record_with_retry(&ip, Instant::now())
    {
        return too_many_requests(
            retry_secs,
            "too many backup restore attempts — try again in a few minutes",
        );
    }
    next.run(req).await
}

pub(crate) fn client_ip(headers: &HeaderMap, peer: Option<SocketAddr>) -> String {
    client_ip_with_proxy(headers, peer, env::var_os("FLY_APP_NAME").is_some())
}

pub(crate) fn client_ip_from_ext(headers: &HeaderMap, extensions: &Extensions) -> String {
    let peer = extensions.get::<ConnectInfo<SocketAddr>>().map(|c| c.0);
    client_ip(headers, peer)
}

pub(crate) fn same_origin_ok(headers: &HeaderMap) -> bool {
    if let Some(origin) = headers.get(ORIGIN).and_then(|v| v.to_str().ok()) {
        let Some(host) = headers.get(HOST).and_then(|v| v.to_str().ok()) else {
            return false;
        };
        let host_port = origin
            .trim()
            .split_once("://")
            .and_then(|(_, rest)| rest.split('/').next())
            .filter(|s| !s.is_empty());
        return host_port.is_some_and(|oh| oh.eq_ignore_ascii_case(host.trim()));
    }
    if let Some(sfs) = headers.get("sec-fetch-site").and_then(|v| v.to_str().ok()) {
        let v = sfs.trim();
        return v.eq_ignore_ascii_case("same-origin") || v.eq_ignore_ascii_case("none");
    }
    true
}

pub fn extract_session_token(headers: &HeaderMap) -> Option<String> {
    let raw = headers.get(COOKIE)?.to_str().ok()?;
    for part in raw.split(';') {
        let mut kv = part.trim().splitn(2, '=');
        if kv.next()?.trim() == SESSION_COOKIE {
            let val = kv.next()?.trim();
            if val.len() == 64 && val.bytes().all(|b| b.is_ascii_hexdigit()) {
                return Some(val.to_string());
            }
        }
    }
    None
}

pub fn build_session_cookie(token: &str, headers: &HeaderMap) -> HeaderValue {
    let is_https = headers
        .get("x-forwarded-proto")
        .and_then(|v| v.to_str().ok())
        .and_then(|s| s.split(',').next())
        .map(|s| s.trim().eq_ignore_ascii_case("https"))
        .unwrap_or(false);
    let secure = if is_https { "; Secure" } else { "" };
    let val = format!(
        "{SESSION_COOKIE}={token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=31536000{secure}"
    );
    HeaderValue::from_str(&val).expect("valid cookie header")
}

pub(crate) fn ensure_player_limited(
    db: &Db,
    headers: &HeaderMap,
    guest_limiter: &LinkRateLimiter,
    ip: &str,
) -> Result<(String, Option<HeaderValue>), (StatusCode, Json<ApiError>)> {
    if let Some(tok) = extract_session_token(headers) {
        if let Some(pid) = db.resolve_session(&tok) {
            return Ok((pid, None));
        }
    }
    if !guest_limiter.check_and_record(ip, Instant::now()) {
        return Err(api_err(
            StatusCode::TOO_MANY_REQUESTS,
            "too many new sessions from this address — try again shortly",
        ));
    }
    let (pid, raw_token) = db
        .create_guest()
        .map_err(|msg| api_err(StatusCode::INTERNAL_SERVER_ERROR, msg))?;
    Ok((pid, Some(build_session_cookie(&raw_token, headers))))
}

pub(crate) fn too_many_requests(retry_secs: u64, error: &'static str) -> Response {
    let mut res = api_err(StatusCode::TOO_MANY_REQUESTS, error).into_response();
    if let Ok(val) = HeaderValue::from_str(&retry_secs.to_string()) {
        res.headers_mut().insert(RETRY_AFTER, val);
    }
    res
}

#[derive(Serialize)]
pub struct ApiError {
    pub(crate) error: &'static str,
}

pub(crate) fn api_err(status: StatusCode, error: &'static str) -> (StatusCode, Json<ApiError>) {
    (status, Json(ApiError { error }))
}

pub(crate) fn with_optional_cookie<T: Serialize>(body: T, cookie: Option<HeaderValue>) -> Response {
    let mut res = (StatusCode::OK, Json(body)).into_response();
    if let Some(c) = cookie {
        res.headers_mut().insert(SET_COOKIE, c);
    }
    res
}

#[derive(Serialize)]
pub struct CatalogResponse {
    #[serde(flatten)]
    catalog: catalog::CatalogPayload,
    events: Vec<db::EventStatus>,
}

pub async fn get_catalog(State(db): State<Arc<Db>>) -> Response {
    let events = db.run(|db| db.list_events(None, false)).await;
    let mut catalog = catalog::full_catalog();
    let active_unclaimed = catalog::active_event()
        .filter(|ev| events.iter().any(|s| s.id == ev.id && s.claimed_by.is_none()));
    catalog.gacha.rates = catalog::gacha_rates_for_event(active_unclaimed);
    let mut res = (StatusCode::OK, Json(CatalogResponse { catalog, events })).into_response();
    res.headers_mut()
        .insert(CACHE_CONTROL, HeaderValue::from_static("public, max-age=15"));
    res
}

pub async fn get_profile(
    State(db): State<Arc<Db>>,
    headers: HeaderMap,
) -> Result<Response, (StatusCode, Json<ApiError>)> {
    let Some(tok) = extract_session_token(&headers) else {
        return Ok(with_optional_cookie(db::default_guest_profile(), None));
    };
    let profile = db
        .run(move |db| {
            let Some(pid) = db.resolve_session(&tok) else {
                return Ok(db::default_guest_profile());
            };
            db.get_profile(&pid, db::utc_days_now())
        })
        .await
        .map_err(|msg| api_err(StatusCode::INTERNAL_SERVER_ERROR, msg))?;
    Ok(with_optional_cookie(profile, None))
}

fn deserialize_double_option<'de, T, D>(deserializer: D) -> Result<Option<Option<T>>, D::Error>
where
    T: Deserialize<'de>,
    D: serde::Deserializer<'de>,
{
    Deserialize::deserialize(deserializer).map(Some)
}

#[derive(Deserialize)]
pub struct UpdateProfileRequest {
    nickname: Option<String>,
    active_cat_id: Option<String>,
    #[serde(default, deserialize_with = "deserialize_double_option")]
    active_badge_id: Option<Option<String>>,
    #[serde(default)]
    onboarding_seen_add: Option<Vec<String>>,
    #[serde(default)]
    onboarding_reset: Option<bool>,
}

pub async fn post_profile_update(
    State(state): State<AppState>,
    extensions: Extensions,
    headers: HeaderMap,
    Json(req): Json<UpdateProfileRequest>,
) -> Result<Response, (StatusCode, Json<ApiError>)> {
    let ip = client_ip_from_ext(&headers, &extensions);
    let guest_limiter = Arc::clone(&state.guest_limiter);
    let (profile, cookie) = state
        .db
        .run(move |db| {
            let (pid, cookie) = ensure_player_limited(db, &headers, &guest_limiter, &ip)?;
            let badge_arg = req.active_badge_id.as_ref().map(|opt| opt.as_deref());
            db.update_profile_full(
                &pid,
                req.nickname.as_deref(),
                req.active_cat_id.as_deref(),
                badge_arg,
                req.onboarding_seen_add.as_deref(),
                req.onboarding_reset.unwrap_or(false),
            )
            .map_err(|msg| api_err(StatusCode::BAD_REQUEST, msg))?;
            let profile = db
                .get_profile(&pid, db::utc_days_now())
                .map_err(|msg| api_err(StatusCode::INTERNAL_SERVER_ERROR, msg))?;
            Ok((profile, cookie))
        })
        .await?;
    Ok(with_optional_cookie(profile, cookie))
}

#[derive(Serialize)]
struct SyncCodeResponse {
    sync_code: String,
}

pub async fn post_sync_code(
    State(state): State<AppState>,
    extensions: Extensions,
    headers: HeaderMap,
) -> Result<Response, Response> {
    let ip = client_ip_from_ext(&headers, &extensions);
    if let Err(retry) = state.sync_code_limiter.check_and_record_with_retry(&ip, Instant::now()) {
        return Err(too_many_requests(retry, "too many sync code requests — try again shortly"));
    }
    let guest_limiter = Arc::clone(&state.guest_limiter);
    let (sync_code, cookie) = state
        .db
        .run(move |db| {
            let (pid, cookie) = ensure_player_limited(db, &headers, &guest_limiter, &ip)?;
            let keep_token = cookie
                .as_ref()
                .and_then(|hv| hv.to_str().ok())
                .and_then(|s| s.strip_prefix("neko_session="))
                .and_then(|s| s.split(';').next())
                .map(str::to_string)
                .or_else(|| extract_session_token(&headers));
            let sync_code = db
                .generate_sync_code(&pid, keep_token.as_deref())
                .map_err(|msg| api_err(StatusCode::INTERNAL_SERVER_ERROR, msg))?;
            Ok::<_, (StatusCode, Json<ApiError>)>((sync_code, cookie))
        })
        .await
        .map_err(IntoResponse::into_response)?;
    Ok(with_optional_cookie(SyncCodeResponse { sync_code }, cookie))
}

#[derive(Deserialize)]
pub struct StatsQuery {
    duration: Option<String>,
    source: Option<String>,
}

pub async fn get_stats(
    State(db): State<Arc<Db>>,
    headers: HeaderMap,
    Query(q): Query<StatsQuery>,
) -> Result<Response, (StatusCode, Json<ApiError>)> {
    let dur_filter = match q.duration.as_deref() {
        Some("30") => Some(30),
        Some("60") => Some(60),
        _ => None,
    };
    let src_filter = match q.source.as_deref() {
        Some("solo") => Some("solo"),
        Some("battle") => Some("battle"),
        _ => None,
    };
    let Some(tok) = extract_session_token(&headers) else {
        return Ok(with_optional_cookie(db::empty_stats_payload(db::utc_days_now()), None));
    };
    let stats = db
        .run(move |db| {
            let Some(pid) = db.resolve_session(&tok) else {
                return Ok(db::empty_stats_payload(db::utc_days_now()));
            };
            db.get_stats(&pid, dur_filter, src_filter)
                .map_err(|msg| api_err(StatusCode::INTERNAL_SERVER_ERROR, msg))
        })
        .await?;
    Ok(with_optional_cookie(stats, None))
}

pub async fn get_train_mastery(
    State(db): State<Arc<Db>>,
    headers: HeaderMap,
) -> Result<Response, (StatusCode, Json<ApiError>)> {
    let Some(tok) = extract_session_token(&headers) else {
        return Ok(with_optional_cookie(db::empty_mastery_payload(), None));
    };
    let mastery = db
        .run(move |db| {
            let Some(pid) = db.resolve_session(&tok) else {
                return Ok(db::empty_mastery_payload());
            };
            db.get_mastery(&pid)
                .map_err(|msg| api_err(StatusCode::INTERNAL_SERVER_ERROR, msg))
        })
        .await?;
    Ok(with_optional_cookie(mastery, None))
}

pub async fn post_train_reset(
    State(db): State<Arc<Db>>,
    headers: HeaderMap,
) -> Result<Response, (StatusCode, Json<ApiError>)> {
    let Some(tok) = extract_session_token(&headers) else {
        return Ok(with_optional_cookie(OkResponse { ok: true }, None));
    };
    db.run(move |db| {
        if let Some(pid) = db.resolve_session(&tok) {
            db.reset_mastery(&pid)
                .map_err(|msg| api_err(StatusCode::INTERNAL_SERVER_ERROR, msg))?;
        }
        Ok(())
    })
    .await?;
    Ok(with_optional_cookie(OkResponse { ok: true }, None))
}

#[derive(Deserialize)]
pub struct LinkSyncRequest {
    sync_code: String,
}

pub async fn post_link(
    State(db): State<Arc<Db>>,
    State(limiter): State<Arc<LinkRateLimiter>>,
    headers: HeaderMap,
    extensions: Extensions,
    Json(req): Json<LinkSyncRequest>,
) -> Result<Response, Response> {
    let now = Instant::now();
    let ip = client_ip_from_ext(&headers, &extensions);
    if let Err(retry_secs) = limiter.check_and_record_with_retry(&ip, now) {
        return Err(too_many_requests(
            retry_secs,
            "too many sync code link attempts — try again in a few minutes",
        ));
    }

    let old_token = extract_session_token(&headers);
    let sync_code = req.sync_code;
    let outcome = db
        .run(move |db| {
            let (pid, new_token) = db
                .link_sync_code(&sync_code, old_token.as_deref())
                .map_err(|msg| (true, msg))?;
            let profile = db
                .get_profile(&pid, db::utc_days_now())
                .map_err(|msg| (false, msg))?;
            Ok((profile, new_token))
        })
        .await;
    let (profile, new_token) = match outcome {
        Ok(pair) => pair,
        Err((true, msg)) => {
            return Err(api_err(StatusCode::NOT_FOUND, msg).into_response());
        }
        Err((false, msg)) => {
            return Err(api_err(StatusCode::INTERNAL_SERVER_ERROR, msg).into_response());
        }
    };
    let cookie = build_session_cookie(&new_token, &headers);
    Ok(with_optional_cookie(profile, Some(cookie)))
}

pub fn build_clear_session_cookie(headers: &HeaderMap) -> HeaderValue {
    let is_https = headers
        .get("x-forwarded-proto")
        .and_then(|v| v.to_str().ok())
        .and_then(|s| s.split(',').next())
        .map(|s| s.trim().eq_ignore_ascii_case("https"))
        .unwrap_or(false);
    let secure = if is_https { "; Secure" } else { "" };
    let val = format!("{SESSION_COOKIE}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0{secure}");
    HeaderValue::from_str(&val).expect("valid cookie header")
}

pub async fn post_logout(State(db): State<Arc<Db>>, headers: HeaderMap) -> Response {
    if let Some(tok) = extract_session_token(&headers) {
        db.run(move |db| {
            if db.resolve_session(&tok).is_some() {
                db.delete_session(&tok);
            }
        })
        .await;
    }
    with_optional_cookie(OkResponse { ok: true }, Some(build_clear_session_cookie(&headers)))
}

#[derive(Deserialize)]
pub struct GachaPullRequest {
    count: u8,
    #[serde(default)]
    expected_event_id: Option<String>,
}

pub async fn post_gacha_pull(
    State(state): State<AppState>,
    extensions: Extensions,
    headers: HeaderMap,
    Json(req): Json<GachaPullRequest>,
) -> Result<Response, Response> {
    let ip = client_ip_from_ext(&headers, &extensions);
    if let Err(retry) = state.gacha_limiter.check_and_record_with_retry(&ip, Instant::now()) {
        return Err(too_many_requests(retry, "slow down — too many gacha pulls"));
    }
    let guest_limiter = Arc::clone(&state.guest_limiter);
    let (res, cookie) = state
        .db
        .run(move |db| {
            let (pid, cookie) = ensure_player_limited(db, &headers, &guest_limiter, &ip)?;
            let res = db
                .pull_gacha_with_event(&pid, req.count, req.expected_event_id.as_deref())
                .map_err(|msg| api_err(StatusCode::BAD_REQUEST, msg))?;
            Ok::<_, (StatusCode, Json<ApiError>)>((res, cookie))
        })
        .await
        .map_err(IntoResponse::into_response)?;
    Ok(with_optional_cookie(res, cookie))
}

#[derive(Serialize)]
struct UpgradeHouseResponse {
    house_tier: u8,
    total_points: u32,
}

pub async fn post_house_upgrade(
    State(state): State<AppState>,
    extensions: Extensions,
    headers: HeaderMap,
) -> Result<Response, (StatusCode, Json<ApiError>)> {
    let ip = client_ip_from_ext(&headers, &extensions);
    let guest_limiter = Arc::clone(&state.guest_limiter);
    let ((house_tier, total_points), cookie) = state
        .db
        .run(move |db| {
            let (pid, cookie) = ensure_player_limited(db, &headers, &guest_limiter, &ip)?;
            let pair = db
                .upgrade_house(&pid)
                .map_err(|msg| api_err(StatusCode::BAD_REQUEST, msg))?;
            Ok((pair, cookie))
        })
        .await?;
    Ok(with_optional_cookie(
        UpgradeHouseResponse {
            house_tier,
            total_points,
        },
        cookie,
    ))
}

#[derive(Deserialize)]
pub struct SetHouseCatsRequest {
    cat_ids: Vec<String>,
}

#[derive(Serialize)]
struct SetHouseCatsResponse {
    house_bonus_pct: u32,
}

pub async fn post_house_cats(
    State(state): State<AppState>,
    extensions: Extensions,
    headers: HeaderMap,
    Json(req): Json<SetHouseCatsRequest>,
) -> Result<Response, (StatusCode, Json<ApiError>)> {
    let ip = client_ip_from_ext(&headers, &extensions);
    let guest_limiter = Arc::clone(&state.guest_limiter);
    let (house_bonus_pct, cookie) = state
        .db
        .run(move |db| {
            let (pid, cookie) = ensure_player_limited(db, &headers, &guest_limiter, &ip)?;
            let pct = db
                .set_house_cats(&pid, &req.cat_ids)
                .map_err(|msg| api_err(StatusCode::BAD_REQUEST, msg))?;
            Ok((pct, cookie))
        })
        .await?;
    Ok(with_optional_cookie(
        SetHouseCatsResponse { house_bonus_pct },
        cookie,
    ))
}

#[derive(Deserialize)]
pub struct BuyDecorRequest {
    kind: String,
    id: String,
}

#[derive(Serialize)]
struct BuyDecorResponse {
    total_points: u32,
}

pub async fn post_house_buy_decor(
    State(state): State<AppState>,
    extensions: Extensions,
    headers: HeaderMap,
    Json(req): Json<BuyDecorRequest>,
) -> Result<Response, (StatusCode, Json<ApiError>)> {
    let ip = client_ip_from_ext(&headers, &extensions);
    let guest_limiter = Arc::clone(&state.guest_limiter);
    let (total_points, cookie) = state
        .db
        .run(move |db| {
            let (pid, cookie) = ensure_player_limited(db, &headers, &guest_limiter, &ip)?;
            let pts = db
                .buy_decor(&pid, &req.kind, &req.id)
                .map_err(|msg| api_err(StatusCode::BAD_REQUEST, msg))?;
            Ok((pts, cookie))
        })
        .await?;
    Ok(with_optional_cookie(
        BuyDecorResponse { total_points },
        cookie,
    ))
}

#[derive(Deserialize)]
pub struct SaveLayoutRequest {
    wall_theme: String,
    floor_theme: String,
    placements: Vec<Placement>,
}

#[derive(Serialize)]
pub(crate) struct OkResponse {
    pub(crate) ok: bool,
}

pub async fn put_house_layout(
    State(state): State<AppState>,
    extensions: Extensions,
    headers: HeaderMap,
    Json(req): Json<SaveLayoutRequest>,
) -> Result<Response, (StatusCode, Json<ApiError>)> {
    let ip = client_ip_from_ext(&headers, &extensions);
    let guest_limiter = Arc::clone(&state.guest_limiter);
    let cookie = state
        .db
        .run(move |db| {
            let (pid, cookie) = ensure_player_limited(db, &headers, &guest_limiter, &ip)?;
            db.save_house_layout(&pid, &req.wall_theme, &req.floor_theme, &req.placements)
                .map_err(|msg| api_err(StatusCode::BAD_REQUEST, msg))?;
            Ok(cookie)
        })
        .await?;
    Ok(with_optional_cookie(OkResponse { ok: true }, cookie))
}

#[derive(Serialize)]
struct SpecialEventClaimResponse {
    event: &'static catalog::SpecialEventDef,
    profile: ProfilePayload,
}

pub async fn post_claim_special_event(
    State(db): State<Arc<Db>>,
    headers: HeaderMap,
    Path(event_id): Path<String>,
) -> Result<Response, (StatusCode, Json<ApiError>)> {
    let Some(tok) = extract_session_token(&headers) else {
        return Err(api_err(
            StatusCode::UNAUTHORIZED,
            "sync your profile to claim this gift",
        ));
    };
    let body = db
        .run(move |db| {
            let pid = db.resolve_session(&tok).ok_or_else(|| {
                api_err(StatusCode::UNAUTHORIZED, "sync your profile to claim this gift")
            })?;
            let event = db.claim_special_event(&pid, &event_id).map_err(|err| match err {
                db::SpecialClaimErr::NotFound => api_err(StatusCode::NOT_FOUND, "unknown special event"),
                db::SpecialClaimErr::NotActive => api_err(StatusCode::BAD_REQUEST, "special event is not active today"),
                db::SpecialClaimErr::SyncRequired => api_err(StatusCode::FORBIDDEN, "sync code required to claim this gift"),
                db::SpecialClaimErr::AlreadyClaimed => api_err(StatusCode::CONFLICT, "special event already claimed"),
                db::SpecialClaimErr::Db => api_err(StatusCode::INTERNAL_SERVER_ERROR, "db error"),
            })?;
            let profile = db
                .get_profile(&pid, db::utc_days_now())
                .map_err(|msg| api_err(StatusCode::INTERNAL_SERVER_ERROR, msg))?;
            Ok(SpecialEventClaimResponse { event, profile })
        })
        .await?;
    Ok(with_optional_cookie(body, None))
}

#[derive(Deserialize)]
pub struct BuyAccessoryRequest {
    accessory_id: String,
}

pub async fn post_buy_accessory(
    State(state): State<AppState>,
    extensions: Extensions,
    headers: HeaderMap,
    Json(req): Json<BuyAccessoryRequest>,
) -> Result<Response, (StatusCode, Json<ApiError>)> {
    let ip = client_ip_from_ext(&headers, &extensions);
    let guest_limiter = Arc::clone(&state.guest_limiter);
    let (total_points, cookie) = state
        .db
        .run(move |db| {
            let (pid, cookie) = ensure_player_limited(db, &headers, &guest_limiter, &ip)?;
            let pts = db
                .buy_accessory(&pid, &req.accessory_id)
                .map_err(|msg| api_err(StatusCode::BAD_REQUEST, msg))?;
            Ok((pts, cookie))
        })
        .await?;
    Ok(with_optional_cookie(
        BuyDecorResponse { total_points },
        cookie,
    ))
}

#[derive(Deserialize)]
pub struct CatOutfitRequest {
    cat_id: String,
    hat_id: Option<String>,
    necklace_id: Option<String>,
    #[serde(default)]
    aura_mode: Option<String>,
}

pub async fn post_cat_outfit(
    State(state): State<AppState>,
    extensions: Extensions,
    headers: HeaderMap,
    Json(req): Json<CatOutfitRequest>,
) -> Result<Response, (StatusCode, Json<ApiError>)> {
    let ip = client_ip_from_ext(&headers, &extensions);
    let guest_limiter = Arc::clone(&state.guest_limiter);
    let cookie = state
        .db
        .run(move |db| {
            let (pid, cookie) = ensure_player_limited(db, &headers, &guest_limiter, &ip)?;
            db.set_cat_outfit_ex(
                &pid,
                &req.cat_id,
                req.hat_id.as_deref(),
                req.necklace_id.as_deref(),
                req.aura_mode.as_deref(),
            )
            .map_err(|msg| api_err(StatusCode::BAD_REQUEST, msg))?;
            Ok(cookie)
        })
        .await?;
    Ok(with_optional_cookie(OkResponse { ok: true }, cookie))
}

#[derive(Deserialize)]
pub struct LeaderboardQuery {
    metric: Option<String>,
    period: Option<String>,
}

pub async fn get_leaderboard(
    State(state): State<AppState>,
    extensions: Extensions,
    headers: HeaderMap,
    Query(q): Query<LeaderboardQuery>,
) -> Result<Response, Response> {
    let ip = client_ip_from_ext(&headers, &extensions);
    if let Err(retry) = state.leaderboard_limiter.check_and_record_with_retry(&ip, Instant::now()) {
        return Err(too_many_requests(retry, "too many leaderboard requests — try again shortly"));
    }
    let tok = extract_session_token(&headers);
    let metric = q.metric.unwrap_or_else(|| "wpm".to_string());
    let period = q.period.unwrap_or_else(|| "all".to_string());
    let board = state
        .db
        .run(move |db| {
            let viewer_id = tok.and_then(|t| db.resolve_session(&t));
            db.get_leaderboard_cached(
                &metric,
                &period,
                viewer_id.as_deref(),
                db::utc_days_now(),
                Duration::from_secs(15),
            )
        })
        .await
        .map_err(|msg| api_err(StatusCode::INTERNAL_SERVER_ERROR, msg).into_response())?;
    let mut res = (StatusCode::OK, Json(board)).into_response();
    res.headers_mut()
        .insert(CACHE_CONTROL, HeaderValue::from_static("private, max-age=15"));
    Ok(res)
}

pub async fn get_cat_stats(
    State(db): State<Arc<Db>>,
    headers: HeaderMap,
) -> Result<Response, (StatusCode, Json<ApiError>)> {
    let Some(tok) = extract_session_token(&headers) else {
        return Ok(with_optional_cookie(HashMap::<String, db::CatStatsRow>::new(), None));
    };
    let stats = db
        .run(move |db| {
            let Some(pid) = db.resolve_session(&tok) else {
                return Ok(HashMap::new());
            };
            db.get_cat_stats(&pid)
                .map_err(|msg| api_err(StatusCode::INTERNAL_SERVER_ERROR, msg))
        })
        .await?;
    Ok(with_optional_cookie(stats, None))
}

fn safe_backup_filename(nickname: &str) -> String {
    let slug: String = nickname
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || *c == '-' || *c == '_')
        .take(16)
        .collect::<String>()
        .to_ascii_lowercase();
    let name = if slug.is_empty() { "neko" } else { &slug };
    let date = db::format_utc_date(db::utc_days_now());
    format!("neko-backup-{name}-{date}.neko.json")
}

pub async fn get_profile_backup(
    State(db): State<Arc<Db>>,
    State(secret): State<BackupSecret>,
    headers: HeaderMap,
) -> Result<Response, (StatusCode, Json<ApiError>)> {
    let Some(tok) = extract_session_token(&headers) else {
        return Err(api_err(
            StatusCode::UNAUTHORIZED,
            "play a game or save a profile before downloading a backup",
        ));
    };
    let (envelope, nickname) = db
        .run(move |db| {
            let Some(pid) = db.resolve_session(&tok) else {
                return Err(api_err(
                    StatusCode::UNAUTHORIZED,
                    "play a game or save a profile before downloading a backup",
                ));
            };
            db.export_signed_backup(&pid, &secret)
                .map_err(|msg| api_err(StatusCode::INTERNAL_SERVER_ERROR, msg))
        })
        .await?;
    let body = serde_json::to_vec(&envelope)
        .map_err(|_| api_err(StatusCode::INTERNAL_SERVER_ERROR, "backup serialization failed"))?;
    let filename = safe_backup_filename(&nickname);
    let mut res = (StatusCode::OK, body).into_response();
    res.headers_mut().insert(
        CONTENT_TYPE,
        HeaderValue::from_static("application/json; charset=utf-8"),
    );
    res.headers_mut()
        .insert(CACHE_CONTROL, HeaderValue::from_static("no-store"));
    if let Ok(disp) = HeaderValue::from_str(&format!("attachment; filename=\"{filename}\"")) {
        res.headers_mut().insert(CONTENT_DISPOSITION, disp);
    }
    Ok(res)
}

#[derive(Serialize)]
struct RestoreBackupResponse {
    mode: RestoreMode,
    profile: ProfilePayload,
}

pub async fn post_restore_backup(
    State(db): State<Arc<Db>>,
    State(secret): State<BackupSecret>,
    headers: HeaderMap,
    body: Bytes,
) -> Result<Response, Response> {
    if body.len() > db::MAX_BACKUP_PAYLOAD_BYTES + 4096 {
        return Err(api_err(StatusCode::PAYLOAD_TOO_LARGE, "backup file is too large").into_response());
    }

    let envelope: SignedBackupEnvelope = match serde_json::from_slice(&body) {
        Ok(env) => env,
        Err(_) => {
            return Err(api_err(StatusCode::BAD_REQUEST, "invalid backup file format").into_response());
        }
    };

    let old_token = extract_session_token(&headers);
    let outcome = db
        .run(move |db| {
            let (pid, new_token, mode) = db
                .restore_signed_backup(&envelope, &secret, old_token.as_deref())
                .map_err(|msg| (true, msg))?;
            let profile = db
                .get_profile(&pid, db::utc_days_now())
                .map_err(|msg| (false, msg))?;
            Ok((profile, new_token, mode))
        })
        .await;
    let (profile, new_token, mode) = match outcome {
        Ok(triple) => triple,
        Err((true, msg)) => {
            return Err(api_err(StatusCode::BAD_REQUEST, msg).into_response());
        }
        Err((false, msg)) => {
            return Err(api_err(StatusCode::INTERNAL_SERVER_ERROR, msg).into_response());
        }
    };
    let cookie = build_session_cookie(&new_token, &headers);
    Ok(with_optional_cookie(
        RestoreBackupResponse { mode, profile },
        Some(cookie),
    ))
}

#[cfg(test)]
mod tests {
    use super::*;
    use axum::body::{to_bytes, Body};
    use axum::http::Request;
    use tower::ServiceExt;

    #[tokio::test]
    async fn api_catalog_profile_cookie_and_gacha_flow() {
        let db = Arc::new(Db::open_in_memory().unwrap());
        let app = crate::build_app(
            Arc::new(crate::runs::RunStore::new()),
            Arc::new(crate::rooms::RoomHub::new(Arc::clone(&db))),
            db,
            "static",
        );

        let cat_res = app
            .clone()
            .oneshot(Request::builder().uri("/api/catalog").body(Body::empty()).unwrap())
            .await
            .unwrap();
        assert_eq!(cat_res.status(), StatusCode::OK);
        assert_eq!(
            cat_res.headers().get(CACHE_CONTROL).and_then(|v| v.to_str().ok()),
            Some("public, max-age=15")
        );

        // First GET /api/profile returns default profile without writing a guest row or setting a cookie
        let prof_res = app
            .clone()
            .oneshot(Request::builder().uri("/api/profile").body(Body::empty()).unwrap())
            .await
            .unwrap();
        assert_eq!(prof_res.status(), StatusCode::OK);
        assert!(prof_res.headers().get(SET_COOKIE).is_none());
        let prof_json: serde_json::Value =
            serde_json::from_slice(&to_bytes(prof_res.into_body(), usize::MAX).await.unwrap()).unwrap();
        assert_eq!(prof_json["player_id"], "");
        assert_eq!(prof_json["points"], 150);

        // First mutating POST /api/profile/update provisions guest + Set-Cookie
        let init_res = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/api/profile/update")
                    .header("content-type", "application/json")
                    .body(Body::from("{}"))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(init_res.status(), StatusCode::OK);
        let cookie_hdr = init_res
            .headers()
            .get(SET_COOKIE)
            .unwrap()
            .to_str()
            .unwrap()
            .split(';')
            .next()
            .unwrap()
            .to_string();

        // Spend starter 100 pts on 1x gacha pull using the provisioned cookie
        let gacha_res = app
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/api/gacha/pull")
                    .header("content-type", "application/json")
                    .header(COOKIE, cookie_hdr)
                    .body(Body::from(r#"{"count":1}"#))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(gacha_res.status(), StatusCode::OK);
        let body = to_bytes(gacha_res.into_body(), usize::MAX).await.unwrap();
        assert!(std::str::from_utf8(&body).unwrap().contains("pulls"));
    }

    #[tokio::test]
    async fn link_endpoint_rate_limits_brute_force_attempts_per_ip() {
        let db = Arc::new(Db::open_in_memory().unwrap());
        let app = crate::build_app(
            Arc::new(crate::runs::RunStore::new()),
            Arc::new(crate::rooms::RoomHub::new(Arc::clone(&db))),
            db,
            "static",
        );

        let ip_a = ConnectInfo(SocketAddr::from(([203, 0, 113, 42], 1234)));
        let ip_b = ConnectInfo(SocketAddr::from(([203, 0, 113, 99], 1234)));

        // 5 invalid guesses from same peer IP -> 404, 6th -> 429 Too Many Requests
        // (spoofed x-forwarded-for headers do not bypass the per-IP limit)
        for attempt in 0..6 {
            let res = app
                .clone()
                .oneshot(
                    Request::builder()
                        .method("POST")
                        .uri("/api/profile/link")
                        .extension(ip_a)
                        .header("content-type", "application/json")
                        .header("x-forwarded-for", format!("198.51.100.{attempt}"))
                        .body(Body::from(r#"{"sync_code":"NEKO-AAAA-BBBB-CCCC-DDDD"}"#))
                        .unwrap(),
                )
                .await
                .unwrap();
            if attempt < 5 {
                assert_eq!(res.status(), StatusCode::NOT_FOUND);
            } else {
                assert_eq!(res.status(), StatusCode::TOO_MANY_REQUESTS);
                assert!(res.headers().contains_key(RETRY_AFTER));
            }
        }

        // Different peer IP is still allowed
        let other = app
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/api/profile/link")
                    .extension(ip_b)
                    .header("content-type", "application/json")
                    .body(Body::from(r#"{"sync_code":"NEKO-AAAA-BBBB-CCCC-DDDD"}"#))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(other.status(), StatusCode::NOT_FOUND);
    }

    #[tokio::test]
    async fn logout_revokes_only_current_browser_session() {
        let db = Arc::new(Db::open_in_memory().unwrap());
        let (pid, tok1) = db.create_guest().unwrap();
        assert!(!db.get_profile(&pid, db::utc_days_now()).unwrap().is_synced);

        let code = db.generate_sync_code(&pid, Some(&tok1)).unwrap();
        let (_, tok2) = db.link_sync_code(&code, None).unwrap();
        let p_before = db.get_profile(&pid, db::utc_days_now()).unwrap();
        assert!(p_before.is_synced);
        assert_eq!(db.session_count(&pid), 2);

        let app = crate::build_app(
            Arc::new(crate::runs::RunStore::new()),
            Arc::new(crate::rooms::RoomHub::new(Arc::clone(&db))),
            Arc::clone(&db),
            "static",
        );

        let res = app
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/api/profile/logout")
                    .header(COOKIE, format!("neko_session={tok2}"))
                    .body(Body::empty())
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(res.status(), StatusCode::OK);
        assert!(res
            .headers()
            .get(SET_COOKIE)
            .unwrap()
            .to_str()
            .unwrap()
            .contains("Max-Age=0"));

        // Device 2 logged out, device 1 remains active!
        assert!(db.resolve_session(&tok2).is_none());
        assert_eq!(db.resolve_session(&tok1).as_deref(), Some(pid.as_str()));
        assert_eq!(db.session_count(&pid), 1);
    }

    #[tokio::test]
    async fn relinking_replaces_existing_browser_session_instead_of_orphaning() {
        let db = Arc::new(Db::open_in_memory().unwrap());
        let (pid, tok1) = db.create_guest().unwrap();
        let code = db.generate_sync_code(&pid, Some(&tok1)).unwrap();

        let app = crate::build_app(
            Arc::new(crate::runs::RunStore::new()),
            Arc::new(crate::rooms::RoomHub::new(Arc::clone(&db))),
            Arc::clone(&db),
            "static",
        );

        let res = app
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/api/profile/link")
                    .header("content-type", "application/json")
                    .header(COOKIE, format!("neko_session={tok1}"))
                    .body(Body::from(format!(r#"{{"sync_code":"{code}"}}"#)))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(res.status(), StatusCode::OK);

        // Old browser cookie should be replaced, leaving 1 session instead of 2
        assert!(db.resolve_session(&tok1).is_none());
        assert_eq!(db.session_count(&pid), 1);
    }

    #[tokio::test]
    async fn api_signed_backup_export_relink_and_disaster_restore_flow() {
        let secret = BackupSecret::from_bytes(b"api-test-backup-secret".to_vec());
        let db1 = Arc::new(Db::open_in_memory().unwrap());
        let (pid, tok1) = db1.create_guest().unwrap();
        db1.update_profile(&pid, Some("MochiHero"), None).unwrap();

        let app1 = crate::build_app_with_secret(
            Arc::new(crate::runs::RunStore::new()),
            Arc::new(crate::rooms::RoomHub::new(Arc::clone(&db1))),
            Arc::clone(&db1),
            "static",
            secret.clone(),
        );

        // Export signed backup file
        let exp_res = app1
            .clone()
            .oneshot(
                Request::builder()
                    .uri("/api/profile/backup")
                    .header(COOKIE, format!("neko_session={tok1}"))
                    .body(Body::empty())
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(exp_res.status(), StatusCode::OK);
        assert!(exp_res
            .headers()
            .get(CONTENT_DISPOSITION)
            .unwrap()
            .to_str()
            .unwrap()
            .contains("neko-backup-mochihero-"));
        let backup_bytes = to_bytes(exp_res.into_body(), usize::MAX).await.unwrap();

        // Tampered backup rejected with 400
        let tampered_str = std::str::from_utf8(&backup_bytes)
            .unwrap()
            .replacen("MochiHero", "Cheater99", 1);
        let bad_res = app1
            .clone()
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/api/profile/backup/restore")
                    .header("content-type", "application/json")
                    .body(Body::from(tampered_str))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(bad_res.status(), StatusCode::BAD_REQUEST);

        // Restoring against live DB relinks without rollback (Option C)
        db1.update_profile(&pid, Some("LiveName"), None).unwrap();
        let relink_res = app1
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/api/profile/backup/restore")
                    .header("content-type", "application/json")
                    .body(Body::from(backup_bytes.clone()))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(relink_res.status(), StatusCode::OK);
        assert!(relink_res.headers().contains_key(SET_COOKIE));
        let relink_body: serde_json::Value =
            serde_json::from_slice(&to_bytes(relink_res.into_body(), usize::MAX).await.unwrap()).unwrap();
        assert_eq!(relink_body["mode"], "relinked");
        assert_eq!(relink_body["profile"]["nickname"], "LiveName");

        // Restoring against a brand-new DB restores the snapshot!
        let db2 = Arc::new(Db::open_in_memory().unwrap());
        let app2 = crate::build_app_with_secret(
            Arc::new(crate::runs::RunStore::new()),
            Arc::new(crate::rooms::RoomHub::new(Arc::clone(&db2))),
            Arc::clone(&db2),
            "static",
            secret,
        );
        let restore_res = app2
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/api/profile/backup/restore")
                    .header("content-type", "application/json")
                    .body(Body::from(backup_bytes))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(restore_res.status(), StatusCode::OK);
        let restore_body: serde_json::Value =
            serde_json::from_slice(&to_bytes(restore_res.into_body(), usize::MAX).await.unwrap()).unwrap();
        assert_eq!(restore_body["mode"], "restored");
        assert_eq!(restore_body["profile"]["nickname"], "MochiHero");
    }

    #[tokio::test]
    async fn api_catalog_and_leaderboard_reflect_event_lifecycle() {
        use rand::rngs::StdRng;
        use rand::SeedableRng;

        let db = Arc::new(Db::open_in_memory().unwrap());
        let app = crate::build_app(
            Arc::new(crate::runs::RunStore::new()),
            Arc::new(crate::rooms::RoomHub::new(Arc::clone(&db))),
            Arc::clone(&db),
            "static",
        );

        let before_res = app
            .clone()
            .oneshot(Request::builder().uri("/api/catalog").body(Body::empty()).unwrap())
            .await
            .unwrap();
        assert_eq!(before_res.status(), StatusCode::OK);
        let before: serde_json::Value =
            serde_json::from_slice(&to_bytes(before_res.into_body(), usize::MAX).await.unwrap()).unwrap();
        assert_eq!(before["events"][0]["id"], "xmas-2026");
        assert!(before["events"][0]["claimed_by"].is_null());
        assert_eq!(before["gacha"]["rates"]["common"], 64.89);
        assert_eq!(before["gacha"]["rates"]["event"], 0.1);

        let (p1, tok1) = db.create_guest().unwrap();
        db.update_profile(&p1, Some("Alice"), None).unwrap();
        let mut rng = StdRng::seed_from_u64(99);
        db.pull_gacha_inner(&p1, 1, None, db::unix_secs_now(), Some(10_000), &mut rng, || {})
            .unwrap();

        let after_res = app
            .clone()
            .oneshot(Request::builder().uri("/api/catalog").body(Body::empty()).unwrap())
            .await
            .unwrap();
        let after: serde_json::Value =
            serde_json::from_slice(&to_bytes(after_res.into_body(), usize::MAX).await.unwrap()).unwrap();
        let cb = &after["events"][0]["claimed_by"];
        assert_eq!(cb["nickname"], "Alice");
        assert!(cb.get("player_id").is_none());
        assert!(cb.get("is_you").is_none());
        assert_eq!(after["gacha"]["rates"]["common"], 64.99);
        assert!(after["gacha"]["rates"].get("event").is_none());

        let lb_me_res = app
            .clone()
            .oneshot(
                Request::builder()
                    .uri("/api/leaderboard")
                    .header(COOKIE, format!("{SESSION_COOKIE}={tok1}"))
                    .body(Body::empty())
                    .unwrap(),
            )
            .await
            .unwrap();
        let lb_me: serde_json::Value =
            serde_json::from_slice(&to_bytes(lb_me_res.into_body(), usize::MAX).await.unwrap()).unwrap();
        assert_eq!(lb_me["active_event"]["claimed_by"]["is_you"], true);

        let lb_anon_res = app
            .clone()
            .oneshot(Request::builder().uri("/api/leaderboard").body(Body::empty()).unwrap())
            .await
            .unwrap();
        let lb_anon: serde_json::Value =
            serde_json::from_slice(&to_bytes(lb_anon_res.into_body(), usize::MAX).await.unwrap()).unwrap();
        assert_eq!(lb_anon["active_event"]["claimed_by"]["is_you"], false);

        // /api/gacha/pull accepts optional expected_event_id
        let (_, tok2) = db.create_guest().unwrap();
        let pull_res = app
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/api/gacha/pull")
                    .header(CONTENT_TYPE, "application/json")
                    .header(COOKIE, format!("{SESSION_COOKIE}={tok2}"))
                    .body(Body::from(r#"{"count":1,"expected_event_id":"xmas-2026"}"#))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(pull_res.status(), StatusCode::OK);
    }

    #[test]
    fn client_ip_only_trusts_fly_header_when_enabled() {
        let mut h = HeaderMap::new();
        h.insert("x-forwarded-for", HeaderValue::from_static("1.2.3.4, 5.6.7.8"));
        h.insert("fly-client-ip", HeaderValue::from_static("203.0.113.77"));
        let peer: SocketAddr = "10.0.0.5:12345".parse().unwrap();
        assert_eq!(client_ip_with_proxy(&h, Some(peer), false), "10.0.0.5");
        assert_eq!(client_ip_with_proxy(&h, Some(peer), true), "203.0.113.77");
        h.remove("fly-client-ip");
        assert_eq!(client_ip_with_proxy(&h, Some(peer), true), "10.0.0.5");

        // IPv6 /128 addresses within the same /64 collapse to one limiter bucket; IPv4-mapped maps to IPv4
        h.insert("fly-client-ip", HeaderValue::from_static("2001:db8:abcd:1234::1"));
        let k1 = client_ip_with_proxy(&h, Some(peer), true);
        h.insert("fly-client-ip", HeaderValue::from_static("2001:db8:abcd:1234:ffff::dead:beef"));
        let k2 = client_ip_with_proxy(&h, Some(peer), true);
        assert_eq!(k1, "2001:db8:abcd:1234::/64");
        assert_eq!(k1, k2);
        h.insert("fly-client-ip", HeaderValue::from_static("::ffff:198.51.100.9"));
        assert_eq!(client_ip_with_proxy(&h, Some(peer), true), "198.51.100.9");
    }

    #[test]
    fn rate_limiter_fails_closed_at_max_tracked_capacity() {
        let lim = LinkRateLimiter::with_capacity(Duration::from_secs(60), 2, 2);
        let now = Instant::now();
        assert!(lim.check_and_record("ip1", now));
        assert!(lim.check_and_record("ip2", now));
        assert!(!lim.check_and_record("ip3", now));
        assert!(lim.check_and_record("ip1", now));
        assert!(!lim.check_and_record("ip1", now));
        // After window elapses, ip3 is accepted again
        assert!(lim.check_and_record("ip3", now + Duration::from_secs(61)));
    }

    #[tokio::test]
    async fn cookieless_stats_cat_stats_backup_and_restore_content_type() {
        let db = Arc::new(Db::open_in_memory().unwrap());
        let app = crate::build_app(
            Arc::new(crate::runs::RunStore::new()),
            Arc::new(crate::rooms::RoomHub::new(Arc::clone(&db))),
            Arc::clone(&db),
            "static",
        );
        let s = app.clone().oneshot(Request::builder().uri("/api/stats").body(Body::empty()).unwrap()).await.unwrap();
        assert_eq!(s.status(), StatusCode::OK);
        assert!(s.headers().get(SET_COOKIE).is_none());
        let cs = app.clone().oneshot(Request::builder().uri("/api/cats/stats").body(Body::empty()).unwrap()).await.unwrap();
        assert_eq!(cs.status(), StatusCode::OK);
        assert!(cs.headers().get(SET_COOKIE).is_none());
        let bk = app.clone().oneshot(Request::builder().uri("/api/profile/backup").body(Body::empty()).unwrap()).await.unwrap();
        assert_eq!(bk.status(), StatusCode::UNAUTHORIZED);
        assert_eq!(db.player_count(), 0);

        let bad_ct = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/api/profile/backup/restore")
                    .header(CONTENT_TYPE, "text/plain")
                    .body(Body::from("{}"))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(bad_ct.status(), StatusCode::UNSUPPORTED_MEDIA_TYPE);

        // Guest creation per-IP cap (10/min) throttles 11th cookieless sync-code
        for i in 0..10 {
            let r = app
                .clone()
                .oneshot(
                    Request::builder()
                        .method("POST")
                        .uri("/api/profile/update")
                        .header(CONTENT_TYPE, "application/json")
                        .body(Body::from(format!(r#"{{"nickname":"G{i}"}}"#)))
                        .unwrap(),
                )
                .await
                .unwrap();
            assert_eq!(r.status(), StatusCode::OK, "i={i}");
        }
        let eleventh = app
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/api/profile/update")
                    .header(CONTENT_TYPE, "application/json")
                    .body(Body::from(r#"{"nickname":"G10"}"#))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(eleventh.status(), StatusCode::TOO_MANY_REQUESTS);
    }

    #[tokio::test]
    async fn leaderboard_endpoint_sets_private_cache_control() {
        let db = Arc::new(Db::open_in_memory().unwrap());
        let app = crate::build_app(
            Arc::new(crate::runs::RunStore::new()),
            Arc::new(crate::rooms::RoomHub::new(Arc::clone(&db))),
            db,
            "static",
        );
        let res = app
            .oneshot(Request::builder().uri("/api/leaderboard").body(Body::empty()).unwrap())
            .await
            .unwrap();
        assert_eq!(res.status(), StatusCode::OK);
        assert_eq!(
            res.headers().get(CACHE_CONTROL).and_then(|v| v.to_str().ok()),
            Some("private, max-age=15")
        );
    }

    #[test]
    fn update_profile_request_distinguishes_omitted_null_and_badge_id() {
        let omitted: UpdateProfileRequest = serde_json::from_str(r#"{"nickname":"Mochi"}"#).unwrap();
        assert_eq!(omitted.active_badge_id, None);
        let cleared: UpdateProfileRequest = serde_json::from_str(r#"{"active_badge_id":null}"#).unwrap();
        assert_eq!(cleared.active_badge_id, Some(None));
        let set: UpdateProfileRequest = serde_json::from_str(r#"{"active_badge_id":"cat_master"}"#).unwrap();
        assert_eq!(set.active_badge_id, Some(Some("cat_master".to_string())));
    }

    #[tokio::test]
    async fn train_mastery_cookieless_does_not_create_guest_and_reset_clears_data() {
        let db = Arc::new(Db::open_in_memory().unwrap());
        let app = crate::build_app(
            Arc::new(crate::runs::RunStore::new()),
            Arc::new(crate::rooms::RoomHub::new(Arc::clone(&db))),
            Arc::clone(&db),
            "static",
        );

        // Review Focus #3: cookieless GET /api/train/mastery returns empty payload & creates 0 guests
        let res = app
            .clone()
            .oneshot(Request::builder().uri("/api/train/mastery").body(Body::empty()).unwrap())
            .await
            .unwrap();
        assert_eq!(res.status(), StatusCode::OK);
        let body: serde_json::Value =
            serde_json::from_slice(&axum::body::to_bytes(res.into_body(), 64 * 1024).await.unwrap()).unwrap();
        assert_eq!(body["tracked_pairs"], 0);
        assert_eq!(body["pairs"].as_array().unwrap().len(), 0);
        assert_eq!(db.player_count(), 0);

        // Authenticated player with mastery data -> GET returns it, POST /api/train/reset wipes it
        let (pid, tok) = db.create_guest().unwrap();
        let mut stats = db::PairStatsMap::new();
        stats.insert("ec".into(), [10, 2, 2_100]);
        db.merge_pair_stats(&pid, &stats).unwrap();

        let m_res = app
            .clone()
            .oneshot(
                Request::builder()
                    .uri("/api/train/mastery")
                    .header(COOKIE, format!("neko_session={tok}"))
                    .body(Body::empty())
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(m_res.status(), StatusCode::OK);
        let m_json: serde_json::Value =
            serde_json::from_slice(&axum::body::to_bytes(m_res.into_body(), 64 * 1024).await.unwrap()).unwrap();
        assert_eq!(m_json["tracked_pairs"], 1);

        let reset_res = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/api/train/reset")
                    .header(COOKIE, format!("neko_session={tok}"))
                    .body(Body::empty())
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(reset_res.status(), StatusCode::OK);
        assert_eq!(db.get_mastery(&pid).unwrap().tracked_pairs, 0);
    }

    #[tokio::test]
    async fn api_profile_update_onboarding_seen_add_and_reset() {
        let db = Arc::new(Db::open_in_memory().unwrap());
        let app = crate::build_app(
            Arc::new(crate::runs::RunStore::new()),
            Arc::new(crate::rooms::RoomHub::new(Arc::clone(&db))),
            Arc::clone(&db),
            "static",
        );
        let (pid, tok) = db.create_guest().unwrap();
        db.generate_sync_code(&pid, Some(&tok)).unwrap();
        let cookie = format!("neko_session={tok}");

        let p0_res = app
            .clone()
            .oneshot(
                Request::builder()
                    .uri("/api/profile")
                    .header(COOKIE, &cookie)
                    .body(Body::empty())
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(p0_res.status(), StatusCode::OK);
        let p0: serde_json::Value =
            serde_json::from_slice(&axum::body::to_bytes(p0_res.into_body(), 64 * 1024).await.unwrap()).unwrap();
        assert_eq!(p0["onboarding_seen"], serde_json::json!([]));

        let add1 = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/api/profile/update")
                    .header("content-type", "application/json")
                    .header(COOKIE, &cookie)
                    .body(Body::from(r#"{"onboarding_seen_add":["play","profile","INVALID!"]}"#))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(add1.status(), StatusCode::OK);
        let p1: serde_json::Value =
            serde_json::from_slice(&axum::body::to_bytes(add1.into_body(), 64 * 1024).await.unwrap()).unwrap();
        assert_eq!(p1["onboarding_seen"], serde_json::json!(["play", "profile"]));

        let add2 = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/api/profile/update")
                    .header("content-type", "application/json")
                    .header(COOKIE, &cookie)
                    .body(Body::from(r#"{"onboarding_seen_add":["house"]}"#))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(add2.status(), StatusCode::OK);
        let p2: serde_json::Value =
            serde_json::from_slice(&axum::body::to_bytes(add2.into_body(), 64 * 1024).await.unwrap()).unwrap();
        assert_eq!(p2["onboarding_seen"], serde_json::json!(["play", "profile", "house"]));

        let reset = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/api/profile/update")
                    .header("content-type", "application/json")
                    .header(COOKIE, &cookie)
                    .body(Body::from(r#"{"onboarding_reset":true}"#))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(reset.status(), StatusCode::OK);
        let p3: serde_json::Value =
            serde_json::from_slice(&axum::body::to_bytes(reset.into_body(), 64 * 1024).await.unwrap()).unwrap();
        assert_eq!(p3["onboarding_seen"], serde_json::json!([]));
    }
}
