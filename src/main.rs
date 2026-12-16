mod bots;
mod qr;
mod rooms;
mod runs;
mod words;

use std::env;
use std::path::Path;
use std::process;
use std::sync::Arc;

use axum::extract::FromRef;
use axum::routing::{get, post};
use axum::Router;
use tower_http::services::{ServeDir, ServeFile};

use rooms::RoomHub;
use runs::RunStore;

#[derive(Clone)]
pub struct AppState {
    pub runs: Arc<RunStore>,
    pub rooms: Arc<RoomHub>,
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

pub fn build_app(runs: Arc<RunStore>, rooms: Arc<RoomHub>, static_dir: &str) -> Router {
    let index_path = format!("{static_dir}/index.html");
    let state = AppState { runs, rooms };
    Router::new()
        .route("/api/health", get(runs::health))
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

    println!("Neko Type running at http://{addr}");
    let app = build_app(Arc::new(RunStore::new()), Arc::new(RoomHub::new()), static_dir);
    if let Err(err) = axum::serve(listener, app).await {
        eprintln!("Server error: {err}");
        process::exit(1);
    }
}
