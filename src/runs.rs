use std::collections::{HashMap, HashSet, VecDeque};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use axum::extract::State;
use axum::http::{Extensions, HeaderMap, StatusCode};
use axum::response::{IntoResponse, Response};
use axum::Json;
use rand::RngCore;
use serde::{Deserialize, Serialize};

use crate::catalog;
use crate::db::{self};
use crate::profile::{self, ApiError};
use crate::quotes::{self, QuoteDef, QuoteMeta};
use crate::words;
use crate::AppState;

const RUN_TTL: Duration = Duration::from_secs(2 * 60 * 60);
const MAX_ACTIVE_RUNS: usize = 2_000;
const ELAPSED_GRACE_MS: u64 = 2_500;
const MAX_EXTRA_CHARS: usize = 10;
const MAX_NET_WPM: u32 = 350;
const MAX_RAW_WPM: u32 = 700;
const INFINITE_SPEED_INITIAL_WORDS: usize = 120;
const INFINITE_SPEED_EXTEND_WORDS: usize = 80;
const MAX_INFINITE_WORDS: usize = 10_000;
const INFINITE_MIN_LEADERBOARD_MS: u64 = 15_000;
const SOULS_LIKE_MIN_WPM: u32 = 20;
const MAX_INFINITE_ELAPSED_MS: u64 = 2 * 60 * 60 * 1000;
pub(crate) const STREAK_STEP_WORDS: u32 = 10;
pub(crate) const STREAK_MAX_TENTHS: u32 = 20; // 2.0x cap at 100 flawless words
pub(crate) const LAP_CHARS: f64 = 150.0;

fn is_false(v: &bool) -> bool {
    !*v
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
pub struct QuoteRange {
    pub start_word: usize,
    pub quote: QuoteMeta,
}

struct RunRecord {
    words: Vec<String>,
    duration_secs: u16,
    infinite: bool,
    souls_like: bool,
    story_chapter: Option<u8>,
    train_pairs: Option<Vec<String>>,
    player_id: Option<String>,
    quote: Option<QuoteMeta>,
    last_quote_id: Option<u32>,
    created_at: Instant,
}

struct RunMap {
    map: HashMap<String, RunRecord>,
    order: VecDeque<(String, Instant)>,
}

// ponytail: global Mutex<RunMap> for in-memory solo runs; replace with SQLite only if multi-instance
pub struct RunStore {
    word_pool: Vec<&'static str>,
    quote_pool: Vec<QuoteDef>,
    runs: Mutex<RunMap>,
    max_entries: usize,
    ttl: Duration,
}

impl RunStore {
    pub fn new() -> Self {
        Self::with_limits(MAX_ACTIVE_RUNS, RUN_TTL)
    }

    fn with_limits(max_entries: usize, ttl: Duration) -> Self {
        Self {
            word_pool: words::load_words(),
            quote_pool: quotes::load_quotes(),
            runs: Mutex::new(RunMap {
                map: HashMap::new(),
                order: VecDeque::new(),
            }),
            max_entries,
            ttl,
        }
    }

    #[allow(clippy::too_many_arguments)]
    fn insert_run(
        &self,
        words: Vec<String>,
        duration_secs: u16,
        infinite: bool,
        souls_like: bool,
        story_chapter: Option<u8>,
        train_pairs: Option<Vec<String>>,
        player_id: Option<String>,
        quote: Option<QuoteMeta>,
        last_quote_id: Option<u32>,
        now: Instant,
    ) -> String {
        let mut id_bytes = [0u8; 16];
        rand::thread_rng().fill_bytes(&mut id_bytes);
        let run_id = db::hex_lower(&id_bytes);

        let mut guard = self.runs.lock().unwrap_or_else(|e| e.into_inner());
        evict_stale_and_overflow(&mut guard, now, self.ttl, self.max_entries);
        guard.map.insert(
            run_id.clone(),
            RunRecord {
                words,
                duration_secs,
                infinite,
                souls_like,
                story_chapter,
                train_pairs,
                player_id,
                quote,
                last_quote_id,
                created_at: now,
            },
        );
        guard.order.push_back((run_id.clone(), now));
        run_id
    }

    pub fn create_run(&self, duration_secs: u16, now: Instant) -> Result<(String, Vec<String>), &'static str> {
        let count = words::batch_size(duration_secs).ok_or("duration_secs must be 30 or 60")?;
        let mut rng = rand::thread_rng();
        let batch = words::generate_batch(&self.word_pool, count, &mut rng);
        let run_id = self.insert_run(batch.clone(), duration_secs, false, false, None, None, None, None, None, now);
        Ok((run_id, batch))
    }

    pub fn create_infinite_speed_run(&self, now: Instant) -> (String, Vec<String>) {
        let mut rng = rand::thread_rng();
        let batch = words::generate_batch(&self.word_pool, INFINITE_SPEED_INITIAL_WORDS, &mut rng);
        let run_id = self.insert_run(batch.clone(), 0, true, false, None, None, None, None, None, now);
        (run_id, batch)
    }

    pub fn create_souls_like_run(&self, now: Instant) -> (String, Vec<String>) {
        let mut rng = rand::thread_rng();
        let batch = words::generate_batch(&self.word_pool, INFINITE_SPEED_INITIAL_WORDS, &mut rng);
        let run_id = self.insert_run(batch.clone(), 0, true, true, None, None, None, None, None, now);
        (run_id, batch)
    }

    pub fn create_train_run(
        &self,
        target_pairs: Vec<String>,
        word_count: usize,
        now: Instant,
    ) -> (String, Vec<String>) {
        let mut rng = rand::thread_rng();
        let batch = words::generate_train_batch(&self.word_pool, &target_pairs, word_count, &mut rng);
        let run_id = self.insert_run(
            batch.clone(),
            0,
            false,
            false,
            None,
            Some(target_pairs),
            None,
            None,
            None,
            now,
        );
        (run_id, batch)
    }

    pub fn create_story_run(
        &self,
        chapter_id: u8,
        passage: &str,
        player_id: Option<String>,
        now: Instant,
    ) -> (String, Vec<String>) {
        let batch: Vec<String> = passage.split_whitespace().map(str::to_string).collect();
        let run_id = self.insert_run(batch.clone(), 0, false, false, Some(chapter_id), None, player_id, None, None, now);
        (run_id, batch)
    }

    pub fn create_quote_run(
        &self,
        length: &str,
        exclude_id: Option<u32>,
        now: Instant,
    ) -> Result<(String, Vec<String>, QuoteMeta), &'static str> {
        let mut rng = rand::thread_rng();
        let quote = quotes::pick_quote(&self.quote_pool, length, exclude_id, &mut rng)?;
        let batch: Vec<String> = quote.text.split_whitespace().map(str::to_string).collect();
        let meta = quote.meta();
        let run_id = self.insert_run(
            batch.clone(),
            0,
            false,
            false,
            None,
            None,
            None,
            Some(meta.clone()),
            Some(quote.id),
            now,
        );
        Ok((run_id, batch, meta))
    }

    pub fn create_infinite_quote_run(
        &self,
        exclude_id: Option<u32>,
        now: Instant,
    ) -> Result<(String, Vec<String>, Vec<QuoteRange>), &'static str> {
        let mut rng = rand::thread_rng();
        let q1 = quotes::pick_quote(&self.quote_pool, "all", exclude_id, &mut rng)?;
        let q2 = quotes::pick_quote(&self.quote_pool, "all", Some(q1.id), &mut rng)?;
        let w1: Vec<String> = q1.text.split_whitespace().map(str::to_string).collect();
        let w2: Vec<String> = q2.text.split_whitespace().map(str::to_string).collect();
        let ranges = vec![
            QuoteRange { start_word: 0, quote: q1.meta() },
            QuoteRange { start_word: w1.len(), quote: q2.meta() },
        ];
        let mut batch = Vec::with_capacity(w1.len() + w2.len());
        batch.extend(w1);
        batch.extend(w2);
        let run_id = self.insert_run(
            batch.clone(),
            0,
            true,
            false,
            None,
            None,
            None,
            Some(q1.meta()),
            Some(q2.id),
            now,
        );
        Ok((run_id, batch, ranges))
    }

    pub fn extend_run(
        &self,
        run_id: &str,
        now: Instant,
    ) -> Result<(Vec<String>, Option<QuoteRange>), (StatusCode, &'static str)> {
        let mut guard = self.runs.lock().unwrap_or_else(|e| e.into_inner());
        let Some(record) = guard.map.get_mut(run_id) else {
            return Err((StatusCode::NOT_FOUND, "run not found or expired"));
        };
        if now.saturating_duration_since(record.created_at) > self.ttl {
            guard.map.remove(run_id);
            return Err((StatusCode::NOT_FOUND, "run not found or expired"));
        }
        if !record.infinite {
            return Err((StatusCode::BAD_REQUEST, "run is not infinite"));
        }
        if record.words.len() >= MAX_INFINITE_WORDS {
            return Err((StatusCode::BAD_REQUEST, "infinite run word limit reached"));
        }

        let mut rng = rand::thread_rng();
        if record.quote.is_some() {
            let next_q = quotes::pick_quote(&self.quote_pool, "all", record.last_quote_id, &mut rng)
                .map_err(|msg| (StatusCode::INTERNAL_SERVER_ERROR, msg))?;
            let more: Vec<String> = next_q.text.split_whitespace().map(str::to_string).collect();
            let start_word = record.words.len();
            let range = QuoteRange { start_word, quote: next_q.meta() };
            record.words.extend(more.iter().cloned());
            record.last_quote_id = Some(next_q.id);
            Ok((more, Some(range)))
        } else {
            let remaining_cap = MAX_INFINITE_WORDS - record.words.len();
            let count = INFINITE_SPEED_EXTEND_WORDS.min(remaining_cap);
            let mut more = words::generate_batch(&self.word_pool, count, &mut rng);
            if let (Some(prev), Some(first)) = (record.words.last(), more.first_mut()) {
                if prev == first {
                    let replacement = self.word_pool.iter().find(|&&w| w != prev.as_str()).copied().unwrap_or("cat");
                    *first = replacement.to_string();
                }
            }
            record.words.extend(more.iter().cloned());
            Ok((more, None))
        }
    }

    fn take_run(&self, run_id: &str, now: Instant) -> Option<RunRecord> {
        let mut guard = self.runs.lock().unwrap_or_else(|e| e.into_inner());
        let record = guard.map.remove(run_id)?;
        if now.saturating_duration_since(record.created_at) > self.ttl {
            return None;
        }
        Some(record)
    }

    #[cfg(test)]
    pub(crate) fn backdate_run(&self, run_id: &str, age: Duration) {
        let mut guard = self.runs.lock().unwrap_or_else(|e| e.into_inner());
        if let Some(rec) = guard.map.get_mut(run_id) {
            if let Some(earlier) = rec.created_at.checked_sub(age) {
                rec.created_at = earlier;
            }
        }
    }
}

fn evict_stale_and_overflow(guard: &mut RunMap, now: Instant, ttl: Duration, max_entries: usize) {
    // Only sweep when approaching capacity; pops stale/completed entries lazily from VecDeque
    if guard.map.len() < max_entries && guard.order.len() < max_entries.saturating_mul(2) {
        return;
    }
    while let Some((front_id, inserted_at)) = guard.order.front() {
        let expired = now.saturating_duration_since(*inserted_at) > ttl;
        let missing = !guard.map.contains_key(front_id);
        let over_cap = guard.map.len() >= max_entries;
        if expired || missing || over_cap {
            if let Some((id, _)) = guard.order.pop_front() {
                guard.map.remove(&id);
            }
        } else {
            break;
        }
    }
    // Compact interior tombstones when a long-lived unfinished run pins order.front().
    if guard.order.len() >= max_entries.saturating_mul(2) {
        let map = &guard.map;
        guard
            .order
            .retain(|(id, ts)| now.saturating_duration_since(*ts) <= ttl && map.contains_key(id));
    }
}

#[derive(Serialize)]
struct StartRunBody<'a> {
    run_id: String,
    duration_secs: u16,
    #[serde(default, skip_serializing_if = "is_false")]
    infinite: bool,
    #[serde(default, skip_serializing_if = "is_false")]
    souls_like: bool,
    #[serde(default, skip_serializing_if = "is_false")]
    train_mode: bool,
    #[serde(default, skip_serializing_if = "is_false")]
    train_calibration: bool,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    train_pairs: Vec<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    story_chapter: Option<u8>,
    #[serde(skip_serializing_if = "Option::is_none")]
    quote: Option<QuoteMeta>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    quote_ranges: Vec<QuoteRange>,
    words: &'a [String],
}

#[derive(Deserialize)]
pub struct ExtendRunRequest {
    run_id: String,
}

#[derive(Serialize, Deserialize)]
pub struct ExtendRunResponse {
    pub words: Vec<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub quote_range: Option<QuoteRange>,
}

#[derive(Serialize)]
pub struct HealthResponse {
    status: &'static str,
}

#[derive(Deserialize)]
pub struct StartRunRequest {
    #[serde(default)]
    duration_secs: u16,
    #[serde(default)]
    infinite: bool,
    #[serde(default)]
    souls_like: bool,
    #[serde(default)]
    train_mode: bool,
    #[serde(default)]
    train_pairs: Option<Vec<String>>,
    #[serde(default)]
    train_words: Option<u16>,
    #[serde(default)]
    story_chapter: Option<u8>,
    #[serde(default)]
    quote_length: Option<String>,
    #[serde(default)]
    exclude_quote_id: Option<u32>,
}

#[cfg(test)]
#[derive(Serialize, Deserialize)]
pub struct StartRunResponse {
    pub run_id: String,
    pub duration_secs: u16,
    #[serde(default)]
    pub infinite: bool,
    #[serde(default)]
    pub souls_like: bool,
    #[serde(default)]
    pub train_mode: bool,
    #[serde(default)]
    pub train_calibration: bool,
    #[serde(default)]
    pub train_pairs: Vec<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub story_chapter: Option<u8>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub quote: Option<QuoteMeta>,
    #[serde(default)]
    pub quote_ranges: Vec<QuoteRange>,
    pub words: Vec<String>,
}

#[derive(Deserialize, Serialize, Clone, Copy)]
pub struct Keystrokes {
    pub correct: u32,
    pub incorrect: u32,
}

#[derive(Deserialize)]
pub struct FinishRunRequest {
    pub run_id: String,
    pub completed_words: Vec<String>,
    pub current_word: String,
    pub elapsed_ms: u64,
    pub keystrokes: Keystrokes,
    #[serde(default)]
    pub dirty_words: Vec<u32>,
    #[serde(default)]
    pub pair_stats: db::PairStatsMap,
}

#[derive(Serialize, Deserialize, Debug, PartialEq)]
pub struct CharStats {
    pub correct: u32,
    pub incorrect: u32,
    pub extra: u32,
    pub missed: u32,
}

#[derive(Serialize, Deserialize, Debug, PartialEq)]
pub struct StoryFinishSummary {
    pub chapter_id: u8,
    pub cleared: bool,
    pub first_clear: bool,
    pub stars: u8,
    pub bonus_points: u32,
    pub unlocked_accessory: Option<String>,
    pub next_chapter_id: Option<u8>,
}

#[derive(Serialize, Deserialize, Debug, PartialEq)]
pub struct FinishRunResponse {
    pub net_wpm: u32,
    pub raw_wpm: u32,
    pub accuracy: f64,
    pub chars: CharStats,
    pub laps: f64,
    pub points_preview: u32,
    #[serde(default)]
    pub streak_bonus_points: u32,
    #[serde(default)]
    pub max_streak_words: u32,
    #[serde(default)]
    pub points_awarded: u32,
    #[serde(default)]
    pub house_bonus_pct: u32,
    #[serde(default)]
    pub house_bonus_points: u32,
    #[serde(default)]
    pub daily_bonus_points: u32,
    #[serde(default)]
    pub streak_days: u32,
    #[serde(default)]
    pub total_points: u32,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub story: Option<StoryFinishSummary>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub quote: Option<QuoteMeta>,
    #[serde(default = "default_true")]
    pub counted_for_leaderboard: bool,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub pair_summary: Vec<db::PairDrillSummary>,
}

fn default_true() -> bool {
    true
}

pub async fn health() -> Json<HealthResponse> {
    Json(HealthResponse { status: "ok" })
}

pub async fn start_run(
    State(state): State<AppState>,
    extensions: Extensions,
    headers: HeaderMap,
    Json(req): Json<StartRunRequest>,
) -> Result<Response, Response> {
    let now = Instant::now();
    let ip = profile::client_ip_from_ext(&headers, &extensions);
    if let Err(retry) = state.runs_limiter.check_and_record_with_retry(&ip, now) {
        return Err(profile::too_many_requests(retry, "too many typing tests started — slow down"));
    }

    if req.train_mode {
        let word_count = match req.train_words.unwrap_or(25) {
            25 => 25usize,
            50 => 50usize,
            _ => {
                return Err(profile::api_err(
                    StatusCode::BAD_REQUEST,
                    "train_words must be 25 or 50",
                )
                .into_response())
            }
        };
        let mut custom_pairs: Vec<String> = Vec::new();
        if let Some(ref raw_pairs) = req.train_pairs {
            for raw in raw_pairs {
                let p = raw.trim().to_ascii_lowercase();
                if words::is_valid_pair(&p) && !custom_pairs.contains(&p) {
                    custom_pairs.push(p);
                    if custom_pairs.len() >= 8 {
                        break;
                    }
                }
            }
        }
        let (target_pairs, is_calibration) = if !custom_pairs.is_empty() {
            (custom_pairs, false)
        } else if let Some(tok) = profile::extract_session_token(&headers) {
            state
                .db
                .run(move |db| match db.resolve_session(&tok) {
                    Some(pid) => db.pick_auto_train_pairs(&pid, 6),
                    None => (
                        words::CALIBRATION_PAIRS.iter().map(|s| (*s).to_string()).collect(),
                        true,
                    ),
                })
                .await
        } else {
            (
                words::CALIBRATION_PAIRS.iter().map(|s| (*s).to_string()).collect(),
                true,
            )
        };
        let (run_id, words) = state
            .runs
            .create_train_run(target_pairs.clone(), word_count, now);
        return Ok(profile::with_optional_cookie(
            StartRunBody {
                run_id,
                duration_secs: 0,
                infinite: false,
                souls_like: false,
                train_mode: true,
                train_calibration: is_calibration,
                train_pairs: target_pairs,
                story_chapter: None,
                quote: None,
                quote_ranges: Vec::new(),
                words: &words,
            },
            None,
        ));
    }

    if let Some(ch_id) = req.story_chapter {
        let chapter = catalog::find_story_chapter(ch_id)
            .ok_or_else(|| profile::api_err(StatusCode::BAD_REQUEST, "unknown story chapter").into_response())?;
        let tok = profile::extract_session_token(&headers);
        let owner_pid = match tok {
            Some(t) => state
                .db
                .run(move |db| {
                    let Some(pid) = db.resolve_session(&t) else {
                        return if ch_id > 1 { Err(false) } else { Ok(None) };
                    };
                    if db.is_chapter_unlocked(&pid, ch_id) {
                        Ok(Some(pid))
                    } else {
                        Err(false)
                    }
                })
                .await
                .map_err(|_| {
                    profile::api_err(
                        StatusCode::BAD_REQUEST,
                        "complete the previous chapter to unlock this one",
                    )
                    .into_response()
                })?,
            None => {
                if ch_id > 1 {
                    return Err(profile::api_err(
                        StatusCode::BAD_REQUEST,
                        "complete the previous chapter to unlock this one",
                    )
                    .into_response());
                }
                None
            }
        };
        let (run_id, words) = state
            .runs
            .create_story_run(ch_id, chapter.passage, owner_pid, now);
        return Ok(profile::with_optional_cookie(
            StartRunBody {
                run_id,
                duration_secs: 0,
                infinite: false,
                souls_like: false,
                train_mode: false,
                train_calibration: false,
                train_pairs: Vec::new(),
                story_chapter: Some(ch_id),
                quote: None,
                quote_ranges: Vec::new(),
                words: &words,
            },
            None,
        ));
    }

    if req.souls_like {
        let (run_id, words) = state.runs.create_souls_like_run(now);
        return Ok(profile::with_optional_cookie(
            StartRunBody {
                run_id,
                duration_secs: 0,
                infinite: true,
                souls_like: true,
                train_mode: false,
                train_calibration: false,
                train_pairs: Vec::new(),
                story_chapter: None,
                quote: None,
                quote_ranges: Vec::new(),
                words: &words,
            },
            None,
        ));
    }

    if let Some(ref qlen) = req.quote_length {
        if req.infinite || qlen == "infinite" {
            let (run_id, words, quote_ranges) = state
                .runs
                .create_infinite_quote_run(req.exclude_quote_id, now)
                .map_err(|msg| profile::api_err(StatusCode::BAD_REQUEST, msg).into_response())?;
            let first_quote = quote_ranges.first().map(|r| r.quote.clone());
            return Ok(profile::with_optional_cookie(
                StartRunBody {
                    run_id,
                    duration_secs: 0,
                    infinite: true,
                    souls_like: false,
                    train_mode: false,
                    train_calibration: false,
                    train_pairs: Vec::new(),
                    story_chapter: None,
                    quote: first_quote,
                    quote_ranges,
                    words: &words,
                },
                None,
            ));
        }
        let (run_id, words, quote) = state
            .runs
            .create_quote_run(qlen, req.exclude_quote_id, now)
            .map_err(|msg| profile::api_err(StatusCode::BAD_REQUEST, msg).into_response())?;
        return Ok(profile::with_optional_cookie(
            StartRunBody {
                run_id,
                duration_secs: 0,
                infinite: false,
                souls_like: false,
                train_mode: false,
                train_calibration: false,
                train_pairs: Vec::new(),
                story_chapter: None,
                quote: Some(quote),
                quote_ranges: Vec::new(),
                words: &words,
            },
            None,
        ));
    }

    if req.infinite {
        let (run_id, words) = state.runs.create_infinite_speed_run(now);
        return Ok(profile::with_optional_cookie(
            StartRunBody {
                run_id,
                duration_secs: 0,
                infinite: true,
                souls_like: false,
                train_mode: false,
                train_calibration: false,
                train_pairs: Vec::new(),
                story_chapter: None,
                quote: None,
                quote_ranges: Vec::new(),
                words: &words,
            },
            None,
        ));
    }

    let (run_id, words) = state
        .runs
        .create_run(req.duration_secs, now)
        .map_err(|msg| profile::api_err(StatusCode::BAD_REQUEST, msg).into_response())?;
    Ok(profile::with_optional_cookie(
        StartRunBody {
            run_id,
            duration_secs: req.duration_secs,
            infinite: false,
            souls_like: false,
            train_mode: false,
            train_calibration: false,
            train_pairs: Vec::new(),
            story_chapter: None,
            quote: None,
            quote_ranges: Vec::new(),
            words: &words,
        },
        None,
    ))
}

pub async fn extend_run(
    State(state): State<AppState>,
    Json(req): Json<ExtendRunRequest>,
) -> Result<Response, (StatusCode, Json<ApiError>)> {
    let (words, quote_range) = state
        .runs
        .extend_run(&req.run_id, Instant::now())
        .map_err(|(status, msg)| profile::api_err(status, msg))?;
    Ok(profile::with_optional_cookie(
        ExtendRunResponse { words, quote_range },
        None,
    ))
}

pub async fn finish_run(
    State(state): State<AppState>,
    extensions: Extensions,
    headers: HeaderMap,
    Json(req): Json<FinishRunRequest>,
) -> Result<Response, (StatusCode, Json<ApiError>)> {
    let now = Instant::now();
    let record = state
        .runs
        .take_run(&req.run_id, now)
        .ok_or_else(|| profile::api_err(StatusCode::NOT_FOUND, "run not found or expired"))?;
    let server_elapsed_ms = now.saturating_duration_since(record.created_at).as_millis() as u64;
    if req.elapsed_ms > server_elapsed_ms.saturating_add(ELAPSED_GRACE_MS) {
        return Err(profile::api_err(
            StatusCode::BAD_REQUEST,
            "elapsed_ms exceeds server elapsed time",
        ));
    }
    let is_train = record.train_pairs.is_some();
    let mut scored = score_run_full(
        &record.words,
        record.duration_secs,
        record.infinite,
        record.souls_like,
        true,
        &req,
    )
    .map_err(|msg| profile::api_err(StatusCode::BAD_REQUEST, msg))?;

    let run_mode: Option<&'static str> = if is_train {
        Some("train")
    } else if record.story_chapter.is_some() {
        Some("story")
    } else if record.souls_like {
        Some("souls_like")
    } else if record.infinite && record.quote.is_some() {
        Some("quote_infinite")
    } else if record.infinite {
        Some("infinite")
    } else if record.quote.is_some() {
        Some("quote")
    } else {
        None
    };

    let mut duration_secs = record.duration_secs;
    let story_chapter = record.story_chapter;
    let expected_owner = record.player_id;
    let all_done = req.completed_words.len() == record.words.len();
    let counts_for_stats = if is_train {
        false
    } else if record.souls_like {
        let perfect_clean = scored.chars.incorrect == 0
            && scored.chars.extra == 0
            && scored.chars.missed == 0
            && req.keystrokes.incorrect == 0
            && req.dirty_words.is_empty();
        let qualified = perfect_clean
            && req.elapsed_ms >= INFINITE_MIN_LEADERBOARD_MS
            && scored.net_wpm >= SOULS_LIKE_MIN_WPM;
        if qualified {
            duration_secs = (req.elapsed_ms / 1000).clamp(15, u64::from(u16::MAX)) as u16;
            true
        } else {
            scored.points_preview = 0;
            scored.streak_bonus_points = 0;
            false
        }
    } else {
        !record.infinite || req.elapsed_ms >= INFINITE_MIN_LEADERBOARD_MS
    };
    scored.quote = if record.infinite { None } else { record.quote };
    scored.counted_for_leaderboard = counts_for_stats;
    if let Some(ref train_pairs) = record.train_pairs {
        scored.pair_summary = db::summarize_drill_pairs(train_pairs, &req.pair_stats);
    }

    let pair_stats = req.pair_stats;
    let ip = profile::client_ip_from_ext(&headers, &extensions);
    let guest_limiter = Arc::clone(&state.guest_limiter);
    let (scored, cookie) = state
        .db
        .run(move |db| {
            let (pid, cookie) = profile::ensure_player_limited(db, &headers, &guest_limiter, &ip)?;
            if let Some(ref owner) = expected_owner {
                if owner != &pid {
                    return Err(profile::api_err(
                        StatusCode::FORBIDDEN,
                        "run belongs to another player",
                    ));
                }
            }
            if !pair_stats.is_empty() {
                let _ = db.merge_pair_stats(&pid, &pair_stats);
            }
            if let Ok(outcome) = db.credit_run_reward_ex(
                &pid,
                scored.points_preview,
                db::RunLogInput {
                    source: "solo",
                    mode: run_mode,
                    duration_secs,
                    net_wpm: scored.net_wpm,
                    raw_wpm: scored.raw_wpm,
                    accuracy: scored.accuracy,
                    laps: scored.laps,
                    cat_id: None,
                },
                db::utc_days_now(),
                counts_for_stats,
            ) {
                scored.points_awarded = outcome.points_awarded;
                scored.house_bonus_pct = outcome.house_bonus_pct;
                scored.house_bonus_points = outcome.house_bonus_points;
                scored.daily_bonus_points = outcome.daily_bonus_points;
                scored.streak_days = outcome.streak_days;
                scored.total_points = outcome.total_points;
            }

            if let Some(ch_id) = story_chapter {
                if !db.is_chapter_unlocked(&pid, ch_id) {
                    return Err(profile::api_err(
                        StatusCode::BAD_REQUEST,
                        "complete the previous chapter to unlock this one",
                    ));
                }
                if let Some(chapter) = catalog::find_story_chapter(ch_id) {
                    let stars: u8 = if !all_done || scored.accuracy < 75.0 || scored.net_wpm == 0 {
                        0
                    } else if scored.net_wpm >= chapter.star3_wpm
                        && scored.accuracy >= chapter.star3_acc
                    {
                        3
                    } else if scored.net_wpm >= chapter.star2_wpm
                        && scored.accuracy >= chapter.star2_acc
                    {
                        2
                    } else {
                        1
                    };
                    let next_chapter_id = catalog::find_story_chapter(ch_id + 1).map(|c| c.id);

                    if stars >= 1 {
                        if let Ok(clear) = db.record_story_clear(
                            &pid,
                            ch_id,
                            stars,
                            scored.net_wpm,
                            chapter.first_clear_bonus,
                            chapter.reward_accessory,
                        ) {
                            scored.points_awarded =
                                scored.points_awarded.saturating_add(clear.bonus_points);
                            scored.total_points = clear.total_points;
                            scored.story = Some(StoryFinishSummary {
                                chapter_id: ch_id,
                                cleared: true,
                                first_clear: clear.first_clear,
                                stars,
                                bonus_points: clear.bonus_points,
                                unlocked_accessory: clear.unlocked_accessory.map(str::to_string),
                                next_chapter_id,
                            });
                        }
                    } else {
                        scored.story = Some(StoryFinishSummary {
                            chapter_id: ch_id,
                            cleared: false,
                            first_clear: false,
                            stars: 0,
                            bonus_points: 0,
                            unlocked_accessory: None,
                            next_chapter_id: None,
                        });
                    }
                }
            }
            Ok((scored, cookie))
        })
        .await?;

    Ok(profile::with_optional_cookie(scored, cookie))
}

fn is_valid_typed_word(word: &str, target_len: usize) -> bool {
    word.len() <= target_len + MAX_EXTRA_CHARS && word.bytes().all(|b| (0x21..=0x7e).contains(&b))
}

// ponytail: Phase 1 trusts elapsed_ms within duration window & keystroke counts; Phase 3 economy should add start-ping/timing checks before persisting points
const POINTS_PER_CHAR: f64 = 1.2;

pub fn streak_mult_tenths(clean_streak: u32) -> u32 {
    (10 + clean_streak / STREAK_STEP_WORDS).min(STREAK_MAX_TENTHS)
}

pub fn compute_base_points(correct_chars: u32, net_wpm: u32, accuracy: f64) -> u32 {
    if net_wpm == 0 || accuracy < 50.0 {
        0
    } else {
        (f64::from(correct_chars) * POINTS_PER_CHAR * (accuracy / 100.0))
            .round()
            .max(1.0) as u32
    }
}

pub fn compute_weighted_points(weighted_chars_tenths: u64, net_wpm: u32, accuracy: f64) -> u32 {
    if net_wpm == 0 || accuracy < 50.0 || weighted_chars_tenths == 0 {
        0
    } else {
        ((weighted_chars_tenths as f64 / 10.0) * POINTS_PER_CHAR * (accuracy / 100.0))
            .round()
            .max(1.0) as u32
    }
}

pub fn score_run(
    target_words: &[String],
    duration_secs: u16,
    req: &FinishRunRequest,
) -> Result<FinishRunResponse, &'static str> {
    score_run_full(target_words, duration_secs, false, false, false, req)
}

pub fn score_run_full(
    target_words: &[String],
    duration_secs: u16,
    infinite: bool,
    souls_like: bool,
    streak_bonus_enabled: bool,
    req: &FinishRunRequest,
) -> Result<FinishRunResponse, &'static str> {
    if req.completed_words.len() > target_words.len() {
        return Err("completed_words exceeds word list");
    }
    if req.dirty_words.len() > req.completed_words.len() + 1 {
        return Err("dirty_words exceeds word count");
    }
    let finished_early = req.completed_words.len() == target_words.len();
    if finished_early && !req.current_word.is_empty() {
        return Err("current_word must be empty when all words are completed");
    }

    if souls_like {
        if req.elapsed_ms > MAX_INFINITE_ELAPSED_MS {
            return Err("elapsed_ms outside valid range");
        }
    } else if infinite {
        if req.elapsed_ms < 1_000 || req.elapsed_ms > MAX_INFINITE_ELAPSED_MS {
            return Err("elapsed_ms outside valid range");
        }
    } else if duration_secs == 0 {
        if req.elapsed_ms < 1_000 || req.elapsed_ms > 10 * 60 * 1000 {
            return Err("elapsed_ms outside valid range");
        }
    } else {
        let duration_ms = u64::from(duration_secs) * 1000;
        let min_ms = if finished_early { 1_000 } else { duration_ms - 500 };
        let max_ms = duration_ms + 2_500;
        if req.elapsed_ms < min_ms || req.elapsed_ms > max_ms {
            return Err("elapsed_ms outside valid range");
        }
    }

    let total_ks = req
        .keystrokes
        .correct
        .checked_add(req.keystrokes.incorrect)
        .ok_or("keystrokes overflow")?;
    let max_ks = if infinite {
        ((req.elapsed_ms / 1000).max(1) as u32)
            .saturating_mul(90)
            .max(10_000)
    } else if duration_secs == 0 {
        10_000
    } else {
        u32::from(duration_secs) * 90
    };
    if total_ks > max_ks {
        return Err("keystrokes exceeds sanity limit");
    }

    let mut chars = CharStats {
        correct: 0,
        incorrect: 0,
        extra: 0,
        missed: 0,
    };
    let mut dirty_set: HashSet<usize> = HashSet::with_capacity(req.dirty_words.len());
    for &idx in &req.dirty_words {
        let i = idx as usize;
        if i <= req.completed_words.len() {
            dirty_set.insert(i);
        }
    }
    let mut wpm_correct_chars: u32 = 0;
    let mut weighted_chars_tenths: u64 = 0;
    let mut clean_streak: u32 = 0;
    let mut max_streak_words: u32 = 0;

    for (i, (target, typed)) in target_words.iter().zip(req.completed_words.iter()).enumerate() {
        if !is_valid_typed_word(typed, target.len()) {
            return Err("invalid completed word");
        }
        let t_bytes = target.as_bytes();
        let y_bytes = typed.as_bytes();
        let common = t_bytes.len().min(y_bytes.len());
        for j in 0..common {
            if t_bytes[j] == y_bytes[j] {
                chars.correct += 1;
            } else {
                chars.incorrect += 1;
            }
        }
        if y_bytes.len() > t_bytes.len() {
            chars.extra += (y_bytes.len() - t_bytes.len()) as u32;
        } else if y_bytes.len() < t_bytes.len() {
            chars.missed += (t_bytes.len() - y_bytes.len()) as u32;
        }
        if typed == target {
            let word_chars = target.len() as u32 + 1;
            wpm_correct_chars += word_chars;
            if dirty_set.contains(&i) {
                clean_streak = 0;
                weighted_chars_tenths += u64::from(word_chars) * 10;
            } else {
                let mult = streak_mult_tenths(clean_streak);
                weighted_chars_tenths += u64::from(word_chars) * u64::from(mult);
                clean_streak += 1;
                if clean_streak > max_streak_words {
                    max_streak_words = clean_streak;
                }
            }
        } else {
            dirty_set.insert(i);
            clean_streak = 0;
        }
    }

    if !req.current_word.is_empty() {
        let cur_idx = req.completed_words.len();
        let target = &target_words[cur_idx];
        if !is_valid_typed_word(&req.current_word, target.len()) {
            return Err("invalid current word");
        }
        let t_bytes = target.as_bytes();
        let y_bytes = req.current_word.as_bytes();
        let common = t_bytes.len().min(y_bytes.len());
        for j in 0..common {
            if t_bytes[j] == y_bytes[j] {
                chars.correct += 1;
            } else {
                chars.incorrect += 1;
            }
        }
        if y_bytes.len() > t_bytes.len() {
            chars.extra += (y_bytes.len() - t_bytes.len()) as u32;
        }
        if target.starts_with(&req.current_word) {
            let cur_len = req.current_word.len() as u32;
            wpm_correct_chars += cur_len;
            if dirty_set.contains(&cur_idx) {
                weighted_chars_tenths += u64::from(cur_len) * 10;
            } else {
                let mult = streak_mult_tenths(clean_streak);
                weighted_chars_tenths += u64::from(cur_len) * u64::from(mult);
            }
        } else {
            dirty_set.insert(cur_idx);
        }
    }

    let max_correct_ks = chars
        .correct
        .saturating_add(req.completed_words.len() as u32)
        .saturating_mul(2)
        .saturating_add(20);
    if req.keystrokes.correct < chars.correct
        || req.keystrokes.correct > max_correct_ks
        || req.keystrokes.incorrect < chars.incorrect.saturating_add(chars.extra)
    {
        return Err("keystrokes inconsistent with typed text");
    }

    let minutes = if duration_secs == 0 || finished_early {
        req.elapsed_ms.max(1_000) as f64 / 60_000.0
    } else {
        f64::from(duration_secs) / 60.0
    };

    let net_wpm = ((f64::from(wpm_correct_chars) / 5.0) / minutes).round() as u32;
    if net_wpm > MAX_NET_WPM {
        return Err("net_wpm exceeds sanity ceiling");
    }
    let raw_wpm = ((f64::from(total_ks) / 5.0) / minutes).round() as u32;
    if raw_wpm > MAX_RAW_WPM {
        return Err("raw_wpm exceeds sanity ceiling");
    }
    let has_errors = chars.incorrect > 0
        || chars.extra > 0
        || chars.missed > 0
        || req.keystrokes.incorrect > 0;
    let raw_acc = if total_ks == 0 {
        0.0
    } else {
        ((f64::from(req.keystrokes.correct) / f64::from(total_ks)) * 1000.0).round() / 10.0
    };
    let accuracy = if has_errors { raw_acc.min(99.9) } else { raw_acc };
    let laps = ((f64::from(wpm_correct_chars) / LAP_CHARS) * 100.0).round() / 100.0;
    let base_points = compute_base_points(wpm_correct_chars, net_wpm, accuracy);
    // Anti-tamper: if incorrect keystrokes occurred but client reported zero dirty words, deny streak bonus.
    let streak_valid = streak_bonus_enabled && (req.keystrokes.incorrect == 0 || !dirty_set.is_empty());
    let points_preview = if streak_valid {
        compute_weighted_points(weighted_chars_tenths, net_wpm, accuracy).max(base_points)
    } else {
        base_points
    };
    let streak_bonus_points = points_preview.saturating_sub(base_points);

    Ok(FinishRunResponse {
        net_wpm,
        raw_wpm,
        accuracy,
        chars,
        laps,
        points_preview,
        streak_bonus_points,
        max_streak_words: if streak_valid { max_streak_words } else { 0 },
        points_awarded: points_preview,
        house_bonus_pct: 0,
        house_bonus_points: 0,
        daily_bonus_points: 0,
        streak_days: 0,
        total_points: 0,
        story: None,
        quote: None,
        counted_for_leaderboard: true,
        pair_summary: Vec::new(),
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::Db;
    use axum::body::{to_bytes, Body};
    use axum::http::Request;
    use tower::ServiceExt;

    fn words(list: &[&str]) -> Vec<String> {
        list.iter().map(|s| (*s).to_string()).collect()
    }

    #[test]
    fn scores_perfect_and_partial_runs_canonically() {
        let target = words(&["cat", "jump", "soft", "warm"]);
        let req = FinishRunRequest {
            run_id: "r1".into(),
            completed_words: words(&["cat", "jamp", "so"]),
            current_word: "wa".into(),
            elapsed_ms: 30_000,
            keystrokes: Keystrokes {
                correct: 11,
                incorrect: 3,
            },
            dirty_words: Vec::new(),
            pair_stats: Default::default(),
        };
        let res = score_run(&target, 30, &req).unwrap();
        // "cat" exact -> 4 chars; "jamp" mismatch -> 0; "so" missed 2 -> 0; "wa" prefix -> 2; total wpm_correct_chars = 6
        assert_eq!(res.net_wpm, 2); // (6 / 5) / 0.5 = 2.4 -> 2
        assert_eq!(res.raw_wpm, 6); // (14 / 5) / 0.5 = 5.6 -> 6
        assert_eq!(res.accuracy, 78.6);
        assert_eq!(
            res.chars,
            CharStats {
                correct: 10,   // cat(3) + jmp(3) + so(2) + wa(2)
                incorrect: 1,  // a vs u
                extra: 0,
                missed: 2,     // ft in "soft"; "rm" in in-progress "warm" is NOT missed
            }
        );
        assert_eq!(res.laps, 0.04);
        assert_eq!(res.points_preview, 6);
    }

    #[test]
    fn applies_60s_multiplier_and_low_accuracy_zero_points() {
        let target = words(&["cat"; 40]);
        let req_60 = FinishRunRequest {
            run_id: "r".into(),
            completed_words: words(&["cat"; 25]),
            current_word: String::new(),
            elapsed_ms: 60_000,
            keystrokes: Keystrokes {
                correct: 100,
                incorrect: 0,
            },
            dirty_words: Vec::new(),
            pair_stats: Default::default(),
        };
        let res_60 = score_run(&target, 60, &req_60).unwrap();
        // 25 * 4 = 100 chars -> 20 WPM -> 100 * 1.2 = 120 points
        assert_eq!(res_60.net_wpm, 20);
        assert_eq!(res_60.points_preview, 120);

        let low_acc = FinishRunRequest {
            run_id: "r".into(),
            completed_words: words(&["cat"; 5]),
            current_word: String::new(),
            elapsed_ms: 30_000,
            keystrokes: Keystrokes {
                correct: 20,
                incorrect: 30,
            },
            dirty_words: Vec::new(),
            pair_stats: Default::default(),
        };
        assert_eq!(score_run(&target, 30, &low_acc).unwrap().points_preview, 0);
    }

    #[test]
    fn compute_base_points_scales_by_chars_and_avoids_slow_quote_drift() {
        assert_eq!(compute_base_points(91, 90, 100.0), 109);   // Chat short (~91 ch)
        assert_eq!(compute_base_points(91, 90, 95.0), 104);    // Chat short @ 95% acc
        assert_eq!(compute_base_points(91, 2, 100.0), 109);    // 10-min slow quote: no drift
        assert_eq!(compute_base_points(218, 90, 100.0), 262);  // Chat medium
        assert_eq!(compute_base_points(407, 90, 100.0), 488);  // Chat long
        assert_eq!(compute_base_points(225, 90, 100.0), 270);  // Speed 30s @ 90 WPM
        assert_eq!(compute_base_points(450, 90, 100.0), 540);  // Speed 1m @ 90 WPM
        assert_eq!(compute_base_points(200, 80, 49.9), 0);
        assert_eq!(compute_base_points(200, 0, 100.0), 0);
    }

    #[test]
    fn rejects_invalid_inputs_and_extra_char_overflow() {
        let target = words(&["cat", "dog"]);
        let bad_extra = FinishRunRequest {
            run_id: "r".into(),
            completed_words: words(&["catxxxxxxxxxxx"]), // +11 > +10 cap
            current_word: String::new(),
            elapsed_ms: 30_000,
            keystrokes: Keystrokes {
                correct: 3,
                incorrect: 11,
            },
            dirty_words: Vec::new(),
            pair_stats: Default::default(),
        };
        assert!(score_run(&target, 30, &bad_extra).is_err());

        let bad_ascii = FinishRunRequest {
            run_id: "r".into(),
            completed_words: words(&["cat "]),
            current_word: String::new(),
            elapsed_ms: 30_000,
            keystrokes: Keystrokes {
                correct: 3,
                incorrect: 1,
            },
            dirty_words: Vec::new(),
            pair_stats: Default::default(),
        };
        assert!(score_run(&target, 30, &bad_ascii).is_err());

        let bad_time = FinishRunRequest {
            run_id: "r".into(),
            completed_words: words(&["cat"]),
            current_word: String::new(),
            elapsed_ms: 5_000,
            keystrokes: Keystrokes {
                correct: 4,
                incorrect: 0,
            },
            dirty_words: Vec::new(),
            pair_stats: Default::default(),
        };
        assert!(score_run(&target, 30, &bad_time).is_err());
    }

    #[test]
    fn evicts_expired_and_oldest_runs_at_capacity() {
        let store = RunStore::with_limits(2, Duration::from_secs(60));
        let t0 = Instant::now();
        let (id1, _) = store.create_run(30, t0).unwrap();
        let (id2, _) = store.create_run(30, t0 + Duration::from_secs(10)).unwrap();
        let (id3, _) = store.create_run(30, t0 + Duration::from_secs(20)).unwrap();
        // id1 evicted by capacity cap of 2
        assert!(store.take_run(&id1, t0 + Duration::from_secs(25)).is_none());
        // id2 expired after 60s TTL
        assert!(store.take_run(&id2, t0 + Duration::from_secs(75)).is_none());
        // id3 still valid at t0 + 75 (age 55s <= 60s)
        assert!(store.take_run(&id3, t0 + Duration::from_secs(75)).is_some());
    }

    #[tokio::test]
    async fn api_start_finish_and_replay_rejection() {
        let db = Arc::new(Db::open_in_memory().unwrap());
        let store = Arc::new(RunStore::new());
        let app = crate::build_app(
            Arc::clone(&store),
            Arc::new(crate::rooms::RoomHub::new(Arc::clone(&db))),
            db,
            "static",
        );

        let start_res = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/api/runs/start")
                    .header("content-type", "application/json")
                    .body(Body::from(r#"{"duration_secs":30}"#))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(start_res.status(), StatusCode::OK);
        let bytes = to_bytes(start_res.into_body(), usize::MAX).await.unwrap();
        let started: StartRunResponse = serde_json::from_slice(&bytes).unwrap();
        assert_eq!(started.words.len(), 180);
        store.backdate_run(&started.run_id, Duration::from_secs(30));

        let correct_ks = started.words[0].len() + started.words[1].len() + 2;
        let finish_payload = serde_json::json!({
            "run_id": started.run_id,
            "completed_words": [started.words[0], started.words[1]],
            "current_word": "",
            "elapsed_ms": 30000,
            "keystrokes": { "correct": correct_ks, "incorrect": 0 }
        })
        .to_string();

        let finish_res = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/api/runs/finish")
                    .header("content-type", "application/json")
                    .body(Body::from(finish_payload.clone()))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(finish_res.status(), StatusCode::OK);

        // Replaying the same run_id must return 404
        let replay_res = app
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/api/runs/finish")
                    .header("content-type", "application/json")
                    .body(Body::from(finish_payload))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(replay_res.status(), StatusCode::NOT_FOUND);
    }

    #[tokio::test]
    async fn api_story_chapter_unlock_and_clear_flow() {
        let db = Arc::new(Db::open_in_memory().unwrap());
        let store = Arc::new(RunStore::new());
        let app = crate::build_app(
            Arc::clone(&store),
            Arc::new(crate::rooms::RoomHub::new(Arc::clone(&db))),
            Arc::clone(&db),
            "static",
        );

        // Ch. 2 is locked initially and does not create an orphan guest row
        let locked = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/api/runs/start")
                    .header("content-type", "application/json")
                    .body(Body::from(r#"{"story_chapter":2}"#))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(locked.status(), StatusCode::BAD_REQUEST);
        assert_eq!(db.player_count(), 0);

        // Start Ch. 1 -> receives passage words without creating guest row yet
        let start = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/api/runs/start")
                    .header("content-type", "application/json")
                    .body(Body::from(r#"{"story_chapter":1}"#))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(start.status(), StatusCode::OK);
        assert_eq!(db.player_count(), 0);
        let started: StartRunResponse =
            serde_json::from_slice(&to_bytes(start.into_body(), usize::MAX).await.unwrap())
                .unwrap();
        assert_eq!(started.story_chapter, Some(1));
        assert_eq!(started.duration_secs, 0);
        store.backdate_run(&started.run_id, Duration::from_secs(50));

        let total_chars: u32 = started.words.iter().map(|w| w.len() as u32 + 1).sum();
        let finish_payload = serde_json::json!({
            "run_id": started.run_id,
            "completed_words": started.words,
            "current_word": "",
            "elapsed_ms": 50000,
            "keystrokes": { "correct": total_chars, "incorrect": 0 }
        })
        .to_string();

        let fin = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/api/runs/finish")
                    .header("content-type", "application/json")
                    .body(Body::from(finish_payload))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(fin.status(), StatusCode::OK);
        let cookie_hdr = fin
            .headers()
            .get(axum::http::header::SET_COOKIE)
            .unwrap()
            .to_str()
            .unwrap()
            .split(';')
            .next()
            .unwrap()
            .to_string();
        let done: FinishRunResponse =
            serde_json::from_slice(&to_bytes(fin.into_body(), usize::MAX).await.unwrap()).unwrap();
        let story = done.story.expect("story summary present");
        assert!(story.cleared);
        assert!(story.first_clear);
        assert_eq!(story.stars, 3);
        assert_eq!(story.bonus_points, 80);
        assert_eq!(story.next_chapter_id, Some(2));

        // Now Ch. 2 is unlocked for this player, and its run_id cannot be hijacked by another player
        let ch2 = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/api/runs/start")
                    .header("content-type", "application/json")
                    .header(axum::http::header::COOKIE, &cookie_hdr)
                    .body(Body::from(r#"{"story_chapter":2}"#))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(ch2.status(), StatusCode::OK);
        let ch2_started: StartRunResponse =
            serde_json::from_slice(&to_bytes(ch2.into_body(), usize::MAX).await.unwrap()).unwrap();
        store.backdate_run(&ch2_started.run_id, Duration::from_secs(50));

        let (_, other_tok) = db.create_guest().unwrap();
        let ch2_chars: u32 = ch2_started.words.iter().map(|w| w.len() as u32 + 1).sum();
        let hijack = app
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/api/runs/finish")
                    .header("content-type", "application/json")
                    .header(axum::http::header::COOKIE, format!("neko_session={other_tok}"))
                    .body(Body::from(
                        serde_json::json!({
                            "run_id": ch2_started.run_id,
                            "completed_words": ch2_started.words,
                            "current_word": "",
                            "elapsed_ms": 50000,
                            "keystrokes": { "correct": ch2_chars, "incorrect": 0 }
                        })
                        .to_string(),
                    ))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(hijack.status(), StatusCode::FORBIDDEN);
    }

    #[tokio::test]
    async fn api_quote_run_start_finish_and_stats_mode_work() {
        let db = Arc::new(Db::open_in_memory().unwrap());
        let store = Arc::new(RunStore::new());
        let app = crate::build_app(
            Arc::clone(&store),
            Arc::new(crate::rooms::RoomHub::new(Arc::clone(&db))),
            Arc::clone(&db),
            "static",
        );

        let start = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/api/runs/start")
                    .header("content-type", "application/json")
                    .body(Body::from(r#"{"quote_length":"short"}"#))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(start.status(), StatusCode::OK);
        let started: StartRunResponse =
            serde_json::from_slice(&to_bytes(start.into_body(), usize::MAX).await.unwrap()).unwrap();
        assert_eq!(started.duration_secs, 0);
        let qmeta = started.quote.clone().expect("quote meta returned");
        assert_eq!(qmeta.tier, "short");

        // Rejects forged elapsed_ms > server elapsed + grace
        let fast_start = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/api/runs/start")
                    .header("content-type", "application/json")
                    .body(Body::from(r#"{"quote_length":"short"}"#))
                    .unwrap(),
            )
            .await
            .unwrap();
        let fast_started: StartRunResponse =
            serde_json::from_slice(&to_bytes(fast_start.into_body(), usize::MAX).await.unwrap()).unwrap();
        let fast_fin = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/api/runs/finish")
                    .header("content-type", "application/json")
                    .body(Body::from(
                        serde_json::json!({
                            "run_id": fast_started.run_id,
                            "completed_words": fast_started.words,
                            "current_word": "",
                            "elapsed_ms": 15000,
                            "keystrokes": { "correct": 500, "incorrect": 0 }
                        })
                        .to_string(),
                    ))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(fast_fin.status(), StatusCode::BAD_REQUEST);

        // Rejects keystrokes < visible correct chars
        assert!(score_run(
            &started.words,
            0,
            &FinishRunRequest {
                run_id: "x".into(),
                completed_words: started.words.clone(),
                current_word: String::new(),
                elapsed_ms: 15_000,
                keystrokes: Keystrokes { correct: 1, incorrect: 0 },
                dirty_words: Vec::new(),
            pair_stats: Default::default(),
            }
        )
        .is_err());

        store.backdate_run(&started.run_id, Duration::from_secs(15));
        let total_chars: u32 = started.words.iter().map(|w| w.len() as u32).sum::<u32>()
            + (started.words.len() as u32 - 1);
        let fin_body = serde_json::json!({
            "run_id": started.run_id,
            "completed_words": started.words,
            "current_word": "",
            "elapsed_ms": 15000,
            "keystrokes": { "correct": total_chars, "incorrect": 0 }
        })
        .to_string();
        let fin = app
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/api/runs/finish")
                    .header("content-type", "application/json")
                    .body(Body::from(fin_body))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(fin.status(), StatusCode::OK);
        let done: FinishRunResponse =
            serde_json::from_slice(&to_bytes(fin.into_body(), usize::MAX).await.unwrap()).unwrap();
        assert_eq!(done.quote, Some(qmeta));
        assert!(done.net_wpm > 0);
        assert!(done.points_awarded > 0);
    }

    #[test]
    fn keystroke_padding_blocked_errors_never_hit_100_acc_and_order_compacts_tombstones() {
        let target = words(&["cat", "dog", "sun"]);
        // Padded keystrokes.correct far above visible typed chars is rejected
        assert!(score_run(
            &target,
            30,
            &FinishRunRequest {
                run_id: "r".into(),
                completed_words: words(&["cxx"]),
                current_word: String::new(),
                elapsed_ms: 30_000,
                keystrokes: Keystrokes { correct: 500, incorrect: 2 },
                dirty_words: Vec::new(),
            pair_stats: Default::default(),
            }
        )
        .is_err());

        // Even a tiny typo cannot round to 100.0% accuracy
        let long_target = words(&["cat"; 200]);
        let mut long_typed = words(&["cat"; 199]);
        long_typed.push("cax".into());
        let res = score_run(
            &long_target,
            60,
            &FinishRunRequest {
                run_id: "r".into(),
                completed_words: long_typed,
                current_word: String::new(),
                elapsed_ms: 60_000,
                keystrokes: Keystrokes { correct: 798, incorrect: 1 },
                dirty_words: Vec::new(),
            pair_stats: Default::default(),
            },
        )
        .unwrap();
        assert!(res.accuracy < 100.0, "typo must never round to 100.0%");

        // RunStore::order compacts completed tombstones even when order.front() stays unfinished
        let store = RunStore::with_limits(4, Duration::from_secs(3600));
        let t0 = Instant::now();
        let (_pinned, _) = store.create_run(30, t0).unwrap();
        for i in 0..20u64 {
            let (id, _) = store.create_run(30, t0 + Duration::from_secs(i + 1)).unwrap();
            assert!(store.take_run(&id, t0 + Duration::from_secs(i + 1)).is_some());
        }
        let guard = store.runs.lock().unwrap();
        assert!(
            guard.order.len() <= 8,
            "tombstones should be compacted when pinned at front, got {}",
            guard.order.len()
        );
    }

    #[tokio::test]
    async fn api_infinite_speed_and_chat_extend_scale_points_and_enforce_15s_leaderboard_guard() {
        let store = Arc::new(RunStore::new());
        let db = Arc::new(Db::open_in_memory().unwrap());
        let rooms = Arc::new(crate::rooms::RoomHub::new(Arc::clone(&db)));
        let app = crate::build_app(Arc::clone(&store), rooms, Arc::clone(&db), "static");

        // 1. Infinite speed: start -> extend -> finish after 180s (3m) scales points linearly & logs mode="infinite"
        let start_res = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/api/runs/start")
                    .header("content-type", "application/json")
                    .body(Body::from(r#"{"infinite":true}"#))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(start_res.status(), StatusCode::OK);
        let started: StartRunResponse =
            serde_json::from_slice(&to_bytes(start_res.into_body(), usize::MAX).await.unwrap()).unwrap();
        assert!(started.infinite);
        assert_eq!(started.duration_secs, 0);
        assert_eq!(started.words.len(), INFINITE_SPEED_INITIAL_WORDS);

        let ext_res = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/api/runs/extend")
                    .header("content-type", "application/json")
                    .body(Body::from(serde_json::json!({ "run_id": started.run_id }).to_string()))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(ext_res.status(), StatusCode::OK);
        let ext: ExtendRunResponse =
            serde_json::from_slice(&to_bytes(ext_res.into_body(), usize::MAX).await.unwrap()).unwrap();
        assert_eq!(ext.words.len(), INFINITE_SPEED_EXTEND_WORDS);
        assert_ne!(started.words.last().unwrap(), ext.words.first().unwrap());

        let mut all_words = started.words.clone();
        all_words.extend(ext.words);
        let typed_150: Vec<String> = all_words[..150].to_vec();
        let chars_150: u32 = typed_150.iter().map(|w| w.len() as u32 + 1).sum();
        store.backdate_run(&started.run_id, Duration::from_secs(180));

        let fin = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/api/runs/finish")
                    .header("content-type", "application/json")
                    .body(Body::from(
                        serde_json::json!({
                            "run_id": started.run_id,
                            "completed_words": typed_150,
                            "current_word": "",
                            "elapsed_ms": 180_000,
                            "keystrokes": { "correct": chars_150, "incorrect": 0 }
                        })
                        .to_string(),
                    ))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(fin.status(), StatusCode::OK);
        let cookie = fin
            .headers()
            .get(axum::http::header::SET_COOKIE)
            .unwrap()
            .to_str()
            .unwrap()
            .split(';')
            .next()
            .unwrap()
            .to_string();
        let done: FinishRunResponse =
            serde_json::from_slice(&to_bytes(fin.into_body(), usize::MAX).await.unwrap()).unwrap();
        assert!(done.counted_for_leaderboard);
        let base_150 = compute_base_points(chars_150, done.net_wpm, 100.0);
        assert!(done.streak_bonus_points > 0, "150 flawless words should earn streak bonus");
        assert_eq!(done.max_streak_words, 150);
        assert_eq!(done.points_preview, base_150 + done.streak_bonus_points);
        assert!(done.points_awarded >= done.points_preview);

        // 2. Short (<15s) infinite chat run: awards scaled points, does NOT increment total_runs or history
        let chat_start = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/api/runs/start")
                    .header("content-type", "application/json")
                    .body(Body::from(r#"{"quote_length":"infinite","infinite":true}"#))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(chat_start.status(), StatusCode::OK);
        let cstarted: StartRunResponse =
            serde_json::from_slice(&to_bytes(chat_start.into_body(), usize::MAX).await.unwrap()).unwrap();
        assert!(cstarted.infinite);
        assert_eq!(cstarted.quote_ranges.len(), 2);

        let cext = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/api/runs/extend")
                    .header("content-type", "application/json")
                    .body(Body::from(serde_json::json!({ "run_id": cstarted.run_id }).to_string()))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(cext.status(), StatusCode::OK);
        let cext_body: ExtendRunResponse =
            serde_json::from_slice(&to_bytes(cext.into_body(), usize::MAX).await.unwrap()).unwrap();
        assert!(cext_body.quote_range.is_some());
        assert_eq!(cext_body.quote_range.unwrap().start_word, cstarted.words.len());

        let short_typed: Vec<String> = cstarted.words[..4].to_vec();
        let short_chars: u32 = short_typed.iter().map(|w| w.len() as u32 + 1).sum();
        store.backdate_run(&cstarted.run_id, Duration::from_secs(6));
        let short_fin = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/api/runs/finish")
                    .header("content-type", "application/json")
                    .header(axum::http::header::COOKIE, &cookie)
                    .body(Body::from(
                        serde_json::json!({
                            "run_id": cstarted.run_id,
                            "completed_words": short_typed,
                            "current_word": "",
                            "elapsed_ms": 5_000,
                            "keystrokes": { "correct": short_chars, "incorrect": 0 }
                        })
                        .to_string(),
                    ))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(short_fin.status(), StatusCode::OK);
        let short_done: FinishRunResponse =
            serde_json::from_slice(&to_bytes(short_fin.into_body(), usize::MAX).await.unwrap()).unwrap();
        assert!(!short_done.counted_for_leaderboard);
        assert!(short_done.points_awarded > 0, "short infinite run still awards honest points");
        assert!(short_done.total_points > done.total_points);

        // Profile still has total_runs == 1 (only the 180s run counted toward leaderboard/stats!)
        let prof_res = app
            .clone()
            .oneshot(
                Request::builder()
                    .uri("/api/profile")
                    .header(axum::http::header::COOKIE, &cookie)
                    .body(Body::empty())
                    .unwrap(),
            )
            .await
            .unwrap();
        let prof: serde_json::Value =
            serde_json::from_slice(&to_bytes(prof_res.into_body(), usize::MAX).await.unwrap()).unwrap();
        assert_eq!(prof["total_runs"], 1);

        // Non-infinite run rejected by /api/runs/extend
        let normal = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/api/runs/start")
                    .header("content-type", "application/json")
                    .body(Body::from(r#"{"duration_secs":30}"#))
                    .unwrap(),
            )
            .await
            .unwrap();
        let nstarted: StartRunResponse =
            serde_json::from_slice(&to_bytes(normal.into_body(), usize::MAX).await.unwrap()).unwrap();
        let bad_ext = app
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/api/runs/extend")
                    .header("content-type", "application/json")
                    .body(Body::from(serde_json::json!({ "run_id": nstarted.run_id }).to_string()))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(bad_ext.status(), StatusCode::BAD_REQUEST);
    }

    #[test]
    fn accuracy_streak_multiplier_banks_per_word_resets_on_typo_caps_at_2x_and_guards_tampering() {
        assert_eq!(streak_mult_tenths(0), 10);
        assert_eq!(streak_mult_tenths(9), 10);
        assert_eq!(streak_mult_tenths(10), 11);
        assert_eq!(streak_mult_tenths(19), 11);
        assert_eq!(streak_mult_tenths(20), 12);
        assert_eq!(streak_mult_tenths(100), 20);
        assert_eq!(streak_mult_tenths(250), 20);

        // 25 flawless 4-char words -> 10@1.0x (400) + 10@1.1x (440) + 5@1.2x (240) = 1080 tenths -> round(108*1.2)=130 vs base 120 (+10 streak)
        let target = words(&["cat"; 140]);
        let res_25 = score_run_full(
            &target,
            60,
            false,
            false,
            true,
            &FinishRunRequest {
                run_id: "s1".into(),
                completed_words: words(&["cat"; 25]),
                current_word: String::new(),
                elapsed_ms: 60_000,
                keystrokes: Keystrokes { correct: 100, incorrect: 0 },
                dirty_words: Vec::new(),
            pair_stats: Default::default(),
            },
        )
        .unwrap();
        assert_eq!(res_25.points_preview, 130);
        assert_eq!(res_25.streak_bonus_points, 10);
        assert_eq!(res_25.max_streak_words, 25);

        // Battle/Train (streak_bonus_enabled = false) gets 0 streak bonus
        let res_battle = score_run(
            &target,
            60,
            &FinishRunRequest {
                run_id: "b1".into(),
                completed_words: words(&["cat"; 25]),
                current_word: String::new(),
                elapsed_ms: 60_000,
                keystrokes: Keystrokes { correct: 100, incorrect: 0 },
                dirty_words: Vec::new(),
            pair_stats: Default::default(),
            },
        )
        .unwrap();
        assert_eq!(res_battle.streak_bonus_points, 0);
        assert_eq!(res_battle.points_preview, 120);

        // Typo on word 25 (backspaced & fixed, reported in dirty_words=[25]) resets streak to 1.0x
        // while PRESERVING banked bonus from words 10..24, then rebuilds to 1.1x on word 36!
        let res_reset = score_run_full(
            &target,
            60,
            false,
            false,
            true,
            &FinishRunRequest {
                run_id: "s2".into(),
                completed_words: words(&["cat"; 37]),
                current_word: String::new(),
                elapsed_ms: 60_000,
                keystrokes: Keystrokes { correct: 148, incorrect: 1 },
                dirty_words: vec![25],
            pair_stats: Default::default(),
            },
        )
        .unwrap();
        // Words 0..25: 1080; word 25 (dirty): 40; words 26..36 (10 clean @ 1.0x): 400; word 36 (11th clean @ 1.1x): 44 -> 1564 tenths
        // acc = 148/149 = 99.3%; base = round(148 * 1.2 * 0.993) = 176; weighted = round(156.4 * 1.2 * 0.993) = 186 (+10 streak!)
        assert_eq!(res_reset.max_streak_words, 25);
        assert_eq!(res_reset.streak_bonus_points, 10);
        assert_eq!(res_reset.points_preview, 186);

        // Anti-tamper: incorrect > 0 with empty dirty_words denies streak bonus
        let tampered = score_run_full(
            &target,
            60,
            false,
            false,
            true,
            &FinishRunRequest {
                run_id: "s3".into(),
                completed_words: words(&["cat"; 37]),
                current_word: String::new(),
                elapsed_ms: 60_000,
                keystrokes: Keystrokes { correct: 148, incorrect: 1 },
                dirty_words: Vec::new(),
            pair_stats: Default::default(),
            },
        )
        .unwrap();
        assert_eq!(tampered.streak_bonus_points, 0);
        assert_eq!(tampered.max_streak_words, 0);

        // 2.0x cap verified over 120 flawless words
        let res_120 = score_run_full(
            &target,
            0,
            true,
            false,
            true,
            &FinishRunRequest {
                run_id: "s4".into(),
                completed_words: words(&["cat"; 120]),
                current_word: String::new(),
                elapsed_ms: 120_000,
                keystrokes: Keystrokes { correct: 480, incorrect: 0 },
                dirty_words: Vec::new(),
            pair_stats: Default::default(),
            },
        )
        .unwrap();
        // 10*(10+11+12+13+14+15+16+17+18+19) * 4 + 20*20*4 = 145*40 + 1600 = 5800 + 1600 = 7400 tenths -> round(740*1.2) = 888 vs base 576
        assert_eq!(res_120.points_preview, 888);
        assert_eq!(res_120.streak_bonus_points, 312);
    }

    #[tokio::test]
    async fn api_souls_like_enforces_15s_20wpm_100acc_awards_streak_points_and_ranks_duration() {
        let store = Arc::new(RunStore::new());
        let db = Arc::new(Db::open_in_memory().unwrap());
        let rooms = Arc::new(crate::rooms::RoomHub::new(Arc::clone(&db)));
        let app = crate::build_app(Arc::clone(&store), rooms, Arc::clone(&db), "static");

        // Helper to start a souls-like run
        async fn start_souls(app: &axum::Router) -> StartRunResponse {
            let res = app
                .clone()
                .oneshot(
                    Request::builder()
                        .method("POST")
                        .uri("/api/runs/start")
                        .header("content-type", "application/json")
                        .body(Body::from(r#"{"souls_like":true}"#))
                        .unwrap(),
                )
                .await
                .unwrap();
            assert_eq!(res.status(), StatusCode::OK);
            let body = axum::body::to_bytes(res.into_body(), usize::MAX).await.unwrap();
            serde_json::from_slice(&body).unwrap()
        }

        // 1) Instant typo at 0ms -> returns 200 OK with 0 points, not counted
        let r0 = start_souls(&app).await;
        assert!(r0.infinite && r0.souls_like && r0.duration_secs == 0);
        let fin0 = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/api/runs/finish")
                    .header("content-type", "application/json")
                    .body(Body::from(
                        serde_json::to_string(&serde_json::json!({
                            "run_id": r0.run_id,
                            "completed_words": [],
                            "current_word": "",
                            "elapsed_ms": 0,
                            "keystrokes": { "correct": 0, "incorrect": 0 },
                            "dirty_words": []
                        }))
                        .unwrap(),
                    ))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(fin0.status(), StatusCode::OK);
        let cookie = fin0
            .headers()
            .get("set-cookie")
            .unwrap()
            .to_str()
            .unwrap()
            .split(';')
            .next()
            .unwrap()
            .to_string();
        let body0 = axum::body::to_bytes(fin0.into_body(), usize::MAX).await.unwrap();
        let done0: FinishRunResponse = serde_json::from_slice(&body0).unwrap();
        assert_eq!(done0.points_awarded, 0);
        assert!(!done0.counted_for_leaderboard);

        // 2) Under 15s (14s clean fast typing) -> 0 points & excluded from leaderboard/stats
        let r_short = start_souls(&app).await;
        store.backdate_run(&r_short.run_id, Duration::from_secs(15));
        let w_short: Vec<String> = r_short.words.iter().take(15).cloned().collect();
        let ks_short: u32 = w_short.iter().map(|w| w.len() as u32 + 1).sum();
        let fin_short = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/api/runs/finish")
                    .header("content-type", "application/json")
                    .header("cookie", &cookie)
                    .body(Body::from(
                        serde_json::to_string(&serde_json::json!({
                            "run_id": r_short.run_id,
                            "completed_words": w_short,
                            "current_word": "",
                            "elapsed_ms": 14_000,
                            "keystrokes": { "correct": ks_short, "incorrect": 0 },
                            "dirty_words": []
                        }))
                        .unwrap(),
                    ))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(fin_short.status(), StatusCode::OK);
        let done_short: FinishRunResponse =
            serde_json::from_slice(&axum::body::to_bytes(fin_short.into_body(), usize::MAX).await.unwrap()).unwrap();
        assert_eq!(done_short.points_awarded, 0);
        assert_eq!(done_short.points_preview, 0);
        assert!(!done_short.counted_for_leaderboard);

        // 3) 20s AFK/slow pace (< 20 WPM) -> 0 points & excluded
        let r_slow = start_souls(&app).await;
        store.backdate_run(&r_slow.run_id, Duration::from_secs(25));
        let w_slow: Vec<String> = r_slow.words.iter().take(2).cloned().collect();
        let ks_slow: u32 = w_slow.iter().map(|w| w.len() as u32 + 1).sum();
        let fin_slow = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/api/runs/finish")
                    .header("content-type", "application/json")
                    .header("cookie", &cookie)
                    .body(Body::from(
                        serde_json::to_string(&serde_json::json!({
                            "run_id": r_slow.run_id,
                            "completed_words": w_slow,
                            "current_word": "",
                            "elapsed_ms": 20_000,
                            "keystrokes": { "correct": ks_slow, "incorrect": 0 },
                            "dirty_words": []
                        }))
                        .unwrap(),
                    ))
                    .unwrap(),
            )
            .await
            .unwrap();
        let done_slow: FinishRunResponse =
            serde_json::from_slice(&axum::body::to_bytes(fin_slow.into_body(), usize::MAX).await.unwrap()).unwrap();
        assert_eq!(done_slow.points_awarded, 0);
        assert!(!done_slow.counted_for_leaderboard);

        // 4) Tampered 30s run with a typo (incorrect=1) -> 0 points & excluded
        let r_dirty = start_souls(&app).await;
        store.backdate_run(&r_dirty.run_id, Duration::from_secs(35));
        let w_dirty: Vec<String> = r_dirty.words.iter().take(30).cloned().collect();
        let ks_dirty: u32 = w_dirty.iter().map(|w| w.len() as u32 + 1).sum();
        let fin_dirty = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/api/runs/finish")
                    .header("content-type", "application/json")
                    .header("cookie", &cookie)
                    .body(Body::from(
                        serde_json::to_string(&serde_json::json!({
                            "run_id": r_dirty.run_id,
                            "completed_words": w_dirty,
                            "current_word": "",
                            "elapsed_ms": 30_000,
                            "keystrokes": { "correct": ks_dirty, "incorrect": 1 },
                            "dirty_words": [5]
                        }))
                        .unwrap(),
                    ))
                    .unwrap(),
            )
            .await
            .unwrap();
        let done_dirty: FinishRunResponse =
            serde_json::from_slice(&axum::body::to_bytes(fin_dirty.into_body(), usize::MAX).await.unwrap()).unwrap();
        assert_eq!(done_dirty.points_awarded, 0);
        assert!(!done_dirty.counted_for_leaderboard);

        // 5) Qualified 45s run (extends seamlessly, 100% acc, >= 20 WPM) -> streak bonus points + ranked on souls_like leaderboard
        let r_ok = start_souls(&app).await;
        let ext_res = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/api/runs/extend")
                    .header("content-type", "application/json")
                    .body(Body::from(format!(r#"{{"run_id":"{}"}}"#, r_ok.run_id)))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(ext_res.status(), StatusCode::OK);
        store.backdate_run(&r_ok.run_id, Duration::from_secs(48));
        let w_ok: Vec<String> = r_ok.words.iter().take(45).cloned().collect();
        let ks_ok: u32 = w_ok.iter().map(|w| w.len() as u32 + 1).sum();
        let fin_ok = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/api/runs/finish")
                    .header("content-type", "application/json")
                    .header("cookie", &cookie)
                    .body(Body::from(
                        serde_json::to_string(&serde_json::json!({
                            "run_id": r_ok.run_id,
                            "completed_words": w_ok,
                            "current_word": "",
                            "elapsed_ms": 45_800,
                            "keystrokes": { "correct": ks_ok, "incorrect": 0 },
                            "dirty_words": []
                        }))
                        .unwrap(),
                    ))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(fin_ok.status(), StatusCode::OK);
        let done_ok: FinishRunResponse =
            serde_json::from_slice(&axum::body::to_bytes(fin_ok.into_body(), usize::MAX).await.unwrap()).unwrap();
        assert!(done_ok.counted_for_leaderboard);
        assert!(done_ok.points_awarded > 0);
        assert!(done_ok.streak_bonus_points > 0, "15s+ souls-like run keeps solo accuracy streak multiplier");

        // Verify leaderboard ranks duration=45s via GET /api/leaderboard?metric=souls_like&period=all
        let lb_res = app
            .clone()
            .oneshot(
                Request::builder()
                    .uri("/api/leaderboard?metric=souls_like&period=all")
                    .header("cookie", &cookie)
                    .body(Body::empty())
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(lb_res.status(), StatusCode::OK);
        let lb: serde_json::Value =
            serde_json::from_slice(&axum::body::to_bytes(lb_res.into_body(), usize::MAX).await.unwrap()).unwrap();
        assert_eq!(lb["metric"], "souls_like");
        assert_eq!(lb["entries"].as_array().unwrap().len(), 1);
        assert_eq!(lb["entries"][0]["value"], 45);
        assert!(lb["entries"][0]["secondary"].as_str().unwrap().contains("100% acc"));
    }

    #[tokio::test]
    async fn train_run_start_finish_awards_streak_bonus_excludes_leaderboard_and_updates_mastery() {
        let db = Arc::new(Db::open_in_memory().unwrap());
        let (pid, tok) = db.create_guest().unwrap();
        let cookie = format!("neko_session={tok}");
        let runs = Arc::new(RunStore::new());
        let app = crate::build_app(
            Arc::clone(&runs),
            Arc::new(crate::rooms::RoomHub::new(Arc::clone(&db))),
            Arc::clone(&db),
            "static",
        );

        // Fresh user auto-mode -> calibration fallback (25 words)
        let s1 = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/api/runs/start")
                    .header("content-type", "application/json")
                    .header("cookie", &cookie)
                    .body(Body::from(r#"{"train_mode":true,"train_words":25}"#))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(s1.status(), StatusCode::OK);
        let r1: StartRunResponse =
            serde_json::from_slice(&to_bytes(s1.into_body(), usize::MAX).await.unwrap()).unwrap();
        assert!(r1.train_mode);
        assert!(r1.train_calibration);
        assert_eq!(r1.words.len(), 25);
        assert_eq!(r1.train_pairs.len(), words::CALIBRATION_PAIRS.len());

        runs.backdate_run(&r1.run_id, Duration::from_secs(20));
        let ks: u32 = r1.words.iter().map(|w| w.len() as u32).sum::<u32>() + (r1.words.len() as u32 - 1);
        let fin = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/api/runs/finish")
                    .header("content-type", "application/json")
                    .header("cookie", &cookie)
                    .body(Body::from(
                        serde_json::to_vec(&serde_json::json!({
                            "run_id": r1.run_id,
                            "completed_words": r1.words,
                            "current_word": "",
                            "elapsed_ms": 18_000,
                            "keystrokes": { "correct": ks, "incorrect": 0 },
                            "dirty_words": [],
                            "pair_stats": { "th": [8, 1, 1_400], "qu": [5, 2, 1_200] }
                        }))
                        .unwrap(),
                    ))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(fin.status(), StatusCode::OK);
        let done: FinishRunResponse =
            serde_json::from_slice(&to_bytes(fin.into_body(), usize::MAX).await.unwrap()).unwrap();
        assert!(done.streak_bonus_points > 0, "25 flawless train words should earn accuracy streak bonus");
        assert_eq!(done.max_streak_words, 25);
        assert!(done.points_awarded >= done.points_preview);
        assert!(!done.counted_for_leaderboard);
        assert!(done.pair_summary.iter().any(|p| p.pair == "th" && p.hits == 8 && p.misses == 1));
        assert_eq!(db.get_mastery(&pid).unwrap().tracked_pairs, 2);

        // Excluded from leaderboard
        let lb_res = app
            .clone()
            .oneshot(Request::builder().uri("/api/leaderboard?metric=wpm&period=all").body(Body::empty()).unwrap())
            .await
            .unwrap();
        let lb: serde_json::Value =
            serde_json::from_slice(&to_bytes(lb_res.into_body(), usize::MAX).await.unwrap()).unwrap();
        assert_eq!(lb["entries"].as_array().unwrap().len(), 0);

        // Custom train_pairs with 50 words
        let s2 = app
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/api/runs/start")
                    .header("content-type", "application/json")
                    .header("cookie", &cookie)
                    .body(Body::from(r#"{"train_mode":true,"train_pairs":["qu","br"],"train_words":50}"#))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(s2.status(), StatusCode::OK);
        let r2: StartRunResponse =
            serde_json::from_slice(&to_bytes(s2.into_body(), usize::MAX).await.unwrap()).unwrap();
        assert!(r2.train_mode);
        assert!(!r2.train_calibration);
        assert_eq!(r2.words.len(), 50);
        assert_eq!(r2.train_pairs, vec!["qu".to_string(), "br".to_string()]);
        let matched = r2.words.iter().filter(|w| w.contains("qu") || w.contains("br")).count();
        assert!((32..=42).contains(&matched), "expected ~75% matching words, got {matched}");
    }
}
