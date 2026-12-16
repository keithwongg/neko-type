mod bots;
mod catalog;
mod db;
mod profile;
mod qr;
mod rooms;
mod runs;
mod words;

use std::env;
use std::net::SocketAddr;
use std::path::Path;
use std::process;
use std::sync::Arc;

use axum::extract::FromRef;
use axum::routing::{get, post, put};
use axum::Router;
use tower_http::services::{ServeDir, ServeFile};

use db::Db;
use profile::LinkRateLimiter;
use rooms::RoomHub;
use runs::RunStore;

#[derive(Clone)]
pub struct AppState {
    pub runs: Arc<RunStore>,
    pub rooms: Arc<RoomHub>,
    pub db: Arc<Db>,
    pub link_limiter: Arc<LinkRateLimiter>,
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

pub fn build_app(
    runs: Arc<RunStore>,
    rooms: Arc<RoomHub>,
    db: Arc<Db>,
    static_dir: &str,
) -> Router {
    let index_path = format!("{static_dir}/index.html");
    let state = AppState {
        runs,
        rooms,
        db,
        link_limiter: Arc::new(LinkRateLimiter::new()),
    };
    Router::new()
        .route("/api/health", get(runs::health))
        .route("/api/catalog", get(profile::get_catalog))
        .route("/api/profile", get(profile::get_profile))
        .route("/api/profile/update", post(profile::post_profile_update))
        .route("/api/profile/sync-code", post(profile::post_sync_code))
        .route("/api/profile/link", post(profile::post_link))
        .route("/api/profile/logout", post(profile::post_logout))
        .route("/api/stats", get(profile::get_stats))
        .route("/api/gacha/pull", post(profile::post_gacha_pull))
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
    let rooms = Arc::new(RoomHub::new(Arc::clone(&db)));
    let app = build_app(Arc::new(RunStore::new()), rooms, db, static_dir);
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
