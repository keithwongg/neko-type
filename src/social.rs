use std::collections::{HashMap, HashSet};
use std::sync::Arc;
use std::time::{Duration, Instant};

use axum::extract::{Path, Query, Request, State};
use axum::http::header::CACHE_CONTROL;
use axum::http::{HeaderMap, HeaderValue, Method, StatusCode};
use axum::middleware::Next;
use axum::response::{IntoResponse, Response};
use axum::Json;
use rusqlite::{params, Connection, OptionalExtension, TransactionBehavior};
use serde::{Deserialize, Serialize};

use crate::catalog;
use crate::db::{unix_secs_now, Db, Placement};
use crate::profile::{api_err, client_ip_from_ext, extract_session_token, too_many_requests, OkResponse};
use crate::AppState;

pub const PAW_MAIL_TTL_SECS: i64 = 3 * 86_400;
pub const PAW_MAIL_SWEEP_SECS: u64 = 3_600;
pub const GIFT_POINTS_DAILY_LIMIT: u32 = catalog::GACHA_COST_FIVE;
pub const GIFT_POINTS_RECIPIENT_DAILY_LIMIT: u32 = catalog::GACHA_COST_FIVE * 2;
pub const GIFT_MIN_RUNS: u32 = 5;
pub const MAX_MAIL_MESSAGE_CHARS: usize = 240;
pub const MAX_SOCIAL_BODY_BYTES: usize = 4 * 1024;
pub const MAX_OUTGOING_PENDING: u32 = 50;
pub const MAX_FRIENDS: u32 = 200;
pub const MAX_PENDING_REQUESTS: u32 = 200;
pub const DISCOVER_DEFAULT_LIMIT: i64 = 10;
pub const DISCOVER_SEARCH_LIMIT: i64 = 20;
pub const MAIL_LIST_LIMIT: i64 = 100;
pub const SOCIAL_RATE_WINDOW: Duration = Duration::from_secs(60);
pub const SOCIAL_RATE_MAX_HITS: usize = 30;
pub const SOCIAL_READ_MAX_PER_MIN: usize = 120;
pub const SOCIAL_WRITE_MAX_PER_MIN: usize = 40;

pub async fn rate_limit_social(
    State(state): State<AppState>,
    req: Request,
    next: Next,
) -> Response {
    let ip = client_ip_from_ext(req.headers(), req.extensions());
    let limiter = if matches!(*req.method(), Method::GET | Method::HEAD) {
        &state.social_read_limiter
    } else {
        &state.social_write_limiter
    };
    if let Err(retry) = limiter.check_and_record_with_retry(&ip, Instant::now()) {
        let mut res = too_many_requests(retry, "too many social requests — slow down");
        res.headers_mut()
            .insert(CACHE_CONTROL, HeaderValue::from_static(NO_STORE));
        return res;
    }
    next.run(req).await
}

const NO_STORE: &str = "private, no-store";

type SocialErr = (StatusCode, &'static str);

#[derive(Clone, Debug, Serialize)]
pub struct SocialPlayer {
    pub player_id: String,
    pub tag: String,
    pub nickname: String,
    pub active_cat_id: String,
    pub hat_id: Option<String>,
    pub necklace_id: Option<String>,
    pub best_wpm: u32,
    pub relation: &'static str,
}

#[derive(Clone, Debug, Serialize)]
pub struct SocialOverview {
    pub friends: Vec<SocialPlayer>,
    pub incoming: Vec<SocialPlayer>,
    pub outgoing: Vec<SocialPlayer>,
    pub unread_mail: u32,
    pub social_unread: u32,
}

#[derive(Serialize)]
struct PlayersResponse {
    players: Vec<SocialPlayer>,
}

#[derive(Serialize)]
struct FriendStatusResponse {
    status: &'static str,
}

#[derive(Deserialize)]
pub struct PlayersQuery {
    q: Option<String>,
}

#[derive(Deserialize)]
pub struct FriendTargetRequest {
    player_id: String,
}

#[derive(Deserialize)]
pub struct MailQuery {
    #[serde(rename = "box")]
    r#box: Option<String>,
}

#[derive(Clone, Debug, Default, Deserialize)]
pub struct SendMailRequest {
    pub gift_kind: Option<String>,
    pub gift_id: Option<String>,
    pub gift_points: Option<u32>,
    pub message: Option<String>,
}

#[derive(Clone, Debug, Serialize)]
pub struct VisitCat {
    pub cat_id: String,
    pub hat_id: Option<String>,
    pub necklace_id: Option<String>,
    pub aura_mode: Option<String>,
    pub runs: u32,
}

#[derive(Clone, Debug, Serialize)]
pub struct VisitPayload {
    pub friend: SocialPlayer,
    pub house_tier: u8,
    pub wall_theme: String,
    pub floor_theme: String,
    pub placements: Vec<Placement>,
    pub cats: Vec<VisitCat>,
    pub owned_decor: HashMap<String, u32>,
    pub unowned_decor: Vec<&'static str>,
    pub unowned_walls: Vec<&'static str>,
    pub unowned_floors: Vec<&'static str>,
    pub unowned_accessories: Vec<&'static str>,
    pub points_gifted_today: u32,
    pub points_daily_limit: u32,
    pub points_remaining_today: u32,
    pub can_gift: bool,
    pub sender_runs: u32,
    pub gift_min_runs: u32,
}

#[derive(Clone, Debug, Serialize)]
pub struct SendMailResponse {
    pub mail_id: i64,
    pub sender_points: u32,
    pub points_gifted_today: u32,
    pub points_remaining_today: u32,
    pub expires_at: i64,
}

#[derive(Clone, Debug, Serialize)]
pub struct PawMailItem {
    pub id: i64,
    pub other_player_id: String,
    pub other_tag: String,
    pub other_nickname: String,
    pub other_cat_id: String,
    pub other_hat_id: Option<String>,
    pub other_necklace_id: Option<String>,
    pub gift_kind: Option<String>,
    pub gift_id: Option<String>,
    pub gift_points: u32,
    pub message: String,
    pub read_at: Option<i64>,
    pub created_at: i64,
    pub expires_at: i64,
    pub is_friend: bool,
}

#[derive(Clone, Debug, Serialize)]
pub struct MailListResponse {
    pub now: i64,
    #[serde(rename = "box")]
    pub box_name: &'static str,
    pub items: Vec<PawMailItem>,
    pub unread_mail: u32,
}

#[derive(Serialize)]
struct MailReadResponse {
    unread_mail: u32,
    social_unread: u32,
}

#[derive(Deserialize)]
pub struct MailDeleteRequest {
    id: i64,
}

#[derive(Serialize)]
struct MailDeleteResponse {
    ok: bool,
    social_unread: u32,
}

fn canonical_pair<'a>(a: &'a str, b: &'a str) -> (&'a str, &'a str) {
    if a < b { (a, b) } else { (b, a) }
}

fn player_tag(player_id: &str) -> String {
    player_id.chars().take(4).collect()
}

fn escape_like(raw: &str) -> String {
    let mut out = String::with_capacity(raw.len());
    for ch in raw.chars() {
        if matches!(ch, '\\' | '%' | '_') {
            out.push('\\');
        }
        out.push(ch);
    }
    out
}

fn no_store_json<T: Serialize>(body: T) -> Response {
    let mut res = (StatusCode::OK, Json(body)).into_response();
    res.headers_mut()
        .insert(CACHE_CONTROL, HeaderValue::from_static(NO_STORE));
    res
}

fn no_store_err(err: SocialErr) -> Response {
    let mut res = api_err(err.0, err.1).into_response();
    res.headers_mut()
        .insert(CACHE_CONTROL, HeaderValue::from_static(NO_STORE));
    res
}

fn no_store_result<T: Serialize>(result: Result<T, SocialErr>) -> Response {
    match result {
        Ok(body) => no_store_json(body),
        Err(err) => no_store_err(err),
    }
}

fn require_synced_player(db: &Db, headers: &HeaderMap) -> Result<String, SocialErr> {
    let tok = extract_session_token(headers)
        .ok_or((StatusCode::UNAUTHORIZED, "sign in with a sync code to use Social"))?;
    let pid = db
        .resolve_session(&tok)
        .ok_or((StatusCode::UNAUTHORIZED, "sign in with a sync code to use Social"))?;
    let conn = db.lock_read();
    let synced: bool = conn
        .query_row(
            "SELECT sync_hash IS NOT NULL FROM players WHERE id = ?1",
            params![pid],
            |r| Ok(r.get::<_, i64>(0)? != 0),
        )
        .optional()
        .ok()
        .flatten()
        .unwrap_or(false);
    if !synced {
        return Err((
            StatusCode::FORBIDDEN,
            "generate a sync code in Profile to unlock Social",
        ));
    }
    Ok(pid)
}

fn relation_label(me: &str, status: Option<&str>, requester: Option<&str>) -> &'static str {
    match status {
        Some("accepted") => "friend",
        Some("pending") if requester == Some(me) => "outgoing",
        Some("pending") => "incoming",
        _ => "none",
    }
}

fn map_social_player(me: &str, row: &rusqlite::Row<'_>) -> rusqlite::Result<SocialPlayer> {
    let player_id: String = row.get(0)?;
    let status: Option<String> = row.get(6)?;
    let requester: Option<String> = row.get(7)?;
    let tag = player_tag(&player_id);
    Ok(SocialPlayer {
        player_id,
        tag,
        nickname: row.get(1)?,
        active_cat_id: row.get(2)?,
        hat_id: row.get(3)?,
        necklace_id: row.get(4)?,
        best_wpm: row.get(5)?,
        relation: relation_label(me, status.as_deref(), requester.as_deref()),
    })
}

fn count_unread_mail_on_conn(conn: &Connection, player_id: &str, now: i64) -> u32 {
    conn.query_row(
        "SELECT COUNT(*) FROM paw_mail
         WHERE recipient_id = ?1
           AND read_at IS NULL
           AND deleted_by_recipient = 0
           AND expires_at > ?2",
        params![player_id, now],
        |r| r.get(0),
    )
    .unwrap_or(0)
}

pub(crate) fn count_social_unread_on_conn(conn: &Connection, player_id: &str, now: i64) -> u32 {
    let pending: u32 = conn
        .query_row(
            "SELECT COUNT(*) FROM friendships
             WHERE (player_a = ?1 OR player_b = ?1)
               AND status = 'pending'
               AND requester_id != ?1",
            params![player_id],
            |r| r.get(0),
        )
        .unwrap_or(0);
    pending.saturating_add(count_unread_mail_on_conn(conn, player_id, now))
}

impl Db {
    pub fn backfill_point_gift_ledger(&self, today_days: i64) {
        let day_start = today_days.saturating_mul(86_400);
        let conn = self.lock_write();
        let _ = conn.execute(
            "INSERT OR IGNORE INTO point_gift_ledger (sender_id, recipient_id, utc_day, amount)
             SELECT sender_id, recipient_id, created_at / 86400, SUM(gift_points)
             FROM paw_mail
             WHERE gift_kind = 'points' AND gift_points > 0 AND created_at >= ?1
             GROUP BY sender_id, recipient_id, created_at / 86400",
            params![day_start],
        );
    }

    pub fn purge_expired_mail(&self, now: i64) -> usize {
        let conn = self.lock_write();
        let removed = conn
            .execute("DELETE FROM paw_mail WHERE expires_at <= ?1", params![now])
            .unwrap_or(0);
        let cutoff_day = now.div_euclid(86_400) - 1;
        let _ = conn.execute(
            "DELETE FROM point_gift_ledger WHERE utc_day < ?1",
            params![cutoff_day],
        );
        removed
    }

    pub fn get_social_overview(&self, me: &str, now: i64) -> Result<SocialOverview, SocialErr> {
        let conn = self.lock_read();
        let db_err = || (StatusCode::INTERNAL_SERVER_ERROR, "social query failed");
        let base_select = "SELECT p.id, p.nickname, p.active_cat_id, pc.hat_id, pc.necklace_id,
                                  p.best_wpm, f.status, f.requester_id
                           FROM friendships f
                           JOIN players p ON p.id = CASE WHEN f.player_a = ?1 THEN f.player_b ELSE f.player_a END
                           LEFT JOIN player_cats pc ON pc.player_id = p.id AND pc.cat_id = p.active_cat_id
                           WHERE (f.player_a = ?1 OR f.player_b = ?1)
                             AND p.sync_hash IS NOT NULL";

        let query_group = |clause: &str| -> Result<Vec<SocialPlayer>, SocialErr> {
            let sql = format!("{base_select} {clause}");
            let mut stmt = conn.prepare(&sql).map_err(|_| db_err())?;
            let rows = stmt
                .query_map(params![me], |r| map_social_player(me, r))
                .map_err(|_| db_err())?;
            Ok(rows.filter_map(Result::ok).collect())
        };

        let friends = query_group("AND f.status = 'accepted' ORDER BY LOWER(p.nickname) ASC, p.id ASC LIMIT 200")?;
        let incoming = query_group("AND f.status = 'pending' AND f.requester_id != ?1 ORDER BY f.created_at DESC, p.id ASC LIMIT 200")?;
        let outgoing = query_group("AND f.status = 'pending' AND f.requester_id = ?1 ORDER BY f.created_at DESC, p.id ASC LIMIT 200")?;
        let unread_mail = count_unread_mail_on_conn(&conn, me, now);
        let social_unread = (incoming.len() as u32).saturating_add(unread_mail);
        Ok(SocialOverview {
            friends,
            incoming,
            outgoing,
            unread_mail,
            social_unread,
        })
    }

    pub fn list_social_players(&self, me: &str, raw_q: Option<&str>) -> Result<Vec<SocialPlayer>, SocialErr> {
        let conn = self.lock_read();
        let db_err = || (StatusCode::INTERNAL_SERVER_ERROR, "player search failed");
        let cleaned_q: String = raw_q
            .unwrap_or("")
            .chars()
            .filter(|&c| !is_disallowed_mail_char(c))
            .skip_while(|c| c.is_whitespace())
            .take(32)
            .collect();
        let trimmed = cleaned_q.trim_end().to_string();

        if trimmed.is_empty() {
            let mut stmt = conn
                .prepare(
                    "SELECT p.id, p.nickname, p.active_cat_id, pc.hat_id, pc.necklace_id,
                            p.best_wpm, f.status, f.requester_id
                     FROM players p
                     LEFT JOIN friendships f ON f.player_a = MIN(?1, p.id) AND f.player_b = MAX(?1, p.id)
                     LEFT JOIN player_cats pc ON pc.player_id = p.id AND pc.cat_id = p.active_cat_id
                     WHERE p.id != ?1
                       AND p.sync_hash IS NOT NULL
                       AND (f.status IS NULL OR f.status != 'accepted')
                     ORDER BY p.last_daily_date DESC, p.created_at DESC, p.id ASC
                     LIMIT ?2",
                )
                .map_err(|_| db_err())?;
            let rows = stmt
                .query_map(params![me, DISCOVER_DEFAULT_LIMIT], |r| map_social_player(me, r))
                .map_err(|_| db_err())?;
            return Ok(rows.filter_map(Result::ok).collect());
        }

        let esc = escape_like(&trimmed);
        let contains = format!("%{esc}%");
        let prefix = format!("{esc}%");
        let mut stmt = conn
            .prepare(
                "SELECT p.id, p.nickname, p.active_cat_id, pc.hat_id, pc.necklace_id,
                        p.best_wpm, f.status, f.requester_id
                 FROM players p
                 LEFT JOIN friendships f ON f.player_a = MIN(?1, p.id) AND f.player_b = MAX(?1, p.id)
                 LEFT JOIN player_cats pc ON pc.player_id = p.id AND pc.cat_id = p.active_cat_id
                 WHERE p.id != ?1
                   AND p.sync_hash IS NOT NULL
                   AND LOWER(p.nickname) LIKE LOWER(?2) ESCAPE '\\'
                 ORDER BY (CASE WHEN LOWER(p.nickname) LIKE LOWER(?3) ESCAPE '\\' THEN 0 ELSE 1 END) ASC,
                          p.last_daily_date DESC, p.created_at DESC, p.id ASC
                 LIMIT ?4",
            )
            .map_err(|_| db_err())?;
        let rows = stmt
            .query_map(
                params![me, contains, prefix, DISCOVER_SEARCH_LIMIT],
                |r| map_social_player(me, r),
            )
            .map_err(|_| db_err())?;
        Ok(rows.filter_map(Result::ok).collect())
    }

    pub fn request_friend(&self, me: &str, raw_target: &str, now: i64) -> Result<&'static str, SocialErr> {
        let target = raw_target.trim();
        if target.is_empty() || target.len() > 64 {
            return Err((StatusCode::BAD_REQUEST, "invalid player_id"));
        }
        if target == me {
            return Err((StatusCode::BAD_REQUEST, "cannot add yourself as a friend"));
        }

        let mut conn = self.lock_write();
        let tx = conn
            .transaction_with_behavior(TransactionBehavior::Immediate)
            .map_err(|_| (StatusCode::INTERNAL_SERVER_ERROR, "db transaction failed"))?;

        let target_synced: bool = tx
            .query_row(
                "SELECT 1 FROM players WHERE id = ?1 AND sync_hash IS NOT NULL",
                params![target],
                |_| Ok(true),
            )
            .optional()
            .map_err(|_| (StatusCode::INTERNAL_SERVER_ERROR, "db query failed"))?
            .unwrap_or(false);
        if !target_synced {
            return Err((StatusCode::NOT_FOUND, "player not found"));
        }

        let (pa, pb) = canonical_pair(me, target);
        let existing: Option<(String, String)> = tx
            .query_row(
                "SELECT status, requester_id FROM friendships WHERE player_a = ?1 AND player_b = ?2",
                params![pa, pb],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .optional()
            .map_err(|_| (StatusCode::INTERNAL_SERVER_ERROR, "db query failed"))?;

        let count_accepted = |pid: &str| -> Result<u32, SocialErr> {
            tx.query_row(
                "SELECT COUNT(*) FROM friendships
                 WHERE (player_a = ?1 OR player_b = ?1) AND status = 'accepted'",
                params![pid],
                |r| r.get(0),
            )
            .map_err(|_| (StatusCode::INTERNAL_SERVER_ERROR, "db query failed"))
        };

        let outcome = match existing {
            Some((ref st, _)) if st == "accepted" => {
                return Err((StatusCode::CONFLICT, "already friends"));
            }
            Some((_, ref req)) if req == me => "pending",
            Some(_) => {
                if count_accepted(me)? >= MAX_FRIENDS || count_accepted(target)? >= MAX_FRIENDS {
                    return Err((StatusCode::BAD_REQUEST, "friend list is full"));
                }
                tx.execute(
                    "UPDATE friendships SET status = 'accepted', updated_at = ?1
                     WHERE player_a = ?2 AND player_b = ?3",
                    params![now, pa, pb],
                )
                .map_err(|_| (StatusCode::INTERNAL_SERVER_ERROR, "db update failed"))?;
                "accepted"
            }
            None => {
                if count_accepted(me)? >= MAX_FRIENDS {
                    return Err((StatusCode::BAD_REQUEST, "friend list is full"));
                }
                let outgoing: u32 = tx
                    .query_row(
                        "SELECT COUNT(*) FROM friendships
                         WHERE (player_a = ?1 OR player_b = ?1)
                           AND status = 'pending'
                           AND requester_id = ?1",
                        params![me],
                        |r| r.get(0),
                    )
                    .map_err(|_| (StatusCode::INTERNAL_SERVER_ERROR, "db query failed"))?;
                if outgoing >= MAX_OUTGOING_PENDING {
                    return Err((StatusCode::BAD_REQUEST, "too many pending friend requests"));
                }
                let target_incoming: u32 = tx
                    .query_row(
                        "SELECT COUNT(*) FROM friendships
                         WHERE (player_a = ?1 OR player_b = ?1)
                           AND status = 'pending'
                           AND requester_id != ?1",
                        params![target],
                        |r| r.get(0),
                    )
                    .map_err(|_| (StatusCode::INTERNAL_SERVER_ERROR, "db query failed"))?;
                if target_incoming >= MAX_PENDING_REQUESTS {
                    return Err((StatusCode::BAD_REQUEST, "player has too many pending friend requests"));
                }
                tx.execute(
                    "INSERT INTO friendships (player_a, player_b, requester_id, status, created_at, updated_at)
                     VALUES (?1, ?2, ?3, 'pending', ?4, ?4)",
                    params![pa, pb, me, now],
                )
                .map_err(|_| (StatusCode::INTERNAL_SERVER_ERROR, "db insert failed"))?;
                "pending"
            }
        };

        tx.commit()
            .map_err(|_| (StatusCode::INTERNAL_SERVER_ERROR, "db commit failed"))?;
        Ok(outcome)
    }

    pub fn accept_friend(&self, me: &str, raw_target: &str, now: i64) -> Result<&'static str, SocialErr> {
        let target = raw_target.trim();
        if target.is_empty() || target.len() > 64 || target == me {
            return Err((StatusCode::NOT_FOUND, "friend request not found"));
        }
        let (pa, pb) = canonical_pair(me, target);
        let mut conn = self.lock_write();
        let tx = conn
            .transaction_with_behavior(TransactionBehavior::Immediate)
            .map_err(|_| (StatusCode::INTERNAL_SERVER_ERROR, "db transaction failed"))?;
        let exists: bool = tx
            .query_row(
                "SELECT 1 FROM friendships
                 WHERE player_a = ?1 AND player_b = ?2 AND status = 'pending' AND requester_id = ?3",
                params![pa, pb, target],
                |_| Ok(true),
            )
            .optional()
            .map_err(|_| (StatusCode::INTERNAL_SERVER_ERROR, "db query failed"))?
            .unwrap_or(false);
        if !exists {
            return Err((StatusCode::NOT_FOUND, "friend request not found"));
        }
        for pid in [me, target] {
            let cnt: u32 = tx
                .query_row(
                    "SELECT COUNT(*) FROM friendships
                     WHERE (player_a = ?1 OR player_b = ?1) AND status = 'accepted'",
                    params![pid],
                    |r| r.get(0),
                )
                .map_err(|_| (StatusCode::INTERNAL_SERVER_ERROR, "db query failed"))?;
            if cnt >= MAX_FRIENDS {
                return Err((StatusCode::BAD_REQUEST, "friend list is full"));
            }
        }
        tx.execute(
            "UPDATE friendships SET status = 'accepted', updated_at = ?1
             WHERE player_a = ?2 AND player_b = ?3 AND status = 'pending' AND requester_id = ?4",
            params![now, pa, pb, target],
        )
        .map_err(|_| (StatusCode::INTERNAL_SERVER_ERROR, "db update failed"))?;
        tx.commit()
            .map_err(|_| (StatusCode::INTERNAL_SERVER_ERROR, "db commit failed"))?;
        Ok("accepted")
    }

    pub fn remove_friend(&self, me: &str, raw_target: &str) -> Result<(), SocialErr> {
        let target = raw_target.trim();
        if target.is_empty() || target.len() > 64 || target == me {
            return Ok(());
        }
        let (pa, pb) = canonical_pair(me, target);
        let conn = self.lock_write();
        conn.execute(
            "DELETE FROM friendships WHERE player_a = ?1 AND player_b = ?2",
            params![pa, pb],
        )
        .map_err(|_| (StatusCode::INTERNAL_SERVER_ERROR, "db delete failed"))?;
        Ok(())
    }
}

pub async fn get_overview(State(db): State<Arc<Db>>, headers: HeaderMap) -> Response {
    let res = db
        .run(move |db| {
            let me = require_synced_player(db, &headers)?;
            db.get_social_overview(&me, unix_secs_now())
        })
        .await;
    no_store_result(res)
}

pub async fn get_players(
    State(db): State<Arc<Db>>,
    headers: HeaderMap,
    Query(q): Query<PlayersQuery>,
) -> Response {
    let res = db
        .run(move |db| {
            let me = require_synced_player(db, &headers)?;
            let players = db.list_social_players(&me, q.q.as_deref())?;
            Ok(PlayersResponse { players })
        })
        .await;
    no_store_result(res)
}

pub async fn post_friend_request(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(req): Json<FriendTargetRequest>,
) -> Response {
    let limiter = Arc::clone(&state.social_limiter);
    let res = state
        .db
        .run(move |db| {
            let me = require_synced_player(db, &headers)?;
            if !limiter.check_and_record(&me, Instant::now()) {
                return Err((StatusCode::TOO_MANY_REQUESTS, "slow down — try again in a moment"));
            }
            let status = db.request_friend(&me, &req.player_id, unix_secs_now())?;
            Ok(FriendStatusResponse { status })
        })
        .await;
    no_store_result(res)
}

pub async fn post_friend_accept(
    State(db): State<Arc<Db>>,
    headers: HeaderMap,
    Json(req): Json<FriendTargetRequest>,
) -> Response {
    let res = db
        .run(move |db| {
            let me = require_synced_player(db, &headers)?;
            let status = db.accept_friend(&me, &req.player_id, unix_secs_now())?;
            Ok(FriendStatusResponse { status })
        })
        .await;
    no_store_result(res)
}

pub async fn post_friend_remove(
    State(db): State<Arc<Db>>,
    headers: HeaderMap,
    Json(req): Json<FriendTargetRequest>,
) -> Response {
    let res = db
        .run(move |db| {
            let me = require_synced_player(db, &headers)?;
            db.remove_friend(&me, &req.player_id)?;
            Ok(OkResponse { ok: true })
        })
        .await;
    no_store_result(res)
}

fn is_disallowed_mail_char(c: char) -> bool {
    c.is_control()
        || matches!(
            c,
            '\u{061C}'
                | '\u{200B}'
                | '\u{200E}'
                | '\u{200F}'
                | '\u{202A}'..='\u{202E}'
                | '\u{2060}'
                | '\u{2066}'..='\u{2069}'
                | '\u{FEFF}'
        )
}

fn sanitize_mail_message(raw: Option<&str>) -> String {
    let mut out = String::new();
    let mut count = 0usize;
    for c in raw.unwrap_or("").chars() {
        let mapped = match c {
            '\r' | '\n' | '\t' => ' ',
            c if is_disallowed_mail_char(c) => continue,
            c => c,
        };
        if count == 0 && mapped.is_whitespace() {
            continue;
        }
        out.push(mapped);
        count += 1;
        if count >= MAX_MAIL_MESSAGE_CHARS {
            break;
        }
    }
    let trimmed_len = out.trim_end().len();
    out.truncate(trimmed_len);
    out
}

fn is_accepted_friend(conn: &Connection, a: &str, b: &str) -> Result<bool, SocialErr> {
    if a == b || b.is_empty() || b.len() > 64 {
        return Ok(false);
    }
    let (pa, pb) = canonical_pair(a, b);
    let found: Option<i64> = conn
        .query_row(
            "SELECT 1
             FROM friendships f
             JOIN players p ON p.id = ?3
             WHERE f.player_a = ?1 AND f.player_b = ?2
               AND f.status = 'accepted'
               AND p.sync_hash IS NOT NULL",
            params![pa, pb, b],
            |r| r.get(0),
        )
        .optional()
        .map_err(|_| (StatusCode::INTERNAL_SERVER_ERROR, "db query failed"))?;
    Ok(found.is_some())
}

fn points_gifted_today_on_conn(
    conn: &Connection,
    sender_id: &str,
    recipient_id: &str,
    now: i64,
) -> Result<u32, SocialErr> {
    let utc_day = now.div_euclid(86_400);
    conn.query_row(
        "SELECT amount FROM point_gift_ledger
         WHERE sender_id = ?1 AND recipient_id = ?2 AND utc_day = ?3",
        params![sender_id, recipient_id, utc_day],
        |r| r.get(0),
    )
    .optional()
    .map(|opt| opt.unwrap_or(0))
    .map_err(|_| (StatusCode::INTERNAL_SERVER_ERROR, "db query failed"))
}

fn points_received_today_on_conn(
    conn: &Connection,
    recipient_id: &str,
    now: i64,
) -> Result<u32, SocialErr> {
    let utc_day = now.div_euclid(86_400);
    conn.query_row(
        "SELECT COALESCE(SUM(amount), 0) FROM point_gift_ledger
         WHERE recipient_id = ?1 AND utc_day = ?2",
        params![recipient_id, utc_day],
        |r| r.get::<_, i64>(0),
    )
    .map(|sum| u32::try_from(sum.max(0)).unwrap_or(u32::MAX))
    .map_err(|_| (StatusCode::INTERNAL_SERVER_ERROR, "db query failed"))
}

enum ParsedGift<'a> {
    None,
    Catalog { kind: &'static str, id: &'a str },
    Points(u32),
}

fn parse_send_request<'a>(req: &'a SendMailRequest, message: &str) -> Result<ParsedGift<'a>, SocialErr> {
    let pts = req.gift_points.unwrap_or(0);
    match req.gift_kind.as_deref() {
        None => {
            if req.gift_id.is_some() || pts > 0 {
                return Err((StatusCode::BAD_REQUEST, "gift_kind is required for gifts"));
            }
            if message.is_empty() {
                return Err((StatusCode::BAD_REQUEST, "write a message or pick a gift"));
            }
            Ok(ParsedGift::None)
        }
        Some("item") | Some("wall") | Some("floor") | Some("accessory") => {
            if pts > 0 {
                return Err((StatusCode::BAD_REQUEST, "gift_points must be 0 for item gifts"));
            }
            let id = req
                .gift_id
                .as_deref()
                .map(str::trim)
                .filter(|s| !s.is_empty())
                .ok_or((StatusCode::BAD_REQUEST, "gift_id is required"))?;
            let kind = match req.gift_kind.as_deref().unwrap() {
                "item" => "item",
                "wall" => "wall",
                "floor" => "floor",
                _ => "accessory",
            };
            Ok(ParsedGift::Catalog { kind, id })
        }
        Some("points") => {
            if req.gift_id.is_some() {
                return Err((StatusCode::BAD_REQUEST, "gift_id is not allowed for point gifts"));
            }
            if pts == 0 || pts > GIFT_POINTS_DAILY_LIMIT {
                return Err((StatusCode::BAD_REQUEST, "point gift must be between 1 and 675"));
            }
            Ok(ParsedGift::Points(pts))
        }
        Some(_) => Err((StatusCode::BAD_REQUEST, "invalid gift kind")),
    }
}

impl Db {
    pub fn get_visit_house_at(&self, viewer_id: &str, friend_id: &str, now: i64) -> Result<VisitPayload, SocialErr> {
        let friend_id = friend_id.trim();
        let conn = self.lock_read();
        let db_err = || (StatusCode::INTERNAL_SERVER_ERROR, "visit query failed");
        if !is_accepted_friend(&conn, viewer_id, friend_id)? {
            return Err((StatusCode::FORBIDDEN, "you can only visit accepted friends"));
        }

        let (friend, house_tier, wall_theme, floor_theme): (SocialPlayer, u8, String, String) = conn
            .query_row(
                "SELECT p.id, p.nickname, p.active_cat_id, pc.hat_id, pc.necklace_id,
                        p.best_wpm, p.house_tier, p.wall_theme, p.floor_theme
                 FROM players p
                 LEFT JOIN player_cats pc ON pc.player_id = p.id AND pc.cat_id = p.active_cat_id
                 WHERE p.id = ?1",
                params![friend_id],
                |r| {
                    let pid: String = r.get(0)?;
                    let tag = player_tag(&pid);
                    Ok((
                        SocialPlayer {
                            player_id: pid,
                            tag,
                            nickname: r.get(1)?,
                            active_cat_id: r.get(2)?,
                            hat_id: r.get(3)?,
                            necklace_id: r.get(4)?,
                            best_wpm: r.get(5)?,
                            relation: "friend",
                        },
                        r.get(6)?,
                        r.get(7)?,
                        r.get(8)?,
                    ))
                },
            )
            .map_err(|_| db_err())?;

        let sender_runs: u32 = conn
            .query_row("SELECT total_runs FROM players WHERE id = ?1", params![viewer_id], |r| r.get(0))
            .map_err(|_| db_err())?;

        let friend_run_counts = crate::db::cat_run_counts(&conn, friend_id);
        let mut cats_stmt = conn
            .prepare(
                "SELECT cat_id, hat_id, necklace_id, aura_mode FROM player_cats
                 WHERE player_id = ?1 AND in_house = 1 ORDER BY discovered_at ASC",
            )
            .map_err(|_| db_err())?;
        let cats: Vec<VisitCat> = cats_stmt
            .query_map(params![friend_id], |r| {
                let cat_id: String = r.get(0)?;
                let runs = friend_run_counts.get(&cat_id).copied().unwrap_or(0);
                Ok(VisitCat {
                    cat_id,
                    hat_id: r.get(1)?,
                    necklace_id: r.get(2)?,
                    aura_mode: r.get(3)?,
                    runs,
                })
            })
            .map_err(|_| db_err())?
            .filter_map(Result::ok)
            .collect();

        let mut place_stmt = conn
            .prepare("SELECT item_id, zone, gx, gy FROM house_placements WHERE player_id = ?1 ORDER BY id ASC")
            .map_err(|_| db_err())?;
        let placements: Vec<Placement> = place_stmt
            .query_map(params![friend_id], |r| {
                Ok(Placement {
                    item_id: r.get(0)?,
                    zone: r.get(1)?,
                    gx: r.get(2)?,
                    gy: r.get(3)?,
                })
            })
            .map_err(|_| db_err())?
            .filter_map(Result::ok)
            .collect();

        let mut owned_decor_keys = HashSet::new();
        let mut owned_decor = HashMap::new();
        let mut decor_stmt = conn
            .prepare("SELECT item_id, owned_count FROM player_decor WHERE player_id = ?1 AND owned_count > 0")
            .map_err(|_| db_err())?;
        for row in decor_stmt
            .query_map(params![friend_id], |r| Ok((r.get::<_, String>(0)?, r.get::<_, u32>(1)?)))
            .map_err(|_| db_err())?
            .flatten()
        {
            let (key, count) = row;
            if catalog::find_decor(&key).is_some_and(|d| d.cost > 0 && catalog::is_decor_available(d)) {
                owned_decor.insert(key.clone(), count);
            }
            owned_decor_keys.insert(key);
        }

        let mut owned_accs = HashSet::new();
        let mut acc_stmt = conn
            .prepare("SELECT accessory_id FROM player_accessories WHERE player_id = ?1")
            .map_err(|_| db_err())?;
        for id in acc_stmt
            .query_map(params![friend_id], |r| r.get::<_, String>(0))
            .map_err(|_| db_err())?
            .flatten()
        {
            owned_accs.insert(id);
        }

        let unowned_decor = catalog::DECOR_ITEMS
            .iter()
            .filter(|d| d.cost > 0 && catalog::is_decor_available(d) && !owned_decor_keys.contains(d.id))
            .map(|d| d.id)
            .collect();
        let unowned_walls = catalog::WALL_THEMES
            .iter()
            .filter(|w| w.cost > 0 && catalog::is_theme_available(w) && !owned_decor_keys.contains(&format!("wall:{}", w.id)))
            .map(|w| w.id)
            .collect();
        let unowned_floors = catalog::FLOOR_THEMES
            .iter()
            .filter(|f| f.cost > 0 && catalog::is_theme_available(f) && !owned_decor_keys.contains(&format!("floor:{}", f.id)))
            .map(|f| f.id)
            .collect();
        let unowned_accessories = catalog::ACCESSORIES
            .iter()
            .filter(|a| !a.exclusive && catalog::is_accessory_available(a) && !owned_accs.contains(a.id))
            .map(|a| a.id)
            .collect();

        let points_gifted_today = points_gifted_today_on_conn(&conn, viewer_id, friend_id, now)?;
        let points_remaining_today = GIFT_POINTS_DAILY_LIMIT.saturating_sub(points_gifted_today);

        Ok(VisitPayload {
            friend,
            house_tier,
            wall_theme,
            floor_theme,
            placements,
            cats,
            owned_decor,
            unowned_decor,
            unowned_walls,
            unowned_floors,
            unowned_accessories,
            points_gifted_today,
            points_daily_limit: GIFT_POINTS_DAILY_LIMIT,
            points_remaining_today,
            can_gift: sender_runs >= GIFT_MIN_RUNS,
            sender_runs,
            gift_min_runs: GIFT_MIN_RUNS,
        })
    }

    pub fn send_visit_mail_at(
        &self,
        sender_id: &str,
        friend_id: &str,
        req: &SendMailRequest,
        now: i64,
    ) -> Result<SendMailResponse, SocialErr> {
        let friend_id = friend_id.trim();
        let message = sanitize_mail_message(req.message.as_deref());
        let parsed = parse_send_request(req, &message)?;

        let mut conn = self.lock_write();
        let tx = conn
            .transaction_with_behavior(TransactionBehavior::Immediate)
            .map_err(|_| (StatusCode::INTERNAL_SERVER_ERROR, "db transaction failed"))?;

        if !is_accepted_friend(&tx, sender_id, friend_id)? {
            return Err((StatusCode::FORBIDDEN, "you can only visit accepted friends"));
        }

        let (sender_points, sender_runs): (u32, u32) = tx
            .query_row(
                "SELECT points, total_runs FROM players WHERE id = ?1",
                params![sender_id],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .map_err(|_| (StatusCode::INTERNAL_SERVER_ERROR, "db query failed"))?;

        let mut new_sender_points = sender_points;
        let mut gift_kind_col: Option<&'static str> = None;
        let mut gift_id_col: Option<String> = None;
        let mut gift_points_col: u32 = 0;

        if !matches!(parsed, ParsedGift::None) && sender_runs < GIFT_MIN_RUNS {
            return Err((StatusCode::FORBIDDEN, "complete 5 typing tests to unlock gifting"));
        }

        let mut points_gifted_today = points_gifted_today_on_conn(&tx, sender_id, friend_id, now)?;

        match parsed {
            ParsedGift::None => {}
            ParsedGift::Catalog { kind, id } => {
                let cost = match kind {
                    "item" => {
                        let def = catalog::find_decor(id)
                            .filter(|d| d.cost > 0 && catalog::is_decor_available(d))
                            .ok_or((StatusCode::BAD_REQUEST, "unknown decor item"))?;
                        let owned: u32 = tx
                            .query_row(
                                "SELECT owned_count FROM player_decor WHERE player_id = ?1 AND item_id = ?2",
                                params![friend_id, def.id],
                                |r| r.get(0),
                            )
                            .optional()
                            .map_err(|_| (StatusCode::INTERNAL_SERVER_ERROR, "db query failed"))?
                            .unwrap_or(0);
                        if owned >= 999 {
                            return Err((StatusCode::BAD_REQUEST, "friend already owns the maximum of this item"));
                        }
                        if sender_points < def.cost {
                            return Err((StatusCode::BAD_REQUEST, "not enough Neko Points"));
                        }
                        tx.execute(
                            "INSERT INTO player_decor (player_id, item_id, owned_count) VALUES (?1, ?2, 1)
                             ON CONFLICT(player_id, item_id) DO UPDATE SET owned_count = owned_count + 1",
                            params![friend_id, def.id],
                        )
                        .map_err(|_| (StatusCode::INTERNAL_SERVER_ERROR, "db insert failed"))?;
                        gift_id_col = Some(def.id.to_string());
                        def.cost
                    }
                    "wall" | "floor" => {
                        let (def_id, cost, key) = if kind == "wall" {
                            let t = catalog::find_wall_theme(id)
                                .filter(|w| w.cost > 0)
                                .ok_or((StatusCode::BAD_REQUEST, "unknown wall theme"))?;
                            if !catalog::is_theme_available(t) {
                                return Err((StatusCode::BAD_REQUEST, "event theme is no longer available"));
                            }
                            (t.id, t.cost, format!("wall:{}", t.id))
                        } else {
                            let t = catalog::find_floor_theme(id)
                                .filter(|f| f.cost > 0)
                                .ok_or((StatusCode::BAD_REQUEST, "unknown floor theme"))?;
                            if !catalog::is_theme_available(t) {
                                return Err((StatusCode::BAD_REQUEST, "event theme is no longer available"));
                            }
                            (t.id, t.cost, format!("floor:{}", t.id))
                        };
                        let owned: u32 = tx
                            .query_row(
                                "SELECT owned_count FROM player_decor WHERE player_id = ?1 AND item_id = ?2",
                                params![friend_id, key],
                                |r| r.get(0),
                            )
                            .optional()
                            .map_err(|_| (StatusCode::INTERNAL_SERVER_ERROR, "db query failed"))?
                            .unwrap_or(0);
                        if owned > 0 {
                            return Err((StatusCode::CONFLICT, "friend already owns this item"));
                        }
                        if sender_points < cost {
                            return Err((StatusCode::BAD_REQUEST, "not enough Neko Points"));
                        }
                        tx.execute(
                            "INSERT INTO player_decor (player_id, item_id, owned_count) VALUES (?1, ?2, 1)
                             ON CONFLICT(player_id, item_id) DO UPDATE SET owned_count = 1",
                            params![friend_id, key],
                        )
                        .map_err(|_| (StatusCode::INTERNAL_SERVER_ERROR, "db insert failed"))?;
                        gift_id_col = Some(def_id.to_string());
                        cost
                    }
                    _ => {
                        let def = catalog::find_accessory(id)
                            .ok_or((StatusCode::BAD_REQUEST, "unknown accessory"))?;
                        if def.exclusive {
                            return Err((StatusCode::BAD_REQUEST, "exclusive items cannot be gifted"));
                        }
                        if !catalog::is_accessory_available(def) {
                            return Err((StatusCode::BAD_REQUEST, "event accessory is no longer available"));
                        }
                        let owned: Option<i64> = tx
                            .query_row(
                                "SELECT 1 FROM player_accessories WHERE player_id = ?1 AND accessory_id = ?2",
                                params![friend_id, def.id],
                                |r| r.get(0),
                            )
                            .optional()
                            .map_err(|_| (StatusCode::INTERNAL_SERVER_ERROR, "db query failed"))?;
                        if owned.is_some() {
                            return Err((StatusCode::CONFLICT, "friend already owns this item"));
                        }
                        if sender_points < def.cost {
                            return Err((StatusCode::BAD_REQUEST, "not enough Neko Points"));
                        }
                        tx.execute(
                            "INSERT INTO player_accessories (player_id, accessory_id, purchased_at)
                             VALUES (?1, ?2, ?3)",
                            params![friend_id, def.id, now],
                        )
                        .map_err(|_| (StatusCode::INTERNAL_SERVER_ERROR, "db insert failed"))?;
                        gift_id_col = Some(def.id.to_string());
                        def.cost
                    }
                };
                new_sender_points = sender_points - cost;
                tx.execute(
                    "UPDATE players SET points = ?1 WHERE id = ?2",
                    params![new_sender_points, sender_id],
                )
                .map_err(|_| (StatusCode::INTERNAL_SERVER_ERROR, "db update failed"))?;
                if cost > 0 {
                    tx.execute(
                        "INSERT INTO point_spends (player_id, amount, reason, created_at)
                         VALUES (?1, ?2, 'gift', ?3)",
                        params![sender_id, cost, now],
                    )
                    .map_err(|_| (StatusCode::INTERNAL_SERVER_ERROR, "db insert spend failed"))?;
                }
                gift_kind_col = Some(kind);
            }
            ParsedGift::Points(pts) => {
                if points_gifted_today.saturating_add(pts) > GIFT_POINTS_DAILY_LIMIT {
                    return Err((StatusCode::BAD_REQUEST, "exceeds daily 675 pt gift limit for this friend"));
                }
                let received_today = points_received_today_on_conn(&tx, friend_id, now)?;
                if received_today.saturating_add(pts) > GIFT_POINTS_RECIPIENT_DAILY_LIMIT {
                    return Err((StatusCode::BAD_REQUEST, "friend has reached their daily incoming gift limit"));
                }
                if sender_points < pts {
                    return Err((StatusCode::BAD_REQUEST, "not enough Neko Points"));
                }
                let target_points: u32 = tx
                    .query_row("SELECT points FROM players WHERE id = ?1", params![friend_id], |r| r.get(0))
                    .map_err(|_| (StatusCode::INTERNAL_SERVER_ERROR, "db query failed"))?;
                let new_target_points = target_points
                    .checked_add(pts)
                    .ok_or((StatusCode::BAD_REQUEST, "recipient point balance is full"))?;
                new_sender_points = sender_points - pts;
                tx.execute(
                    "UPDATE players SET points = ?1 WHERE id = ?2",
                    params![new_sender_points, sender_id],
                )
                .map_err(|_| (StatusCode::INTERNAL_SERVER_ERROR, "db update failed"))?;
                tx.execute(
                    "UPDATE players SET points = ?1 WHERE id = ?2",
                    params![new_target_points, friend_id],
                )
                .map_err(|_| (StatusCode::INTERNAL_SERVER_ERROR, "db update failed"))?;
                tx.execute(
                    "INSERT INTO point_gift_ledger (sender_id, recipient_id, utc_day, amount)
                     VALUES (?1, ?2, ?3, ?4)
                     ON CONFLICT(sender_id, recipient_id, utc_day)
                     DO UPDATE SET amount = amount + excluded.amount",
                    params![sender_id, friend_id, now.div_euclid(86_400), pts],
                )
                .map_err(|_| (StatusCode::INTERNAL_SERVER_ERROR, "db insert failed"))?;
                points_gifted_today = points_gifted_today.saturating_add(pts);
                gift_kind_col = Some("points");
                gift_points_col = pts;
            }
        }

        let expires_at = now.saturating_add(PAW_MAIL_TTL_SECS);
        tx.execute(
            "INSERT INTO paw_mail (sender_id, recipient_id, gift_kind, gift_id, gift_points, message, created_at, expires_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
            params![sender_id, friend_id, gift_kind_col, gift_id_col, gift_points_col, message, now, expires_at],
        )
        .map_err(|_| (StatusCode::INTERNAL_SERVER_ERROR, "db insert failed"))?;
        let mail_id = tx.last_insert_rowid();

        tx.commit()
            .map_err(|_| (StatusCode::INTERNAL_SERVER_ERROR, "db commit failed"))?;

        Ok(SendMailResponse {
            mail_id,
            sender_points: new_sender_points,
            points_gifted_today,
            points_remaining_today: GIFT_POINTS_DAILY_LIMIT.saturating_sub(points_gifted_today),
            expires_at,
        })
    }

    pub fn list_paw_mail_at(&self, player_id: &str, is_sent: bool, now: i64) -> Result<MailListResponse, SocialErr> {
        let conn = self.lock_read();
        let db_err = || (StatusCode::INTERNAL_SERVER_ERROR, "mail query failed");
        let sql = if is_sent {
            "SELECT m.id, p.id, p.nickname, p.active_cat_id, pc.hat_id, pc.necklace_id,
                    m.gift_kind, m.gift_id, m.gift_points, m.message, m.read_at, m.created_at, m.expires_at,
                    (f.status = 'accepted' AND p.sync_hash IS NOT NULL)
             FROM paw_mail m
             JOIN players p ON p.id = m.recipient_id
             LEFT JOIN player_cats pc ON pc.player_id = p.id AND pc.cat_id = p.active_cat_id
             LEFT JOIN friendships f ON f.player_a = MIN(?1, p.id) AND f.player_b = MAX(?1, p.id)
             WHERE m.sender_id = ?1 AND m.deleted_by_sender = 0 AND m.expires_at > ?2
             ORDER BY m.created_at DESC, m.id DESC
             LIMIT ?3"
        } else {
            "SELECT m.id, p.id, p.nickname, p.active_cat_id, pc.hat_id, pc.necklace_id,
                    m.gift_kind, m.gift_id, m.gift_points, m.message, m.read_at, m.created_at, m.expires_at,
                    (f.status = 'accepted' AND p.sync_hash IS NOT NULL)
             FROM paw_mail m
             JOIN players p ON p.id = m.sender_id
             LEFT JOIN player_cats pc ON pc.player_id = p.id AND pc.cat_id = p.active_cat_id
             LEFT JOIN friendships f ON f.player_a = MIN(?1, p.id) AND f.player_b = MAX(?1, p.id)
             WHERE m.recipient_id = ?1 AND m.deleted_by_recipient = 0 AND m.expires_at > ?2
             ORDER BY m.created_at DESC, m.id DESC
             LIMIT ?3"
        };
        let mut stmt = conn.prepare(sql).map_err(|_| db_err())?;
        let items: Vec<PawMailItem> = stmt
            .query_map(params![player_id, now, MAIL_LIST_LIMIT], |r| {
                let other_id: String = r.get(1)?;
                let other_tag = player_tag(&other_id);
                Ok(PawMailItem {
                    id: r.get(0)?,
                    other_player_id: other_id,
                    other_tag,
                    other_nickname: r.get(2)?,
                    other_cat_id: r.get(3)?,
                    other_hat_id: r.get(4)?,
                    other_necklace_id: r.get(5)?,
                    gift_kind: r.get(6)?,
                    gift_id: r.get(7)?,
                    gift_points: r.get(8)?,
                    message: r.get(9)?,
                    read_at: r.get(10)?,
                    created_at: r.get(11)?,
                    expires_at: r.get(12)?,
                    is_friend: r.get::<_, Option<i64>>(13)?.unwrap_or(0) != 0,
                })
            })
            .map_err(|_| db_err())?
            .filter_map(Result::ok)
            .collect();
        let unread_mail = count_unread_mail_on_conn(&conn, player_id, now);
        Ok(MailListResponse {
            now,
            box_name: if is_sent { "sent" } else { "inbox" },
            items,
            unread_mail,
        })
    }

    pub fn mark_paw_mail_read_at(&self, player_id: &str, now: i64) -> Result<u32, SocialErr> {
        let conn = self.lock_write();
        conn.execute(
            "UPDATE paw_mail SET read_at = ?1
             WHERE recipient_id = ?2 AND read_at IS NULL AND deleted_by_recipient = 0 AND expires_at > ?1",
            params![now, player_id],
        )
        .map_err(|_| (StatusCode::INTERNAL_SERVER_ERROR, "db update failed"))?;
        Ok(count_social_unread_on_conn(&conn, player_id, now))
    }

    pub fn delete_paw_mail_at(&self, player_id: &str, mail_id: i64, now: i64) -> Result<u32, SocialErr> {
        if mail_id <= 0 {
            return Err((StatusCode::NOT_FOUND, "mail not found"));
        }
        let mut conn = self.lock_write();
        let tx = conn
            .transaction_with_behavior(TransactionBehavior::Immediate)
            .map_err(|_| (StatusCode::INTERNAL_SERVER_ERROR, "db transaction failed"))?;
        let row: Option<(String, String)> = tx
            .query_row(
                "SELECT sender_id, recipient_id FROM paw_mail WHERE id = ?1",
                params![mail_id],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .optional()
            .map_err(|_| (StatusCode::INTERNAL_SERVER_ERROR, "db query failed"))?;
        if let Some((sender_id, recipient_id)) = row {
            if sender_id != player_id && recipient_id != player_id {
                return Err((StatusCode::NOT_FOUND, "mail not found"));
            }
            if sender_id == player_id {
                tx.execute("UPDATE paw_mail SET deleted_by_sender = 1 WHERE id = ?1", params![mail_id])
                    .map_err(|_| (StatusCode::INTERNAL_SERVER_ERROR, "db update failed"))?;
            }
            if recipient_id == player_id {
                tx.execute("UPDATE paw_mail SET deleted_by_recipient = 1 WHERE id = ?1", params![mail_id])
                    .map_err(|_| (StatusCode::INTERNAL_SERVER_ERROR, "db update failed"))?;
            }
            tx.execute(
                "DELETE FROM paw_mail WHERE id = ?1 AND deleted_by_sender = 1 AND deleted_by_recipient = 1",
                params![mail_id],
            )
            .map_err(|_| (StatusCode::INTERNAL_SERVER_ERROR, "db delete failed"))?;
        }
        let social_unread = count_social_unread_on_conn(&tx, player_id, now);
        tx.commit()
            .map_err(|_| (StatusCode::INTERNAL_SERVER_ERROR, "db commit failed"))?;
        Ok(social_unread)
    }
}

pub async fn get_visit(
    State(db): State<Arc<Db>>,
    headers: HeaderMap,
    Path(player_id): Path<String>,
) -> Response {
    let res = db
        .run(move |db| {
            let me = require_synced_player(db, &headers)?;
            db.get_visit_house_at(&me, &player_id, unix_secs_now())
        })
        .await;
    no_store_result(res)
}

pub async fn post_visit_send(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(player_id): Path<String>,
    Json(req): Json<SendMailRequest>,
) -> Response {
    let limiter = Arc::clone(&state.social_limiter);
    let res = state
        .db
        .run(move |db| {
            let me = require_synced_player(db, &headers)?;
            if !limiter.check_and_record(&me, Instant::now()) {
                return Err((StatusCode::TOO_MANY_REQUESTS, "slow down — try again in a moment"));
            }
            db.send_visit_mail_at(&me, &player_id, &req, unix_secs_now())
        })
        .await;
    no_store_result(res)
}

pub async fn get_mail(
    State(db): State<Arc<Db>>,
    headers: HeaderMap,
    Query(q): Query<MailQuery>,
) -> Response {
    let is_sent = q.r#box.as_deref() == Some("sent");
    let res = db
        .run(move |db| {
            let me = require_synced_player(db, &headers)?;
            db.list_paw_mail_at(&me, is_sent, unix_secs_now())
        })
        .await;
    no_store_result(res)
}

pub async fn post_mail_read(State(db): State<Arc<Db>>, headers: HeaderMap) -> Response {
    let res = db
        .run(move |db| {
            let me = require_synced_player(db, &headers)?;
            let social_unread = db.mark_paw_mail_read_at(&me, unix_secs_now())?;
            Ok(MailReadResponse {
                unread_mail: 0,
                social_unread,
            })
        })
        .await;
    no_store_result(res)
}

pub async fn post_mail_delete(
    State(db): State<Arc<Db>>,
    headers: HeaderMap,
    Json(req): Json<MailDeleteRequest>,
) -> Response {
    let res = db
        .run(move |db| {
            let me = require_synced_player(db, &headers)?;
            let social_unread = db.delete_paw_mail_at(&me, req.id, unix_secs_now())?;
            Ok(MailDeleteResponse {
                ok: true,
                social_unread,
            })
        })
        .await;
    no_store_result(res)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::rooms::RoomHub;
    use crate::runs::RunStore;
    use axum::body::Body;
    use axum::http::Request;
    use serde_json::{json, Value};
    use tower::ServiceExt;

    fn test_app() -> (Arc<Db>, axum::Router) {
        let db = Arc::new(Db::open_in_memory().unwrap());
        let app = crate::build_app(
            Arc::new(RunStore::new()),
            Arc::new(RoomHub::new(Arc::clone(&db))),
            Arc::clone(&db),
            "static",
        );
        (db, app)
    }

    fn make_player(db: &Db, nick: &str, synced: bool) -> (String, String) {
        let (pid, tok) = db.create_guest().unwrap();
        db.update_profile(&pid, Some(nick), None).unwrap();
        if synced {
            db.generate_sync_code(&pid, Some(&tok)).unwrap();
        }
        (pid, tok)
    }

    async fn req_json(
        app: &axum::Router,
        method: &str,
        uri: &str,
        token: Option<&str>,
        body: Option<Value>,
    ) -> (StatusCode, HeaderMap, Value) {
        let mut b = Request::builder().method(method).uri(uri);
        if let Some(tok) = token {
            b = b.header("cookie", format!("neko_session={tok}"));
        }
        let body = if let Some(v) = body {
            b = b.header("content-type", "application/json");
            Body::from(v.to_string())
        } else {
            Body::empty()
        };
        let res = app.clone().oneshot(b.body(body).unwrap()).await.unwrap();
        let status = res.status();
        let headers = res.headers().clone();
        let bytes = axum::body::to_bytes(res.into_body(), 256 * 1024).await.unwrap();
        let val = serde_json::from_slice(&bytes).unwrap_or(Value::Null);
        (status, headers, val)
    }

    fn player_count(db: &Db) -> i64 {
        db.lock_read()
            .query_row("SELECT COUNT(*) FROM players", [], |r| r.get(0))
            .unwrap()
    }

    #[tokio::test]
    async fn social_auth_blocks_guests_without_creating_rows() {
        let (db, app) = test_app();
        let (st, hdrs, _) = req_json(&app, "GET", "/api/social/overview", None, None).await;
        assert_eq!(st, StatusCode::UNAUTHORIZED);
        assert!(hdrs.get(CACHE_CONTROL).and_then(|v| v.to_str().ok()).unwrap_or("").contains("no-store"));
        assert_eq!(player_count(&db), 0);

        let (_gid, gtok) = make_player(&db, "Guesty", false);
        let (st2, hdrs2, _) = req_json(&app, "GET", "/api/social/overview", Some(&gtok), None).await;
        assert_eq!(st2, StatusCode::FORBIDDEN);
        assert!(hdrs2.get(CACHE_CONTROL).and_then(|v| v.to_str().ok()).unwrap_or("").contains("no-store"));
        assert_eq!(player_count(&db), 1);

        let (pst, _, prof) = req_json(&app, "GET", "/api/profile", Some(&gtok), None).await;
        assert_eq!(pst, StatusCode::OK);
        assert_eq!(prof["social_unread"], 0);
    }

    #[tokio::test]
    async fn social_discover_orders_active_and_escapes_search() {
        let (db, app) = test_app();
        let (me, me_tok) = make_player(&db, "Me", true);
        let (_guest, _) = make_player(&db, "GuestHidden", false);
        let (friend, _) = make_player(&db, "AlphaFriend", true);
        let (pa, pb) = if me < friend { (me.clone(), friend.clone()) } else { (friend.clone(), me.clone()) };
        db.lock_write()
            .execute(
                "INSERT INTO friendships (player_a, player_b, requester_id, status, created_at, updated_at)
                 VALUES (?1, ?2, ?3, 'accepted', 100, 100)",
                params![pa, pb, me],
            )
            .unwrap();

        let (null_p, _) = make_player(&db, "NullActive", true);
        let (wild_p, _) = make_player(&db, "100%_cat\\x", true);
        for i in 1..=10u32 {
            let (pid, _) = make_player(&db, &format!("Player{i:02}"), true);
            let date = format!("2026-12-{:02}", i);
            db.lock_write()
                .execute(
                    "UPDATE players SET last_daily_date = ?1, created_at = ?2 WHERE id = ?3",
                    params![date, 1000 + i64::from(i), pid],
                )
                .unwrap();
        }
        db.lock_write()
            .execute(
                "UPDATE players SET last_daily_date = '2026-12-15', created_at = 2000 WHERE id = ?1",
                params![wild_p],
            )
            .unwrap();

        let (st, _, body) = req_json(&app, "GET", "/api/social/players", Some(&me_tok), None).await;
        assert_eq!(st, StatusCode::OK);
        let list = body["players"].as_array().unwrap();
        assert_eq!(list.len(), 10);
        assert_eq!(list[0]["player_id"], wild_p);
        assert_eq!(list[1]["nickname"], "Player10");
        assert!(!list.iter().any(|p| p["player_id"] == me || p["player_id"] == friend || p["player_id"] == null_p));
        assert!(!list.iter().any(|p| p["nickname"] == "GuestHidden"));
        assert_eq!(list[0]["tag"].as_str().unwrap().len(), 4);

        let (st_w, _, body_w) = req_json(&app, "GET", "/api/social/players?q=%25_", Some(&me_tok), None).await;
        assert_eq!(st_w, StatusCode::OK);
        let wlist = body_w["players"].as_array().unwrap();
        assert_eq!(wlist.len(), 1);
        assert_eq!(wlist[0]["player_id"], wild_p);

        let (st_f, _, body_f) = req_json(&app, "GET", "/api/social/players?q=alphafriend", Some(&me_tok), None).await;
        assert_eq!(st_f, StatusCode::OK);
        let flist = body_f["players"].as_array().unwrap();
        assert_eq!(flist.len(), 1);
        assert_eq!(flist[0]["relation"], "friend");
    }

    #[tokio::test]
    async fn social_friend_request_lifecycle_auto_accept_cap_and_silent_remove() {
        let (db, app) = test_app();
        let (a, a_tok) = make_player(&db, "Alice", true);
        let (b, b_tok) = make_player(&db, "Bob", true);
        let (g, _) = make_player(&db, "Guest", false);

        assert_eq!(req_json(&app, "POST", "/api/social/friends/request", Some(&a_tok), Some(json!({ "player_id": a }))).await.0, StatusCode::BAD_REQUEST);
        assert_eq!(req_json(&app, "POST", "/api/social/friends/request", Some(&a_tok), Some(json!({ "player_id": g }))).await.0, StatusCode::NOT_FOUND);
        assert_eq!(req_json(&app, "POST", "/api/social/friends/request", Some(&a_tok), Some(json!({ "player_id": "missing" }))).await.0, StatusCode::NOT_FOUND);

        let (st, _, r1) = req_json(&app, "POST", "/api/social/friends/request", Some(&a_tok), Some(json!({ "player_id": b }))).await;
        assert_eq!(st, StatusCode::OK);
        assert_eq!(r1["status"], "pending");
        // Idempotent resend
        let (st2, _, r2) = req_json(&app, "POST", "/api/social/friends/request", Some(&a_tok), Some(json!({ "player_id": b }))).await;
        assert_eq!(st2, StatusCode::OK);
        assert_eq!(r2["status"], "pending");
        // Sender cannot accept own request
        assert_eq!(req_json(&app, "POST", "/api/social/friends/accept", Some(&a_tok), Some(json!({ "player_id": b }))).await.0, StatusCode::NOT_FOUND);
        // Recipient sees social_unread == 1
        let (_, _, b_prof) = req_json(&app, "GET", "/api/profile", Some(&b_tok), None).await;
        assert_eq!(b_prof["social_unread"], 1);
        // Mutual request auto-accepts
        let (st3, _, r3) = req_json(&app, "POST", "/api/social/friends/request", Some(&b_tok), Some(json!({ "player_id": a }))).await;
        assert_eq!(st3, StatusCode::OK);
        assert_eq!(r3["status"], "accepted");
        // Already friends -> 409
        assert_eq!(req_json(&app, "POST", "/api/social/friends/request", Some(&a_tok), Some(json!({ "player_id": b }))).await.0, StatusCode::CONFLICT);
        // Unread cleared
        let (_, _, b_prof2) = req_json(&app, "GET", "/api/profile", Some(&b_tok), None).await;
        assert_eq!(b_prof2["social_unread"], 0);

        // Silent remove is bidirectional & idempotent
        assert_eq!(req_json(&app, "POST", "/api/social/friends/remove", Some(&a_tok), Some(json!({ "player_id": b }))).await.0, StatusCode::OK);
        assert_eq!(req_json(&app, "POST", "/api/social/friends/remove", Some(&a_tok), Some(json!({ "player_id": b }))).await.0, StatusCode::OK);
        let (_, _, ov_b) = req_json(&app, "GET", "/api/social/overview", Some(&b_tok), None).await;
        assert_eq!(ov_b["friends"].as_array().unwrap().len(), 0);
        assert_eq!(ov_b["incoming"].as_array().unwrap().len(), 0);
        assert_eq!(ov_b["outgoing"].as_array().unwrap().len(), 0);

        // Normal accept path
        assert_eq!(req_json(&app, "POST", "/api/social/friends/request", Some(&a_tok), Some(json!({ "player_id": b }))).await.0, StatusCode::OK);
        assert_eq!(req_json(&app, "POST", "/api/social/friends/accept", Some(&b_tok), Some(json!({ "player_id": a }))).await.0, StatusCode::OK);

        // Outgoing pending cap (50)
        for i in 0..50 {
            let (t, _) = make_player(&db, &format!("Cap{i}"), true);
            assert_eq!(db.request_friend(&a, &t, 1000).unwrap(), "pending");
        }
        let (t51, _) = make_player(&db, "Cap51", true);
        assert_eq!(db.request_friend(&a, &t51, 1000).unwrap_err().0, StatusCode::BAD_REQUEST);
    }

    fn make_friends(db: &Db, a: &str, b: &str) {
        db.request_friend(a, b, 1000).unwrap();
        db.accept_friend(b, a, 1000).unwrap();
    }

    fn set_points_and_runs(db: &Db, pid: &str, points: u32, runs: u32) {
        db.lock_write()
            .execute(
                "UPDATE players SET points = ?1, total_runs = ?2 WHERE id = ?3",
                params![points, runs, pid],
            )
            .unwrap();
    }

    fn get_points(db: &Db, pid: &str) -> u32 {
        db.lock_read()
            .query_row("SELECT points FROM players WHERE id = ?1", params![pid], |r| r.get(0))
            .unwrap()
    }

    #[tokio::test]
    async fn social_visit_requires_friendship_and_filters_unowned_items() {
        let (db, app) = test_app();
        let (a, a_tok) = make_player(&db, "Alice", true);
        let (b, _b_tok) = make_player(&db, "Bob", true);

        // Non-friend -> 403
        assert_eq!(req_json(&app, "GET", &format!("/api/social/visit/{b}"), Some(&a_tok), None).await.0, StatusCode::FORBIDDEN);
        // Pending -> 403
        db.request_friend(&a, &b, 1000).unwrap();
        assert_eq!(req_json(&app, "GET", &format!("/api/social/visit/{b}"), Some(&a_tok), None).await.0, StatusCode::FORBIDDEN);
        db.accept_friend(&b, &a, 1000).unwrap();

        // Give Bob a second cat outside the house and outfit his in-house mochi
        {
            let conn = db.lock_write();
            conn.execute(
                "INSERT INTO player_cats (player_id, cat_id, count, in_house, discovered_at) VALUES (?1, 'sesame', 1, 0, 1000)",
                params![b],
            ).unwrap();
            conn.execute(
                "UPDATE player_cats SET hat_id = 'beanie', necklace_id = 'bowtie' WHERE player_id = ?1 AND cat_id = 'mochi'",
                params![b],
            ).unwrap();
        }
        set_points_and_runs(&db, &a, 500, 4);
        // Log 3 valid runs on Bob's mochi so VisitCat.runs reflects per-cat run counts
        for _ in 0..3 {
            db.credit_run_reward(
                &b,
                50,
                crate::db::RunLogInput {
                    source: "solo",
                    mode: None,
                    duration_secs: 30,
                    net_wpm: 60,
                    raw_wpm: 60,
                    accuracy: 98.0,
                    laps: 1.0,
                    cat_id: Some("mochi"),
                },
                crate::db::utc_days_now(),
            )
            .unwrap();
        }

        let (st, _, v) = req_json(&app, "GET", &format!("/api/social/visit/{b}"), Some(&a_tok), None).await;
        assert_eq!(st, StatusCode::OK);
        assert_eq!(v["cats"].as_array().unwrap().len(), 1);
        assert_eq!(v["cats"][0]["cat_id"], "mochi");
        assert_eq!(v["cats"][0]["hat_id"], "beanie");
        assert_eq!(v["cats"][0]["necklace_id"], "bowtie");
        assert_eq!(v["cats"][0]["runs"], 3);
        let decor: Vec<&str> = v["unowned_decor"].as_array().unwrap().iter().map(|x| x.as_str().unwrap()).collect();
        assert!(!decor.contains(&"cushion") && !decor.contains(&"bowl"));
        assert!(decor.contains(&"plant"));
        assert_eq!(v["owned_decor"]["cushion"], 1);
        assert_eq!(v["owned_decor"]["bowl"], 1);
        assert!(v["owned_decor"].get("plant").is_none());
        let walls: Vec<&str> = v["unowned_walls"].as_array().unwrap().iter().map(|x| x.as_str().unwrap()).collect();
        assert!(!walls.contains(&"cream") && walls.contains(&"matcha"));
        let floors: Vec<&str> = v["unowned_floors"].as_array().unwrap().iter().map(|x| x.as_str().unwrap()).collect();
        assert!(!floors.contains(&"oak") && floors.contains(&"tatami"));
        let accs: Vec<&str> = v["unowned_accessories"].as_array().unwrap().iter().map(|x| x.as_str().unwrap()).collect();
        assert!(!accs.contains(&"traveler_cap") && accs.contains(&"beanie"));
        assert!(accs.contains(&"santa_hat") && accs.contains(&"santa_beard"));
        assert_eq!(v["points_daily_limit"], 675);
        assert_eq!(v["gift_min_runs"], 5);
        assert_eq!(v["can_gift"], false);
    }

    #[tokio::test]
    async fn social_gifting_enforces_runs_inventory_daily_cap_and_point_spends() {
        let (db, _app) = test_app();
        let (a, _) = make_player(&db, "Alice", true);
        let (b, _) = make_player(&db, "Bob", true);
        make_friends(&db, &a, &b);
        let day1 = 1_700_000_000 - (1_700_000_000 % 86_400) + 3_600;
        let day2 = day1 + 86_400;

        set_points_and_runs(&db, &a, 2_000, 4);
        set_points_and_runs(&db, &b, 100, 0);

        // < 5 runs blocks gifts, allows note-only
        let err = db.send_visit_mail_at(&a, &b, &SendMailRequest {
            gift_kind: Some("item".into()),
            gift_id: Some("plant".into()),
            gift_points: None,
            message: Some("hi".into()),
        }, day1).unwrap_err();
        assert_eq!(err.0, StatusCode::FORBIDDEN);
        db.send_visit_mail_at(&a, &b, &SendMailRequest {
            gift_kind: None,
            gift_id: None,
            gift_points: None,
            message: Some("just visiting!".into()),
        }, day1).unwrap();

        set_points_and_runs(&db, &a, 2_000, 5);
        // Decor items can be gifted again even when friend already owns them (stacking owned_count)
        let before_plant = get_points(&db, &a);
        let res_plant_1 = db.send_visit_mail_at(&a, &b, &SendMailRequest {
            gift_kind: Some("item".into()),
            gift_id: Some("plant".into()),
            gift_points: None,
            message: None,
        }, day1).unwrap();
        assert_eq!(res_plant_1.sender_points, before_plant - 80);
        let res_plant_2 = db.send_visit_mail_at(&a, &b, &SendMailRequest {
            gift_kind: Some("item".into()),
            gift_id: Some("plant".into()),
            gift_points: None,
            message: Some("another one!".into()),
        }, day1).unwrap();
        assert_eq!(res_plant_2.sender_points, before_plant - 160);

        // Unique unlocks (wall, floor, accessory) still reject duplicates with 409
        for (kind, id, cost) in [
            ("wall", "matcha", 120u32),
            ("floor", "tatami", 140),
            ("accessory", "beanie", 80),
        ] {
            let before = get_points(&db, &a);
            let res = db.send_visit_mail_at(&a, &b, &SendMailRequest {
                gift_kind: Some(kind.into()),
                gift_id: Some(id.into()),
                gift_points: None,
                message: None,
            }, day1).unwrap();
            assert_eq!(res.sender_points, before - cost);
            let dup = db.send_visit_mail_at(&a, &b, &SendMailRequest {
                gift_kind: Some(kind.into()),
                gift_id: Some(id.into()),
                gift_points: None,
                message: None,
            }, day1).unwrap_err();
            assert_eq!(dup.0, StatusCode::CONFLICT);
        }
        let b_prof = db.get_profile(&b, day1 / 86_400).unwrap();
        assert_eq!(b_prof.owned_decor.get("plant").copied(), Some(2));
        assert!(b_prof.owned_walls.contains(&"matcha".to_string()));
        assert!(b_prof.owned_floors.contains(&"tatami".to_string()));
        assert!(b_prof.owned_accessories.contains(&"beanie".to_string()));

        let spend_sum: u32 = db.lock_read()
            .query_row("SELECT COALESCE(SUM(amount), 0) FROM point_spends WHERE player_id = ?1 AND reason = 'gift'", params![a], |r| r.get(0))
            .unwrap();
        assert_eq!(spend_sum, 80 + 80 + 120 + 140 + 80);

        // Points gift: 500 ok, does not log point_spends
        let a_before = get_points(&db, &a);
        let r500 = db.send_visit_mail_at(&a, &b, &SendMailRequest {
            gift_kind: Some("points".into()),
            gift_id: None,
            gift_points: Some(500),
            message: Some("good luck!".into()),
        }, day1).unwrap();
        assert_eq!(r500.sender_points, a_before - 500);
        assert_eq!(r500.points_remaining_today, 175);
        assert_eq!(get_points(&db, &b), 600);
        let spend_after_pts: u32 = db.lock_read()
            .query_row("SELECT COALESCE(SUM(amount), 0) FROM point_spends WHERE player_id = ?1", params![a], |r| r.get(0))
            .unwrap();
        assert_eq!(spend_after_pts, spend_sum);

        // 200 exceeds remaining 175
        assert_eq!(db.send_visit_mail_at(&a, &b, &SendMailRequest {
            gift_kind: Some("points".into()), gift_id: None, gift_points: Some(200), message: None,
        }, day1).unwrap_err().0, StatusCode::BAD_REQUEST);

        // Unfriend keeps all previously received gifts & points intact, and re-friend same UTC day does NOT reset cap
        db.remove_friend(&a, &b).unwrap();
        let b_after_rm = db.get_profile(&b, day1 / 86_400).unwrap();
        assert_eq!(b_after_rm.points, 600);
        assert_eq!(b_after_rm.owned_decor.get("plant").copied(), Some(2));
        assert!(b_after_rm.owned_walls.contains(&"matcha".to_string()));
        assert!(b_after_rm.owned_floors.contains(&"tatami".to_string()));
        assert!(b_after_rm.owned_accessories.contains(&"beanie".to_string()));
        make_friends(&db, &a, &b);
        assert_eq!(db.send_visit_mail_at(&a, &b, &SendMailRequest {
            gift_kind: Some("points".into()), gift_id: None, gift_points: Some(200), message: None,
        }, day1).unwrap_err().0, StatusCode::BAD_REQUEST);
        let r175 = db.send_visit_mail_at(&a, &b, &SendMailRequest {
            gift_kind: Some("points".into()), gift_id: None, gift_points: Some(175), message: None,
        }, day1).unwrap();
        assert_eq!(r175.points_remaining_today, 0);

        // Next UTC day resets cap to 675
        let v2 = db.get_visit_house_at(&a, &b, day2).unwrap();
        assert_eq!(v2.points_remaining_today, 675);

        // Insufficient points -> 400, balances unchanged
        set_points_and_runs(&db, &a, 10, 5);
        let b_bal = get_points(&db, &b);
        assert_eq!(db.send_visit_mail_at(&a, &b, &SendMailRequest {
            gift_kind: Some("points".into()), gift_id: None, gift_points: Some(50), message: None,
        }, day2).unwrap_err().0, StatusCode::BAD_REQUEST);
        assert_eq!(get_points(&db, &a), 10);
        assert_eq!(get_points(&db, &b), b_bal);
    }

    #[tokio::test]
    async fn social_mail_sanitizes_marks_read_and_hard_deletes_after_3_days() {
        let (db, _app) = test_app();
        let (a, _) = make_player(&db, "Alice", true);
        let (b, _) = make_player(&db, "Bob", true);
        make_friends(&db, &a, &b);
        let t0 = 1_700_000_000i64;

        let raw = format!("  hi\nthere\t\x07{}  ", "猫".repeat(300));
        let sent = db.send_visit_mail_at(&a, &b, &SendMailRequest {
            gift_kind: None,
            gift_id: None,
            gift_points: None,
            message: Some(raw),
        }, t0).unwrap();
        assert_eq!(sent.expires_at, t0 + 259_200);

        let inbox = db.list_paw_mail_at(&b, false, t0 + 10).unwrap();
        assert_eq!(inbox.items.len(), 1);
        assert_eq!(inbox.unread_mail, 1);
        let msg = &inbox.items[0].message;
        assert_eq!(msg.chars().count(), 240);
        assert!(msg.starts_with("hi there "));
        assert!(!msg.contains('\x07') && !msg.contains('\n'));
        assert!(inbox.items[0].is_friend);

        // Sent box does not mark inbox read and sees same row
        let outbox = db.list_paw_mail_at(&a, true, t0 + 10).unwrap();
        assert_eq!(outbox.items.len(), 1);
        let unread_b = count_social_unread_on_conn(&db.lock_read(), &b, t0 + 10);
        assert_eq!(unread_b, 1);

        // Mark read clears unread
        assert_eq!(db.mark_paw_mail_read_at(&b, t0 + 20).unwrap(), 0);
        assert_eq!(count_social_unread_on_conn(&db.lock_read(), &b, t0 + 20), 0);

        // Unfriend before expiry leaves mail intact with is_friend = false
        db.remove_friend(&a, &b).unwrap();
        let inbox_after_rm = db.list_paw_mail_at(&b, false, t0 + 100).unwrap();
        assert_eq!(inbox_after_rm.items.len(), 1);
        assert!(!inbox_after_rm.items[0].is_friend);

        // At exact expiry, GET hides expired rows on read-only path without taking write lock;
        // hourly sweeper (purge_expired_mail) performs the physical hard delete.
        let inbox_exp = db.list_paw_mail_at(&b, false, t0 + 259_200).unwrap();
        assert_eq!(inbox_exp.items.len(), 0);
        let outbox_exp = db.list_paw_mail_at(&a, true, t0 + 259_200).unwrap();
        assert_eq!(outbox_exp.items.len(), 0);
        let row_count_before: i64 = db.lock_read()
            .query_row("SELECT COUNT(*) FROM paw_mail", [], |r| r.get(0))
            .unwrap();
        assert_eq!(row_count_before, 1);
        assert_eq!(db.purge_expired_mail(t0 + 259_200), 1);
        let row_count_after: i64 = db.lock_read()
            .query_row("SELECT COUNT(*) FROM paw_mail", [], |r| r.get(0))
            .unwrap();
        assert_eq!(row_count_after, 0);
    }

    #[tokio::test]
    async fn social_write_endpoints_rate_limit_and_validate_payloads() {
        let (db, app) = test_app();
        let (a, a_tok) = make_player(&db, "Alice", true);
        let (b, _b_tok) = make_player(&db, "Bob", true);
        make_friends(&db, &a, &b);
        set_points_and_runs(&db, &a, 5_000, 10);
        let url = format!("/api/social/visit/{b}/send");

        for bad in [
            json!({ "message": "   \n\t  " }),
            json!({ "gift_kind": "points", "gift_id": "plant", "gift_points": 10 }),
            json!({ "gift_kind": "points", "gift_points": 0 }),
            json!({ "gift_kind": "points", "gift_points": 676 }),
            json!({ "gift_kind": "item", "gift_id": "plant", "gift_points": 5 }),
            json!({ "gift_kind": "accessory", "gift_id": "traveler_cap" }),
            json!({ "gift_kind": "bogus", "gift_id": "x" }),
        ] {
            let (st, _, _) = req_json(&app, "POST", &url, Some(&a_tok), Some(bad)).await;
            assert_eq!(st, StatusCode::BAD_REQUEST);
        }
        assert_eq!(get_points(&db, &a), 5_000);

        // 7 calls consumed limiter slots above; fill remaining to hit 30, then 31st -> 429
        for _ in 0..23 {
            let (st, _, _) = req_json(&app, "POST", &url, Some(&a_tok), Some(json!({ "message": "hi" }))).await;
            assert_eq!(st, StatusCode::OK);
        }
        let (st_rl, _, _) = req_json(&app, "POST", &url, Some(&a_tok), Some(json!({ "message": "hi" }))).await;
        assert_eq!(st_rl, StatusCode::TOO_MANY_REQUESTS);

        // Fresh player sends after silent unfriend -> 403
        let (c, c_tok) = make_player(&db, "Carol", true);
        make_friends(&db, &c, &b);
        db.remove_friend(&b, &c).unwrap();
        let (st_un, _, _) = req_json(&app, "POST", &url, Some(&c_tok), Some(json!({ "message": "hey" }))).await;
        assert_eq!(st_un, StatusCode::FORBIDDEN);
    }

    #[tokio::test]
    async fn social_mail_delete_is_per_user_hard_deletes_when_both_delete_and_preserves_daily_cap() {
        let (db, app) = test_app();
        let (a, a_tok) = make_player(&db, "Alice", true);
        let (b, b_tok) = make_player(&db, "Bob", true);
        let (_c, c_tok) = make_player(&db, "Carol", true);
        make_friends(&db, &a, &b);
        set_points_and_runs(&db, &a, 2_000, 10);
        set_points_and_runs(&db, &b, 100, 5);
        let day1 = 1_700_000_000 - (1_700_000_000 % 86_400) + 3_600;
        let day2 = day1 + 86_400;
        let day3 = day1 + 2 * 86_400;

        let m1 = db.send_visit_mail_at(&a, &b, &SendMailRequest {
            gift_kind: Some("points".into()), gift_id: None, gift_points: Some(500), message: Some("gift".into()),
        }, day1).unwrap();
        let m2 = db.send_visit_mail_at(&a, &b, &SendMailRequest {
            gift_kind: None, gift_id: None, gift_points: None, message: Some("hello".into()),
        }, day1 + 1).unwrap();

        let mail_count = || -> i64 {
            db.lock_read().query_row("SELECT COUNT(*) FROM paw_mail", [], |r| r.get(0)).unwrap()
        };
        assert_eq!(mail_count(), 2);

        // Stranger cannot delete Alice/Bob's mail
        let (st_c, hdrs_c, _) = req_json(&app, "POST", "/api/social/mail/delete", Some(&c_tok), Some(json!({ "id": m1.mail_id }))).await;
        assert_eq!(st_c, StatusCode::NOT_FOUND);
        assert!(hdrs_c.get(CACHE_CONTROL).and_then(|v| v.to_str().ok()).unwrap_or("").contains("no-store"));

        // Bob deletes m1 -> gone for Bob, still visible in Alice's sent, row still in DB, Bob keeps 600 pts
        let (st_b, _, body_b) = req_json(&app, "POST", "/api/social/mail/delete", Some(&b_tok), Some(json!({ "id": m1.mail_id }))).await;
        assert_eq!(st_b, StatusCode::OK);
        assert_eq!(body_b["ok"], true);
        assert_eq!(db.list_paw_mail_at(&b, false, day1 + 10).unwrap().items.len(), 1);
        assert_eq!(db.list_paw_mail_at(&a, true, day1 + 10).unwrap().items.len(), 2);
        assert_eq!(mail_count(), 2);
        assert_eq!(get_points(&db, &b), 600);
        // Deleting m1 (unread) leaves unread == 1 (m2)
        assert_eq!(count_social_unread_on_conn(&db.lock_read(), &b, day1 + 10), 1);

        // Alice deletes m1 from Sent -> physically hard-deleted because both deleted!
        let (st_a, _, _) = req_json(&app, "POST", "/api/social/mail/delete", Some(&a_tok), Some(json!({ "id": m1.mail_id }))).await;
        assert_eq!(st_a, StatusCode::OK);
        assert_eq!(db.list_paw_mail_at(&a, true, day1 + 10).unwrap().items.len(), 1);
        assert_eq!(mail_count(), 1);

        // Daily 675 cap STILL remembers the 500 pts even though m1 is hard-deleted
        assert_eq!(db.send_visit_mail_at(&a, &b, &SendMailRequest {
            gift_kind: Some("points".into()), gift_id: None, gift_points: Some(200), message: None,
        }, day1 + 20).unwrap_err().0, StatusCode::BAD_REQUEST);
        assert_eq!(db.send_visit_mail_at(&a, &b, &SendMailRequest {
            gift_kind: Some("points".into()), gift_id: None, gift_points: Some(175), message: None,
        }, day1 + 20).unwrap().points_remaining_today, 0);

        // Deleting m2 (unread) drops Bob's unread count accordingly (only the new 175-pt gift remains unread)
        db.delete_paw_mail_at(&b, m2.mail_id, day1 + 30).unwrap();
        assert_eq!(count_social_unread_on_conn(&db.lock_read(), &b, day1 + 30), 1);

        // Next UTC day resets cap; purge on day3 prunes day1 ledger row
        assert_eq!(db.get_visit_house_at(&a, &b, day2).unwrap().points_remaining_today, 675);
        db.purge_expired_mail(day3);
        let ledger_day1: i64 = db.lock_read()
            .query_row("SELECT COUNT(*) FROM point_gift_ledger WHERE utc_day = ?1", params![day1 / 86_400], |r| r.get(0))
            .unwrap();
        assert_eq!(ledger_day1, 0);
    }

    #[tokio::test]
    async fn social_security_blocks_oversized_bodies_csrf_forms_sqli_and_bidi_chars() {
        let (db, app) = test_app();
        let (a, a_tok) = make_player(&db, "Alice", true);
        let (b, b_tok) = make_player(&db, "Bob", true);
        make_friends(&db, &a, &b);
        set_points_and_runs(&db, &a, 1_000, 10);
        let send_url = format!("/api/social/visit/{b}/send");

        // 1. Oversized body (> 4 KB) -> 413 with nosniff + no-store
        let huge = json!({ "message": "a".repeat(10_000) });
        let (st_big, hdrs_big, _) = req_json(&app, "POST", &send_url, Some(&a_tok), Some(huge)).await;
        assert_eq!(st_big, StatusCode::PAYLOAD_TOO_LARGE);
        assert_eq!(hdrs_big.get("x-content-type-options").and_then(|v| v.to_str().ok()), Some("nosniff"));
        assert!(hdrs_big.get(CACHE_CONTROL).and_then(|v| v.to_str().ok()).unwrap_or("").contains("no-store"));

        // 2. Negative gift_points -> 422 with nosniff + no-store, balance unchanged
        let (st_neg, hdrs_neg, _) = req_json(&app, "POST", &send_url, Some(&a_tok), Some(json!({ "gift_kind": "points", "gift_points": -100 }))).await;
        assert_eq!(st_neg, StatusCode::UNPROCESSABLE_ENTITY);
        assert_eq!(hdrs_neg.get("x-content-type-options").and_then(|v| v.to_str().ok()), Some("nosniff"));
        assert!(hdrs_neg.get(CACHE_CONTROL).and_then(|v| v.to_str().ok()).unwrap_or("").contains("no-store"));
        assert_eq!(get_points(&db, &a), 1_000);

        // 3. Form-encoded POST (CSRF vector) -> 415 Unsupported Media Type
        let form_req = Request::builder()
            .method("POST")
            .uri(&send_url)
            .header("cookie", format!("neko_session={a_tok}"))
            .header("content-type", "application/x-www-form-urlencoded")
            .body(Body::from("message=csrf"))
            .unwrap();
        let form_res = app.clone().oneshot(form_req).await.unwrap();
        assert_eq!(form_res.status(), StatusCode::UNSUPPORTED_MEDIA_TYPE);

        // 4. Invisible/BiDi-only message is stripped to empty and rejected (400)
        let (st_inv, _, _) = req_json(&app, "POST", &send_url, Some(&a_tok), Some(json!({ "message": "\u{200b}\u{202e}\u{feff}\u{0000}   " }))).await;
        assert_eq!(st_inv, StatusCode::BAD_REQUEST);

        // 5. SQLi + XSS + BiDi payload is treated strictly as inert text (no SQL drop, BiDi stripped)
        let payload = "\u{202e}'; DROP TABLE paw_mail; -- <script>alert(1)</script>\u{200b}";
        let (st_ok, hdrs_ok, _) = req_json(&app, "POST", &send_url, Some(&a_tok), Some(json!({ "message": payload }))).await;
        assert_eq!(st_ok, StatusCode::OK);
        assert_eq!(hdrs_ok.get("x-content-type-options").and_then(|v| v.to_str().ok()), Some("nosniff"));

        let (st_m, _, inbox) = req_json(&app, "GET", "/api/social/mail?box=inbox", Some(&b_tok), None).await;
        assert_eq!(st_m, StatusCode::OK);
        assert_eq!(inbox["items"][0]["message"], "'; DROP TABLE paw_mail; -- <script>alert(1)</script>");

        // 6. SQLi in player_id / gift_id / search q are safely parameterized
        assert_eq!(req_json(&app, "POST", "/api/social/friends/request", Some(&a_tok), Some(json!({ "player_id": "' OR '1'='1" }))).await.0, StatusCode::NOT_FOUND);
        assert_eq!(req_json(&app, "POST", &send_url, Some(&a_tok), Some(json!({ "gift_kind": "item", "gift_id": "' OR '1'='1" }))).await.0, StatusCode::BAD_REQUEST);
        let (st_sq, _, sq_body) = req_json(&app, "GET", "/api/social/players?q=%27%20OR%201%3D1--", Some(&a_tok), None).await;
        assert_eq!(st_sq, StatusCode::OK);
        assert_eq!(sq_body["players"].as_array().unwrap().len(), 0);
        // Control-char-only search acts like empty default search (not whitespace LIKE)
        let (c, _) = make_player(&db, "Carol", true);
        let list = db.list_social_players(&a, Some("\x07   \x07")).unwrap();
        assert_eq!(list.len(), 1);
        assert_eq!(list[0].player_id, c);
        // Table still exists with 1 row
        let cnt: i64 = db.lock_read().query_row("SELECT COUNT(*) FROM paw_mail", [], |r| r.get(0)).unwrap();
        assert_eq!(cnt, 1);
    }

    #[tokio::test]
    async fn social_ip_rate_limits_and_friend_caps() {
        let (db, app) = test_app();
        // Unauthenticated GETs still hit social_read_limiter (120/min) before SQLite
        for i in 0..=SOCIAL_READ_MAX_PER_MIN {
            let (st, hdrs, _) = req_json(&app, "GET", "/api/social/overview", None, None).await;
            if i < SOCIAL_READ_MAX_PER_MIN {
                assert_eq!(st, StatusCode::UNAUTHORIZED);
            } else {
                assert_eq!(st, StatusCode::TOO_MANY_REQUESTS);
                assert!(hdrs.get(CACHE_CONTROL).and_then(|v| v.to_str().ok()).unwrap_or("").contains("no-store"));
            }
        }
        assert_eq!(player_count(&db), 0);

        // Friend cap (200) and incoming pending cap (200)
        let (me, _) = make_player(&db, "Popular", true);
        let (other, _) = make_player(&db, "Extra", true);
        {
            let conn = db.lock_write();
            for i in 0..MAX_FRIENDS {
                let fid = format!("f-{i:03}");
                conn.execute(
                    "INSERT INTO players (id, sync_hash, nickname, created_at) VALUES (?1, ?2, ?3, 100)",
                    params![fid, format!("h-{i:03}"), format!("F{i}")],
                )
                .unwrap();
                let (pa, pb) = canonical_pair(&me, &fid);
                conn.execute(
                    "INSERT INTO friendships (player_a, player_b, requester_id, status, created_at, updated_at)
                     VALUES (?1, ?2, ?3, 'accepted', 100, 100)",
                    params![pa, pb, me],
                )
                .unwrap();
            }
        }
        assert_eq!(db.request_friend(&me, &other, 200).unwrap_err(), (StatusCode::BAD_REQUEST, "friend list is full"));

        // Incoming pending cap on target
        let (target, _) = make_player(&db, "InboxFull", true);
        let (sender, _) = make_player(&db, "LateSender", true);
        {
            let conn = db.lock_write();
            for i in 0..MAX_PENDING_REQUESTS {
                let sid = format!("p-{i:03}");
                conn.execute(
                    "INSERT INTO players (id, sync_hash, nickname, created_at) VALUES (?1, ?2, ?3, 100)",
                    params![sid, format!("ph-{i:03}"), format!("P{i}")],
                )
                .unwrap();
                let (pa, pb) = canonical_pair(&sid, &target);
                conn.execute(
                    "INSERT INTO friendships (player_a, player_b, requester_id, status, created_at, updated_at)
                     VALUES (?1, ?2, ?3, 'pending', 100, 100)",
                    params![pa, pb, sid],
                )
                .unwrap();
            }
        }
        assert_eq!(
            db.request_friend(&sender, &target, 200).unwrap_err(),
            (StatusCode::BAD_REQUEST, "player has too many pending friend requests")
        );

        // Per-recipient incoming daily point-gift cap blocks N-burner farming across distinct senders
        let (whale, _) = make_player(&db, "Whale", true);
        let day = 1_700_000_000i64;
        for idx in 0..3 {
            let (burner, _) = make_player(&db, &format!("Burn{idx}"), true);
            {
                let conn = db.lock_write();
                conn.execute(
                    "UPDATE players SET points = 1000, total_runs = 5 WHERE id = ?1",
                    params![burner],
                )
                .unwrap();
            }
            db.request_friend(&burner, &whale, day).unwrap();
            db.accept_friend(&whale, &burner, day).unwrap();
            let req = SendMailRequest {
                message: None,
                gift_kind: Some("points".into()),
                gift_id: None,
                gift_points: Some(GIFT_POINTS_DAILY_LIMIT),
            };
            let res = db.send_visit_mail_at(&burner, &whale, &req, day);
            if idx < 2 {
                assert!(res.is_ok(), "first two distinct senders up to 2x cap should succeed");
            } else {
                assert_eq!(
                    res.unwrap_err(),
                    (StatusCode::BAD_REQUEST, "friend has reached their daily incoming gift limit")
                );
            }
        }
    }
}
