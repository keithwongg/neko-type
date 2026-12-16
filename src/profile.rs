use std::sync::Arc;

use axum::extract::State;
use axum::http::header::{COOKIE, SET_COOKIE};
use axum::http::{HeaderMap, HeaderValue, StatusCode};
use axum::response::{IntoResponse, Response};
use axum::Json;
use serde::{Deserialize, Serialize};

use crate::catalog;
use crate::db::{self, Db, Placement};

const SESSION_COOKIE: &str = "neko_session";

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

pub fn ensure_player(
    db: &Db,
    headers: &HeaderMap,
) -> Result<(String, Option<HeaderValue>), (StatusCode, Json<ApiError>)> {
    if let Some(tok) = extract_session_token(headers) {
        if let Some(pid) = db.resolve_session(&tok) {
            return Ok((pid, None));
        }
    }
    let (pid, raw_token) = db
        .create_guest()
        .map_err(|msg| api_err(StatusCode::INTERNAL_SERVER_ERROR, msg))?;
    Ok((pid, Some(build_session_cookie(&raw_token, headers))))
}

#[derive(Serialize)]
pub struct ApiError {
    error: &'static str,
}

fn api_err(status: StatusCode, error: &'static str) -> (StatusCode, Json<ApiError>) {
    (status, Json(ApiError { error }))
}

fn with_optional_cookie<T: Serialize>(body: T, cookie: Option<HeaderValue>) -> Response {
    let mut res = (StatusCode::OK, Json(body)).into_response();
    if let Some(c) = cookie {
        res.headers_mut().insert(SET_COOKIE, c);
    }
    res
}

pub async fn get_catalog() -> Json<catalog::CatalogPayload> {
    Json(catalog::full_catalog())
}

pub async fn get_profile(
    State(db): State<Arc<Db>>,
    headers: HeaderMap,
) -> Result<Response, (StatusCode, Json<ApiError>)> {
    let (pid, cookie) = ensure_player(&db, &headers)?;
    let profile = db
        .get_profile(&pid, db::utc_days_now())
        .map_err(|msg| api_err(StatusCode::INTERNAL_SERVER_ERROR, msg))?;
    Ok(with_optional_cookie(profile, cookie))
}

#[derive(Deserialize)]
pub struct UpdateProfileRequest {
    nickname: Option<String>,
    active_cat_id: Option<String>,
}

pub async fn post_profile_update(
    State(db): State<Arc<Db>>,
    headers: HeaderMap,
    Json(req): Json<UpdateProfileRequest>,
) -> Result<Response, (StatusCode, Json<ApiError>)> {
    let (pid, cookie) = ensure_player(&db, &headers)?;
    db.update_profile(&pid, req.nickname.as_deref(), req.active_cat_id.as_deref())
        .map_err(|msg| api_err(StatusCode::BAD_REQUEST, msg))?;
    let profile = db
        .get_profile(&pid, db::utc_days_now())
        .map_err(|msg| api_err(StatusCode::INTERNAL_SERVER_ERROR, msg))?;
    Ok(with_optional_cookie(profile, cookie))
}

#[derive(Serialize)]
struct SyncCodeResponse {
    sync_code: String,
}

pub async fn post_sync_code(
    State(db): State<Arc<Db>>,
    headers: HeaderMap,
) -> Result<Response, (StatusCode, Json<ApiError>)> {
    let (pid, cookie) = ensure_player(&db, &headers)?;
    let sync_code = db
        .generate_sync_code(&pid)
        .map_err(|msg| api_err(StatusCode::INTERNAL_SERVER_ERROR, msg))?;
    Ok(with_optional_cookie(SyncCodeResponse { sync_code }, cookie))
}

#[derive(Deserialize)]
pub struct LinkSyncRequest {
    sync_code: String,
}

pub async fn post_link(
    State(db): State<Arc<Db>>,
    headers: HeaderMap,
    Json(req): Json<LinkSyncRequest>,
) -> Result<Response, (StatusCode, Json<ApiError>)> {
    let (pid, new_token) = db
        .link_sync_code(&req.sync_code)
        .map_err(|msg| api_err(StatusCode::NOT_FOUND, msg))?;
    let profile = db
        .get_profile(&pid, db::utc_days_now())
        .map_err(|msg| api_err(StatusCode::INTERNAL_SERVER_ERROR, msg))?;
    let cookie = build_session_cookie(&new_token, &headers);
    Ok(with_optional_cookie(profile, Some(cookie)))
}

#[derive(Deserialize)]
pub struct GachaPullRequest {
    count: u8,
}

pub async fn post_gacha_pull(
    State(db): State<Arc<Db>>,
    headers: HeaderMap,
    Json(req): Json<GachaPullRequest>,
) -> Result<Response, (StatusCode, Json<ApiError>)> {
    let (pid, cookie) = ensure_player(&db, &headers)?;
    let res = db
        .pull_gacha(&pid, req.count)
        .map_err(|msg| api_err(StatusCode::BAD_REQUEST, msg))?;
    Ok(with_optional_cookie(res, cookie))
}

#[derive(Serialize)]
struct UpgradeHouseResponse {
    house_tier: u8,
    total_points: u32,
}

pub async fn post_house_upgrade(
    State(db): State<Arc<Db>>,
    headers: HeaderMap,
) -> Result<Response, (StatusCode, Json<ApiError>)> {
    let (pid, cookie) = ensure_player(&db, &headers)?;
    let (house_tier, total_points) = db
        .upgrade_house(&pid)
        .map_err(|msg| api_err(StatusCode::BAD_REQUEST, msg))?;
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
    State(db): State<Arc<Db>>,
    headers: HeaderMap,
    Json(req): Json<SetHouseCatsRequest>,
) -> Result<Response, (StatusCode, Json<ApiError>)> {
    let (pid, cookie) = ensure_player(&db, &headers)?;
    let house_bonus_pct = db
        .set_house_cats(&pid, &req.cat_ids)
        .map_err(|msg| api_err(StatusCode::BAD_REQUEST, msg))?;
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
    State(db): State<Arc<Db>>,
    headers: HeaderMap,
    Json(req): Json<BuyDecorRequest>,
) -> Result<Response, (StatusCode, Json<ApiError>)> {
    let (pid, cookie) = ensure_player(&db, &headers)?;
    let total_points = db
        .buy_decor(&pid, &req.kind, &req.id)
        .map_err(|msg| api_err(StatusCode::BAD_REQUEST, msg))?;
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
struct OkResponse {
    ok: bool,
}

pub async fn put_house_layout(
    State(db): State<Arc<Db>>,
    headers: HeaderMap,
    Json(req): Json<SaveLayoutRequest>,
) -> Result<Response, (StatusCode, Json<ApiError>)> {
    let (pid, cookie) = ensure_player(&db, &headers)?;
    db.save_house_layout(&pid, &req.wall_theme, &req.floor_theme, &req.placements)
        .map_err(|msg| api_err(StatusCode::BAD_REQUEST, msg))?;
    Ok(with_optional_cookie(OkResponse { ok: true }, cookie))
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

        // First /api/profile provisions guest + Set-Cookie
        let prof_res = app
            .clone()
            .oneshot(Request::builder().uri("/api/profile").body(Body::empty()).unwrap())
            .await
            .unwrap();
        assert_eq!(prof_res.status(), StatusCode::OK);
        let cookie_hdr = prof_res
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
}
