mod bots;
mod catalog;
mod db;
mod duel;
mod profile;
mod qr;
mod quotes;
mod rooms;
mod runs;
mod social;
mod words;

use std::env;
use std::net::SocketAddr;
use std::path::Path;
use std::process;
use std::sync::Arc;
use std::time::Duration;

use axum::extract::{DefaultBodyLimit, FromRef, Query, Request};
use axum::http::header::{
    CACHE_CONTROL, CONTENT_TYPE, COOKIE, REFERRER_POLICY, STRICT_TRANSPORT_SECURITY,
    X_CONTENT_TYPE_OPTIONS, X_FRAME_OPTIONS,
};
use axum::http::{HeaderValue, Method, StatusCode};
use axum::middleware::{self, Next};
use axum::response::{IntoResponse, Response};
use axum::routing::{get, post, put};
use axum::Router;
use serde::Deserialize;
use serde_json::json;
use tower_http::services::{ServeDir, ServeFile};

use db::{BackupSecret, Db};
use profile::LinkRateLimiter;
use rooms::RoomHub;
use runs::RunStore;

#[derive(Clone)]
pub struct AppState {
    pub runs: Arc<RunStore>,
    pub rooms: Arc<RoomHub>,
    pub db: Arc<Db>,
    pub link_limiter: Arc<LinkRateLimiter>,
    pub guest_limiter: Arc<LinkRateLimiter>,
    pub gacha_limiter: Arc<LinkRateLimiter>,
    pub sync_code_limiter: Arc<LinkRateLimiter>,
    pub runs_limiter: Arc<LinkRateLimiter>,
    pub leaderboard_limiter: Arc<LinkRateLimiter>,
    pub social_limiter: Arc<LinkRateLimiter>,
    pub social_read_limiter: Arc<LinkRateLimiter>,
    pub social_write_limiter: Arc<LinkRateLimiter>,
    pub backup_secret: BackupSecret,
}

impl FromRef<AppState> for Arc<RunStore> {
    fn from_ref(state: &AppState) -> Self {
        Arc::clone(&state.runs)
    }
}

impl FromRef<AppState> for Arc<RoomHub> {
    fn from_ref(state: &AppState) -> Self {
        Arc::clone(&state.rooms)
    }
}

impl FromRef<AppState> for Arc<Db> {
    fn from_ref(state: &AppState) -> Self {
        Arc::clone(&state.db)
    }
}

impl FromRef<AppState> for Arc<LinkRateLimiter> {
    fn from_ref(state: &AppState) -> Self {
        Arc::clone(&state.link_limiter)
    }
}

impl FromRef<AppState> for BackupSecret {
    fn from_ref(state: &AppState) -> Self {
        state.backup_secret.clone()
    }
}

#[derive(Deserialize)]
struct ManifestQuery {
    icon: Option<String>,
}

async fn get_manifest(Query(q): Query<ManifestQuery>) -> Response {
    let (name, bg, theme, icons) = match q.icon.as_deref().unwrap_or("paw") {
        "paw-dark" => (
            "Neko Type",
            "#19130f",
            "#19130f",
            json!([
                { "src": "/icons/icon-paw-dark-192.png", "sizes": "192x192", "type": "image/png", "purpose": "any" },
                { "src": "/icons/icon-paw-dark-512.png", "sizes": "512x512", "type": "image/png", "purpose": "any" },
                { "src": "/icons/icon-paw-dark-maskable-512.png", "sizes": "512x512", "type": "image/png", "purpose": "maskable" }
            ]),
        ),
        "code" => (
            "Workspace",
            "#252526",
            "#252526",
            json!([
                { "src": "/icons/icon-code-192.png", "sizes": "192x192", "type": "image/png", "purpose": "any" },
                { "src": "/icons/icon-code-512.png", "sizes": "512x512", "type": "image/png", "purpose": "any" },
                { "src": "/icons/icon-code-512.png", "sizes": "512x512", "type": "image/png", "purpose": "maskable" }
            ]),
        ),
        "sheet" => (
            "Tracker",
            "#217346",
            "#217346",
            json!([
                { "src": "/icons/icon-sheet-192.png", "sizes": "192x192", "type": "image/png", "purpose": "any" },
                { "src": "/icons/icon-sheet-512.png", "sizes": "512x512", "type": "image/png", "purpose": "any" },
                { "src": "/icons/icon-sheet-512.png", "sizes": "512x512", "type": "image/png", "purpose": "maskable" }
            ]),
        ),
        "chat" => (
            "Chat",
            "#212121",
            "#212121",
            json!([
                { "src": "/icons/icon-chat-192.png", "sizes": "192x192", "type": "image/png", "purpose": "any" },
                { "src": "/icons/icon-chat-512.png", "sizes": "512x512", "type": "image/png", "purpose": "any" },
                { "src": "/icons/icon-chat-512.png", "sizes": "512x512", "type": "image/png", "purpose": "maskable" }
            ]),
        ),
        "spark" => (
            "Assistant",
            "#262624",
            "#262624",
            json!([
                { "src": "/icons/icon-spark-192.png", "sizes": "192x192", "type": "image/png", "purpose": "any" },
                { "src": "/icons/icon-spark-512.png", "sizes": "512x512", "type": "image/png", "purpose": "any" },
                { "src": "/icons/icon-spark-512.png", "sizes": "512x512", "type": "image/png", "purpose": "maskable" }
            ]),
        ),
        "note" => (
            "Notes",
            "#262626",
            "#262626",
            json!([
                { "src": "/icons/icon-note-192.png", "sizes": "192x192", "type": "image/png", "purpose": "any" },
                { "src": "/icons/icon-note-512.png", "sizes": "512x512", "type": "image/png", "purpose": "any" },
                { "src": "/icons/icon-note-512.png", "sizes": "512x512", "type": "image/png", "purpose": "maskable" }
            ]),
        ),
        _ => (
            "Neko Type",
            "#f4ece0",
            "#f4ece0",
            json!([
                { "src": "/icons/icon-192.png", "sizes": "192x192", "type": "image/png", "purpose": "any" },
                { "src": "/icons/icon-512.png", "sizes": "512x512", "type": "image/png", "purpose": "any" },
                { "src": "/icons/icon-maskable-512.png", "sizes": "512x512", "type": "image/png", "purpose": "maskable" }
            ]),
        ),
    };
    let body = json!({
        "id": "/",
        "name": name,
        "short_name": name,
        "start_url": "/",
        "scope": "/",
        "display": "standalone",
        "background_color": bg,
        "theme_color": theme,
        "icons": icons,
    })
    .to_string();
    (
        [
            (CONTENT_TYPE, HeaderValue::from_static("application/manifest+json; charset=utf-8")),
            (CACHE_CONTROL, HeaderValue::from_static("no-cache")),
        ],
        body,
    )
        .into_response()
}

async fn security_and_cache_headers(req: Request, next: Next) -> Response {
    let path = req.uri().path().to_string();
    if path.starts_with("/ws/") && !profile::same_origin_ok(req.headers()) {
        return (StatusCode::FORBIDDEN, "cross-origin websocket rejected").into_response();
    }
    let is_mutation = matches!(
        *req.method(),
        Method::POST | Method::PUT | Method::PATCH | Method::DELETE
    );
    if is_mutation
        && req.headers().contains_key(COOKIE)
        && !profile::same_origin_ok(req.headers())
    {
        return profile::api_err(StatusCode::FORBIDDEN, "cross-origin request blocked").into_response();
    }

    let is_api = path.starts_with("/api/");
    let is_static = !is_api && !path.starts_with("/ws/");
    let is_https = env::var_os("FLY_APP_NAME").is_some()
        || req
            .headers()
            .get("x-forwarded-proto")
            .and_then(|v| v.to_str().ok())
            .and_then(|s| s.split(',').next())
            .is_some_and(|s| s.trim().eq_ignore_ascii_case("https"));

    let mut res = next.run(req).await;
    let hdrs = res.headers_mut();
    hdrs.insert(X_CONTENT_TYPE_OPTIONS, HeaderValue::from_static("nosniff"));
    hdrs.insert(X_FRAME_OPTIONS, HeaderValue::from_static("DENY"));
    hdrs.insert(REFERRER_POLICY, HeaderValue::from_static("same-origin"));
    if is_https {
        hdrs.insert(
            STRICT_TRANSPORT_SECURITY,
            HeaderValue::from_static("max-age=31536000; includeSubDomains"),
        );
    }
    if is_api && !hdrs.contains_key(CACHE_CONTROL) {
        hdrs.insert(CACHE_CONTROL, HeaderValue::from_static("private, no-store"));
    } else if is_static && !hdrs.contains_key(CACHE_CONTROL) {
        // ponytail: short TTL instead of a JS/CSS bundler with content hashes; add hashing if 5m post-deploy staleness hurts
        let is_subresource = path != "/sw.js"
            && (path.ends_with(".js")
                || path.ends_with(".css")
                || path.ends_with(".svg")
                || path.ends_with(".png"));
        let val = if is_subresource {
            HeaderValue::from_static("public, max-age=300, stale-while-revalidate=3600")
        } else {
            HeaderValue::from_static("no-cache")
        };
        hdrs.insert(CACHE_CONTROL, val);
    }
    res
}

pub fn build_app(
    runs: Arc<RunStore>,
    rooms: Arc<RoomHub>,
    db: Arc<Db>,
    static_dir: &str,
) -> Router {
    build_app_with_secret(runs, rooms, db, static_dir, BackupSecret::from_env())
}

pub fn build_app_with_secret(
    runs: Arc<RunStore>,
    rooms: Arc<RoomHub>,
    db: Arc<Db>,
    static_dir: &str,
    backup_secret: BackupSecret,
) -> Router {
    let index_path = format!("{static_dir}/index.html");
    let state = AppState {
        runs,
        rooms,
        db,
        link_limiter: Arc::new(LinkRateLimiter::new()),
        guest_limiter: Arc::new(LinkRateLimiter::with_limits(Duration::from_secs(60), 10)),
        gacha_limiter: Arc::new(LinkRateLimiter::with_limits(Duration::from_secs(60), 60)),
        sync_code_limiter: Arc::new(LinkRateLimiter::with_limits(Duration::from_secs(60), 10)),
        runs_limiter: Arc::new(LinkRateLimiter::with_limits(Duration::from_secs(60), 60)),
        leaderboard_limiter: Arc::new(LinkRateLimiter::with_limits(Duration::from_secs(60), 60)),
        social_limiter: Arc::new(LinkRateLimiter::with_limits(
            social::SOCIAL_RATE_WINDOW,
            social::SOCIAL_RATE_MAX_HITS,
        )),
        social_read_limiter: Arc::new(LinkRateLimiter::with_limits(
            social::SOCIAL_RATE_WINDOW,
            social::SOCIAL_READ_MAX_PER_MIN,
        )),
        social_write_limiter: Arc::new(LinkRateLimiter::with_limits(
            social::SOCIAL_RATE_WINDOW,
            social::SOCIAL_WRITE_MAX_PER_MIN,
        )),
        backup_secret,
    };
    let social_routes = Router::new()
        .route("/api/social/overview", get(social::get_overview))
        .route("/api/social/players", get(social::get_players))
        .route("/api/social/friends/request", post(social::post_friend_request))
        .route("/api/social/friends/accept", post(social::post_friend_accept))
        .route("/api/social/friends/remove", post(social::post_friend_remove))
        .route("/api/social/visit/{player_id}", get(social::get_visit))
        .route("/api/social/visit/{player_id}/send", post(social::post_visit_send))
        .route("/api/social/mail", get(social::get_mail))
        .route("/api/social/mail/read", post(social::post_mail_read))
        .route("/api/social/mail/delete", post(social::post_mail_delete))
        .layer(DefaultBodyLimit::max(social::MAX_SOCIAL_BODY_BYTES))
        .layer(middleware::from_fn_with_state(state.clone(), social::rate_limit_social));

    Router::new()
        .route("/api/health", get(runs::health))
        .route("/api/catalog", get(profile::get_catalog))
        .route("/api/profile", get(profile::get_profile))
        .route("/api/profile/update", post(profile::post_profile_update))
        .route("/api/profile/sync-code", post(profile::post_sync_code))
        .route("/api/profile/link", post(profile::post_link))
        .route("/api/profile/logout", post(profile::post_logout))
        .route("/api/profile/backup", get(profile::get_profile_backup))
        .route(
            "/api/profile/backup/restore",
            post(profile::post_restore_backup)
                .layer(DefaultBodyLimit::max(db::MAX_BACKUP_PAYLOAD_BYTES + 8192)),
        )
        .route("/api/stats", get(profile::get_stats))
        .route("/api/leaderboard", get(profile::get_leaderboard))
        .route("/api/gacha/pull", post(profile::post_gacha_pull))
        .route("/api/cats/buy-accessory", post(profile::post_buy_accessory))
        .route("/api/cats/outfit", post(profile::post_cat_outfit))
        .route("/api/cats/stats", get(profile::get_cat_stats))
        .route("/api/house/upgrade", post(profile::post_house_upgrade))
        .route("/api/house/cats", post(profile::post_house_cats))
        .route("/api/house/buy-decor", post(profile::post_house_buy_decor))
        .route("/api/house/layout", put(profile::put_house_layout))
        .merge(social_routes)
        .route("/api/runs/start", post(runs::start_run))
        .route("/api/runs/finish", post(runs::finish_run))
        .route("/api/rooms/{code}/qr.svg", get(qr::room_qr_svg))
        .route("/ws/rooms", get(rooms::ws_rooms))
        .route("/manifest.webmanifest", get(get_manifest))
        .route_service("/room/{code}", ServeFile::new(index_path))
        .with_state(state)
        .fallback_service(ServeDir::new(static_dir))
        .layer(DefaultBodyLimit::max(64 * 1024))
        .layer(middleware::from_fn(security_and_cache_headers))
}

async fn shutdown_signal() {
    let ctrl_c = async {
        let _ = tokio::signal::ctrl_c().await;
    };
    #[cfg(unix)]
    let terminate = async {
        if let Ok(mut sig) = tokio::signal::unix::signal(tokio::signal::unix::SignalKind::terminate()) {
            sig.recv().await;
        }
    };
    #[cfg(not(unix))]
    let terminate = std::future::pending::<()>();
    tokio::select! {
        _ = ctrl_c => {}
        _ = terminate => {}
    }
    println!("Shutdown signal received; draining connections and checkpointing WAL...");
}

#[tokio::main]
async fn main() {
    let static_dir = "static";
    if !Path::new(static_dir).join("index.html").is_file() {
        eprintln!("Error: missing {static_dir}/index.html — run from the repository root.");
        process::exit(1);
    }

    let db_path = env::var("NEKO_DB_PATH").unwrap_or_else(|_| "data/neko.db".to_string());
    let db = match Db::open(Path::new(&db_path)) {
        Ok(db) => Arc::new(db),
        Err(err) => {
            eprintln!("Error: failed to open SQLite database at {db_path}: {err}");
            process::exit(1);
        }
    };

    let host = env::var("HOST").unwrap_or_else(|_| "127.0.0.1".to_string());
    let port = env::var("PORT").unwrap_or_else(|_| "3000".to_string());
    let addr = format!("{host}:{port}");

    let listener = match tokio::net::TcpListener::bind(&addr).await {
        Ok(l) => l,
        Err(err) => {
            eprintln!("Error: failed to bind {addr}: {err}");
            process::exit(1);
        }
    };

    println!("Neko Type running at http://{addr} (db: {db_path})");
    let boot_now = db::unix_secs_now();
    db.backfill_point_gift_ledger(db::utc_days_now());
    db.purge_expired_mail(boot_now);
    db.purge_expired_sessions_and_guests(boot_now);
    // ponytail: single-process hourly sweep for expired Paw Mail, sessions, and stale guests; move to cron if multi-instance.
    let sweep_db = Arc::clone(&db);
    tokio::spawn(async move {
        let mut ticker = tokio::time::interval(Duration::from_secs(social::PAW_MAIL_SWEEP_SECS));
        ticker.tick().await;
        loop {
            ticker.tick().await;
            sweep_db
                .run(|db| {
                    let now = db::unix_secs_now();
                    db.purge_expired_mail(now);
                    db.purge_expired_sessions_and_guests(now);
                })
                .await;
        }
    });
    let backup_secret = BackupSecret::from_env();
    let rooms = Arc::new(RoomHub::new(Arc::clone(&db)));
    let shutdown_db = Arc::clone(&db);
    let app = build_app_with_secret(
        Arc::new(RunStore::new()),
        rooms,
        db,
        static_dir,
        backup_secret,
    );
    if let Err(err) = axum::serve(
        listener,
        app.into_make_service_with_connect_info::<SocketAddr>(),
    )
    .with_graceful_shutdown(shutdown_signal())
    .await
    {
        eprintln!("Server error: {err}");
        shutdown_db.checkpoint_wal();
        process::exit(1);
    }
    shutdown_db.checkpoint_wal();
}

#[cfg(test)]
mod tests {
    use super::*;
    use axum::body::Body;
    use axum::http::StatusCode;
    use tower::ServiceExt;

    #[tokio::test]
    async fn static_assets_cache_headers_keep_html_no_cache_and_cache_subresources() {
        let db = Arc::new(Db::open_in_memory().unwrap());
        let app = build_app(
            Arc::new(RunStore::new()),
            Arc::new(RoomHub::new(Arc::clone(&db))),
            db,
            "static",
        );

        for uri in ["/", "/room/ABC123", "/sw.js", "/offline.html", "/manifest.webmanifest"] {
            let res = app
                .clone()
                .oneshot(Request::builder().uri(uri).body(Body::empty()).unwrap())
                .await
                .unwrap();
            assert_eq!(res.status(), StatusCode::OK, "uri {uri}");
            assert_eq!(
                res.headers().get(CACHE_CONTROL).and_then(|v| v.to_str().ok()),
                Some("no-cache"),
                "uri {uri} must send Cache-Control: no-cache"
            );
            if uri == "/manifest.webmanifest" {
                let ct = res.headers().get(axum::http::header::CONTENT_TYPE).and_then(|v| v.to_str().ok());
                assert!(ct.is_some_and(|v| v.contains("manifest+json")), "unexpected manifest content-type: {ct:?}");
            }
        }

        for uri in ["/js/house.js", "/styles.css", "/favicon.svg", "/icons/icon-192.png"] {
            let res = app
                .clone()
                .oneshot(Request::builder().uri(uri).body(Body::empty()).unwrap())
                .await
                .unwrap();
            assert_eq!(res.status(), StatusCode::OK, "uri {uri}");
            assert_eq!(
                res.headers().get(CACHE_CONTROL).and_then(|v| v.to_str().ok()),
                Some("public, max-age=300, stale-while-revalidate=3600"),
                "uri {uri} should be short-term cached"
            );
        }

        // Dynamic manifest whitelists known presets and falls back to default paw for unknown values
        for (uri, want_name, want_icon) in [
            ("/manifest.webmanifest", "Neko Type", "/icons/icon-192.png"),
            ("/manifest.webmanifest?icon=code", "Workspace", "/icons/icon-code-192.png"),
            ("/manifest.webmanifest?icon=note", "Notes", "/icons/icon-note-192.png"),
            ("/manifest.webmanifest?icon=../../etc", "Neko Type", "/icons/icon-192.png"),
        ] {
            let res = app
                .clone()
                .oneshot(Request::builder().uri(uri).body(Body::empty()).unwrap())
                .await
                .unwrap();
            assert_eq!(res.status(), StatusCode::OK, "uri {uri}");
            let bytes = axum::body::to_bytes(res.into_body(), 16 * 1024).await.unwrap();
            let v: serde_json::Value = serde_json::from_slice(&bytes).unwrap();
            assert_eq!(v["id"], "/");
            assert_eq!(v["name"], want_name);
            assert_eq!(v["icons"][0]["src"], want_icon);
        }
    }

    #[tokio::test]
    async fn global_security_headers_no_store_and_csrf_origin_guard() {
        let db = Arc::new(Db::open_in_memory().unwrap());
        let (_, tok) = db.create_guest().unwrap();
        let app = build_app(
            Arc::new(RunStore::new()),
            Arc::new(RoomHub::new(Arc::clone(&db))),
            db,
            "static",
        );

        let prof = app
            .clone()
            .oneshot(
                Request::builder()
                    .uri("/api/profile")
                    .header(COOKIE, format!("neko_session={tok}"))
                    .header("x-forwarded-proto", "https")
                    .body(Body::empty())
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(prof.status(), StatusCode::OK);
        assert_eq!(prof.headers().get(CACHE_CONTROL).and_then(|v| v.to_str().ok()), Some("private, no-store"));
        assert_eq!(prof.headers().get(X_CONTENT_TYPE_OPTIONS).and_then(|v| v.to_str().ok()), Some("nosniff"));
        assert_eq!(prof.headers().get(X_FRAME_OPTIONS).and_then(|v| v.to_str().ok()), Some("DENY"));
        assert_eq!(prof.headers().get(REFERRER_POLICY).and_then(|v| v.to_str().ok()), Some("same-origin"));
        assert!(prof.headers().get(STRICT_TRANSPORT_SECURITY).is_some());

        // Catalog preserves public max-age=15
        let cat = app.clone().oneshot(Request::builder().uri("/api/catalog").body(Body::empty()).unwrap()).await.unwrap();
        assert_eq!(cat.headers().get(CACHE_CONTROL).and_then(|v| v.to_str().ok()), Some("public, max-age=15"));

        // Cross-origin cookie POST blocked with 403; same-origin allowed
        let evil = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/api/profile/logout")
                    .header(COOKIE, format!("neko_session={tok}"))
                    .header("host", "neko-type.fly.dev")
                    .header("origin", "https://evil.example")
                    .body(Body::empty())
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(evil.status(), StatusCode::FORBIDDEN);

        let ok = app
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/api/profile/logout")
                    .header(COOKIE, format!("neko_session={tok}"))
                    .header("host", "neko-type.fly.dev")
                    .header("origin", "https://neko-type.fly.dev")
                    .body(Body::empty())
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(ok.status(), StatusCode::OK);
    }
}
