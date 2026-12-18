use std::collections::HashMap;
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use axum::extract::State;
use axum::http::header::SET_COOKIE;
use axum::http::{HeaderMap, StatusCode};
use axum::response::{IntoResponse, Response};
use axum::Json;
use rand::RngCore;
use serde::{Deserialize, Serialize};

use crate::catalog;
use crate::db::{self, Db};
use crate::profile;
use crate::quotes::{self, QuoteDef, QuoteMeta};
use crate::words;

const RUN_TTL: Duration = Duration::from_secs(2 * 60 * 60);
const MAX_ACTIVE_RUNS: usize = 10_000;
const MAX_EXTRA_CHARS: usize = 10;
const MAX_NET_WPM: u32 = 350;
const LAP_CHARS: f64 = 150.0;

struct RunRecord {
    words: Vec<String>,
    duration_secs: u16,
    story_chapter: Option<u8>,
    quote: Option<QuoteMeta>,
    created_at: Instant,
}

// ponytail: global Mutex<HashMap> for Phase 1 in-memory runs; replace with SQLite in Phase 3
pub struct RunStore {
    word_pool: Vec<&'static str>,
    quote_pool: Vec<QuoteDef>,
    runs: Mutex<HashMap<String, RunRecord>>,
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
            runs: Mutex::new(HashMap::new()),
            max_entries,
            ttl,
        }
    }

    pub fn create_run(&self, duration_secs: u16, now: Instant) -> Result<(String, Vec<String>), &'static str> {
        let count = words::batch_size(duration_secs).ok_or("duration_secs must be 30 or 60")?;
        let mut rng = rand::thread_rng();
        let batch = words::generate_batch(&self.word_pool, count, &mut rng);
        let mut id_bytes = [0u8; 16];
        rng.fill_bytes(&mut id_bytes);
        let run_id = hex_lower(&id_bytes);

        let mut map = self.runs.lock().unwrap_or_else(|e| e.into_inner());
        evict_stale_and_overflow(&mut map, now, self.ttl, self.max_entries);
        map.insert(
            run_id.clone(),
            RunRecord {
                words: batch.clone(),
                duration_secs,
                story_chapter: None,
                quote: None,
                created_at: now,
            },
        );
        Ok((run_id, batch))
    }

    pub fn create_story_run(&self, chapter_id: u8, passage: &str, now: Instant) -> (String, Vec<String>) {
        let batch: Vec<String> = passage.split_whitespace().map(str::to_string).collect();
        let mut rng = rand::thread_rng();
        let mut id_bytes = [0u8; 16];
        rng.fill_bytes(&mut id_bytes);
        let run_id = hex_lower(&id_bytes);

        let mut map = self.runs.lock().unwrap_or_else(|e| e.into_inner());
        evict_stale_and_overflow(&mut map, now, self.ttl, self.max_entries);
        map.insert(
            run_id.clone(),
            RunRecord {
                words: batch.clone(),
                duration_secs: 0,
                story_chapter: Some(chapter_id),
                quote: None,
                created_at: now,
            },
        );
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
        let mut id_bytes = [0u8; 16];
        rng.fill_bytes(&mut id_bytes);
        let run_id = hex_lower(&id_bytes);

        let mut map = self.runs.lock().unwrap_or_else(|e| e.into_inner());
        evict_stale_and_overflow(&mut map, now, self.ttl, self.max_entries);
        map.insert(
            run_id.clone(),
            RunRecord {
                words: batch.clone(),
                duration_secs: 0,
                story_chapter: None,
                quote: Some(meta.clone()),
                created_at: now,
            },
        );
        Ok((run_id, batch, meta))
    }

    fn take_run(&self, run_id: &str, now: Instant) -> Option<RunRecord> {
        let mut map = self.runs.lock().unwrap_or_else(|e| e.into_inner());
        let record = map.remove(run_id)?;
        if now.saturating_duration_since(record.created_at) > self.ttl {
            return None;
        }
        Some(record)
    }
}

fn evict_stale_and_overflow(
    map: &mut HashMap<String, RunRecord>,
    now: Instant,
    ttl: Duration,
    max_entries: usize,
) {
    map.retain(|_, rec| now.saturating_duration_since(rec.created_at) <= ttl);
    if map.len() < max_entries {
        return;
    }
    // ponytail: O(n log n) oldest-eviction only triggers at 10k active runs; swap to VecDeque/SQLite if cap is routinely hit
    let mut keys_by_age: Vec<(Instant, String)> = map
        .iter()
        .map(|(k, v)| (v.created_at, k.clone()))
        .collect();
    keys_by_age.sort_by_key(|(ts, _)| *ts);
    let to_remove = map.len() - max_entries + 1;
    for (_, key) in keys_by_age.into_iter().take(to_remove) {
        map.remove(&key);
    }
}

fn hex_lower(bytes: &[u8]) -> String {
    const HEX: &[u8; 16] = b"0123456789abcdef";
    let mut out = String::with_capacity(bytes.len() * 2);
    for &b in bytes {
        out.push(HEX[(b >> 4) as usize] as char);
        out.push(HEX[(b & 0x0f) as usize] as char);
    }
    out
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
    story_chapter: Option<u8>,
    #[serde(default)]
    quote_length: Option<String>,
    #[serde(default)]
    exclude_quote_id: Option<u32>,
}

#[derive(Serialize, Deserialize)]
pub struct StartRunResponse {
    pub run_id: String,
    pub duration_secs: u16,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub story_chapter: Option<u8>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub quote: Option<QuoteMeta>,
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
}

#[derive(Serialize)]
pub struct ErrorResponse {
    error: &'static str,
}

fn api_error(status: StatusCode, error: &'static str) -> (StatusCode, Json<ErrorResponse>) {
    (status, Json(ErrorResponse { error }))
}

pub async fn health() -> Json<HealthResponse> {
    Json(HealthResponse { status: "ok" })
}

pub async fn start_run(
    State(store): State<Arc<RunStore>>,
    State(db): State<Arc<Db>>,
    headers: HeaderMap,
    Json(req): Json<StartRunRequest>,
) -> Result<Response, (StatusCode, Json<ErrorResponse>)> {
    if let Some(ch_id) = req.story_chapter {
        let chapter = catalog::find_story_chapter(ch_id)
            .ok_or_else(|| api_error(StatusCode::BAD_REQUEST, "unknown story chapter"))?;
        let (unlocked, cookie) = db
            .run(move |db| {
                let (pid, cookie) = profile::ensure_player(db, &headers)
                    .map_err(|_| api_error(StatusCode::INTERNAL_SERVER_ERROR, "session error"))?;
                Ok((db.is_chapter_unlocked(&pid, ch_id), cookie))
            })
            .await?;
        if !unlocked {
            return Err(api_error(
                StatusCode::BAD_REQUEST,
                "complete the previous chapter to unlock this one",
            ));
        }
        let (run_id, words) = store.create_story_run(ch_id, chapter.passage, Instant::now());
        let mut res = (
            StatusCode::OK,
            Json(StartRunResponse {
                run_id,
                duration_secs: 0,
                story_chapter: Some(ch_id),
                quote: None,
                words,
            }),
        )
            .into_response();
        if let Some(c) = cookie {
            res.headers_mut().insert(SET_COOKIE, c);
        }
        return Ok(res);
    }

    if let Some(ref qlen) = req.quote_length {
        let (run_id, words, quote) = store
            .create_quote_run(qlen, req.exclude_quote_id, Instant::now())
            .map_err(|msg| api_error(StatusCode::BAD_REQUEST, msg))?;
        return Ok((
            StatusCode::OK,
            Json(StartRunResponse {
                run_id,
                duration_secs: 0,
                story_chapter: None,
                quote: Some(quote),
                words,
            }),
        )
            .into_response());
    }

    let (run_id, words) = store
        .create_run(req.duration_secs, Instant::now())
        .map_err(|msg| api_error(StatusCode::BAD_REQUEST, msg))?;
    Ok((
        StatusCode::OK,
        Json(StartRunResponse {
            run_id,
            duration_secs: req.duration_secs,
            story_chapter: None,
            quote: None,
            words,
        }),
    )
        .into_response())
}

pub async fn finish_run(
    State(store): State<Arc<RunStore>>,
    State(db): State<Arc<Db>>,
    headers: HeaderMap,
    Json(req): Json<FinishRunRequest>,
) -> Result<Response, (StatusCode, Json<ErrorResponse>)> {
    let record = store
        .take_run(&req.run_id, Instant::now())
        .ok_or_else(|| api_error(StatusCode::NOT_FOUND, "run not found or expired"))?;
    let mut scored = score_run(&record.words, record.duration_secs, &req)
        .map_err(|msg| api_error(StatusCode::BAD_REQUEST, msg))?;

    let run_mode: Option<&'static str> = if record.story_chapter.is_some() {
        Some("story")
    } else if record.quote.is_some() {
        Some("quote")
    } else {
        None
    };

    let duration_secs = record.duration_secs;
    let story_chapter = record.story_chapter;
    let all_done = req.completed_words.len() == record.words.len();
    scored.quote = record.quote;

    let (scored, cookie) = db
        .run(move |db| {
            let (pid, cookie) = profile::ensure_player(db, &headers)
                .map_err(|_| api_error(StatusCode::INTERNAL_SERVER_ERROR, "session error"))?;
            if let Ok(outcome) = db.credit_run_reward(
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
            ) {
                scored.points_awarded = outcome.points_awarded;
                scored.house_bonus_pct = outcome.house_bonus_pct;
                scored.house_bonus_points = outcome.house_bonus_points;
                scored.daily_bonus_points = outcome.daily_bonus_points;
                scored.streak_days = outcome.streak_days;
                scored.total_points = outcome.total_points;
            }

            if let Some(ch_id) = story_chapter {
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

    let mut res = (StatusCode::OK, Json(scored)).into_response();
    if let Some(c) = cookie {
        res.headers_mut().insert(SET_COOKIE, c);
    }
    Ok(res)
}

fn is_valid_typed_word(word: &str, target_len: usize) -> bool {
    word.len() <= target_len + MAX_EXTRA_CHARS && word.bytes().all(|b| (0x21..=0x7e).contains(&b))
}

// ponytail: Phase 1 trusts elapsed_ms within duration window & keystroke counts; Phase 3 economy should add start-ping/timing checks before persisting points
const POINTS_PER_CHAR: f64 = 1.2;

pub fn compute_base_points(correct_chars: u32, net_wpm: u32, accuracy: f64) -> u32 {
    if net_wpm == 0 || accuracy < 50.0 {
        0
    } else {
        (f64::from(correct_chars) * POINTS_PER_CHAR * (accuracy / 100.0))
            .round()
            .max(1.0) as u32
    }
}

pub fn score_run(
    target_words: &[String],
    duration_secs: u16,
    req: &FinishRunRequest,
) -> Result<FinishRunResponse, &'static str> {
    if req.completed_words.len() > target_words.len() {
        return Err("completed_words exceeds word list");
    }
    let finished_early = req.completed_words.len() == target_words.len();
    if finished_early && !req.current_word.is_empty() {
        return Err("current_word must be empty when all words are completed");
    }

    if duration_secs == 0 {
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
    let max_ks = if duration_secs == 0 {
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
    let mut wpm_correct_chars: u32 = 0;

    for (target, typed) in target_words.iter().zip(req.completed_words.iter()) {
        if !is_valid_typed_word(typed, target.len()) {
            return Err("invalid completed word");
        }
        let t_bytes = target.as_bytes();
        let y_bytes = typed.as_bytes();
        let common = t_bytes.len().min(y_bytes.len());
        for i in 0..common {
            if t_bytes[i] == y_bytes[i] {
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
            wpm_correct_chars += target.len() as u32 + 1;
        }
    }

    if !req.current_word.is_empty() {
        let target = &target_words[req.completed_words.len()];
        if !is_valid_typed_word(&req.current_word, target.len()) {
            return Err("invalid current word");
        }
        let t_bytes = target.as_bytes();
        let y_bytes = req.current_word.as_bytes();
        let common = t_bytes.len().min(y_bytes.len());
        for i in 0..common {
            if t_bytes[i] == y_bytes[i] {
                chars.correct += 1;
            } else {
                chars.incorrect += 1;
            }
        }
        if y_bytes.len() > t_bytes.len() {
            chars.extra += (y_bytes.len() - t_bytes.len()) as u32;
        }
        if target.starts_with(&req.current_word) {
            wpm_correct_chars += req.current_word.len() as u32;
        }
    }

    let minutes = if duration_secs == 0 || finished_early {
        req.elapsed_ms as f64 / 60_000.0
    } else {
        f64::from(duration_secs) / 60.0
    };

    let net_wpm = ((f64::from(wpm_correct_chars) / 5.0) / minutes).round() as u32;
    if net_wpm > MAX_NET_WPM {
        return Err("net_wpm exceeds sanity ceiling");
    }
    let raw_wpm = ((f64::from(total_ks) / 5.0) / minutes).round() as u32;
    let accuracy = if total_ks == 0 {
        0.0
    } else {
        ((f64::from(req.keystrokes.correct) / f64::from(total_ks)) * 1000.0).round() / 10.0
    };
    let laps = ((f64::from(wpm_correct_chars) / LAP_CHARS) * 100.0).round() / 100.0;
    let points_preview = compute_base_points(wpm_correct_chars, net_wpm, accuracy);

    Ok(FinishRunResponse {
        net_wpm,
        raw_wpm,
        accuracy,
        chars,
        laps,
        points_preview,
        points_awarded: points_preview,
        house_bonus_pct: 0,
        house_bonus_points: 0,
        daily_bonus_points: 0,
        streak_days: 0,
        total_points: 0,
        story: None,
        quote: None,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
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
                correct: 10,
                incorrect: 15,
            },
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
        let app = crate::build_app(
            Arc::new(RunStore::new()),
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

        let finish_payload = serde_json::json!({
            "run_id": started.run_id,
            "completed_words": [started.words[0], started.words[1]],
            "current_word": "",
            "elapsed_ms": 30000,
            "keystrokes": { "correct": 12, "incorrect": 0 }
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
        let app = crate::build_app(
            Arc::new(RunStore::new()),
            Arc::new(crate::rooms::RoomHub::new(Arc::clone(&db))),
            db,
            "static",
        );

        // Ch. 2 is locked initially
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

        // Start Ch. 1 -> receives passage words + guest cookie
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
        let cookie_hdr = start
            .headers()
            .get(SET_COOKIE)
            .unwrap()
            .to_str()
            .unwrap()
            .split(';')
            .next()
            .unwrap()
            .to_string();
        let started: StartRunResponse =
            serde_json::from_slice(&to_bytes(start.into_body(), usize::MAX).await.unwrap())
                .unwrap();
        assert_eq!(started.story_chapter, Some(1));
        assert_eq!(started.duration_secs, 0);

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
                    .header(axum::http::header::COOKIE, &cookie_hdr)
                    .body(Body::from(finish_payload))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(fin.status(), StatusCode::OK);
        let done: FinishRunResponse =
            serde_json::from_slice(&to_bytes(fin.into_body(), usize::MAX).await.unwrap()).unwrap();
        let story = done.story.expect("story summary present");
        assert!(story.cleared);
        assert!(story.first_clear);
        assert_eq!(story.stars, 3);
        assert_eq!(story.bonus_points, 80);
        assert_eq!(story.next_chapter_id, Some(2));

        // Now Ch. 2 is unlocked!
        let ch2 = app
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
    }

    #[tokio::test]
    async fn api_quote_run_start_finish_and_stats_mode_work() {
        let db = Arc::new(Db::open_in_memory().unwrap());
        let app = crate::build_app(
            Arc::new(RunStore::new()),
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
}
