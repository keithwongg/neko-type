mod bots;
mod catalog;
mod db;
mod duel;
mod profile;
mod qr;
mod quotes;
mod rooms;
mod runs;
mod words;

use std::env;
use std::net::SocketAddr;
use std::path::Path;
use std::process;
use std::sync::Arc;

use axum::extract::{DefaultBodyLimit, FromRef, Request};
use axum::http::header::CACHE_CONTROL;
use axum::http::HeaderValue;
use axum::middleware::{self, Next};
use axum::response::Response;
use axum::routing::{get, post, put};
use axum::Router;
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

async fn revalidate_static_assets(req: Request, next: Next) -> Response {
    let path = req.uri().path().to_string();
    let is_static = !path.starts_with("/api/") && !path.starts_with("/ws/");
    let mut res = next.run(req).await;
    if is_static && !res.headers().contains_key(CACHE_CONTROL) {
        // ponytail: short TTL instead of a JS/CSS bundler with content hashes; add hashing if 5m post-deploy staleness hurts
        let is_subresource = path.ends_with(".js") || path.ends_with(".css") || path.ends_with(".svg");
        let val = if is_subresource {
            HeaderValue::from_static("public, max-age=300, stale-while-revalidate=3600")
        } else {
            HeaderValue::from_static("no-cache")
        };
        res.headers_mut().insert(CACHE_CONTROL, val);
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
        backup_secret,
    };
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
        .route("/api/runs/start", post(runs::start_run))
        .route("/api/runs/finish", post(runs::finish_run))
        .route("/api/rooms/{code}/qr.svg", get(qr::room_qr_svg))
        .route("/ws/rooms", get(rooms::ws_rooms))
        .route_service("/room/{code}", ServeFile::new(index_path))
        .with_state(state)
        .fallback_service(ServeDir::new(static_dir))
        .layer(middleware::from_fn(revalidate_static_assets))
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
    let backup_secret = BackupSecret::from_env();
    let rooms = Arc::new(RoomHub::new(Arc::clone(&db)));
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
    .await
    {
        eprintln!("Server error: {err}");
        process::exit(1);
    }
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

        for uri in ["/", "/room/ABC123"] {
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
        }

        for uri in ["/js/house.js", "/styles.css", "/favicon.svg"] {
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
    }
}
