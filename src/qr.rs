use std::sync::Arc;

use axum::extract::{Path, State};
use axum::http::header::{CACHE_CONTROL, CONTENT_TYPE, HOST};
use axum::http::{HeaderMap, StatusCode};
use axum::response::IntoResponse;
use qrcode::render::svg;
use qrcode::QrCode;

use crate::rooms::RoomHub;

fn safe_origin(headers: &HeaderMap) -> String {
    let proto = headers
        .get("x-forwarded-proto")
        .and_then(|v| v.to_str().ok())
        .and_then(|s| s.split(',').next())
        .map(str::trim)
        .filter(|&p| p == "http" || p == "https")
        .unwrap_or("http");

    let host = headers
        .get(HOST)
        .and_then(|v| v.to_str().ok())
        .map(str::trim)
        .filter(|h| {
            !h.is_empty()
                && h.len() <= 128
                && h.bytes()
                    .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'.' | b'-' | b':'))
        })
        .unwrap_or("127.0.0.1:3000");

    format!("{proto}://{host}")
}

pub fn render_room_qr_svg(url: &str) -> Result<String, qrcode::types::QrError> {
    let code = QrCode::new(url.as_bytes())?;
    Ok(code
        .render::<svg::Color>()
        .min_dimensions(180, 180)
        .dark_color(svg::Color("#1b1918"))
        .light_color(svg::Color("#ffffff"))
        .build())
}

pub async fn room_qr_svg(
    State(hub): State<Arc<RoomHub>>,
    Path(code): Path<String>,
    headers: HeaderMap,
) -> impl IntoResponse {
    let norm = code.trim().to_ascii_uppercase();
    if !hub.is_active_private_room(&norm) {
        return (StatusCode::NOT_FOUND, "room not found").into_response();
    }
    let url = format!("{}/room/{norm}", safe_origin(&headers));
    match render_room_qr_svg(&url) {
        Ok(svg_doc) => (
            StatusCode::OK,
            [
                (CONTENT_TYPE, "image/svg+xml; charset=utf-8"),
                (CACHE_CONTROL, "no-store"),
            ],
            svg_doc,
        )
            .into_response(),
        Err(_) => (StatusCode::INTERNAL_SERVER_ERROR, "qr generation failed").into_response(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use axum::http::HeaderValue;

    #[test]
    fn sanitizes_origin_headers_and_renders_svg() {
        let mut h = HeaderMap::new();
        h.insert(HOST, HeaderValue::from_static("nekotype.fly.dev"));
        h.insert("x-forwarded-proto", HeaderValue::from_static("https"));
        assert_eq!(safe_origin(&h), "https://nekotype.fly.dev");

        // Rejects malicious host header with path/script injection
        let mut bad = HeaderMap::new();
        bad.insert(HOST, HeaderValue::from_static("evil.com/phish?x=1"));
        bad.insert("x-forwarded-proto", HeaderValue::from_static("javascript"));
        assert_eq!(safe_origin(&bad), "http://127.0.0.1:3000");

        let svg = render_room_qr_svg("https://nekotype.fly.dev/room/K7M9XP").unwrap();
        assert!(svg.contains("<svg"));
        assert!(svg.contains("#1b1918"));
    }
}
