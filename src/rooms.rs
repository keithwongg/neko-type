use std::collections::HashMap;
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use axum::extract::ws::{Message, WebSocket, WebSocketUpgrade};
use axum::extract::State;
use axum::http::HeaderMap;
use axum::response::IntoResponse;
use rand::Rng;
use serde::{Deserialize, Serialize};
use tokio::sync::broadcast;

use crate::bots::{self, BotState};
use crate::db::{self, Db};
use crate::profile;
use crate::quotes::{self, QuoteDef};
use crate::runs::{self, FinishRunRequest, Keystrokes};
use crate::words;

const CODE_ALPHABET: &[u8] = b"ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const CODE_LEN: usize = 6;
const PUBLIC_MAX_RACERS: usize = 4;
const DUEL_MAX_RACERS: usize = 2;
const PRIVATE_MAX_BOTS: usize = 3;
const DUEL_MAX_HP: u8 = 10;
const DUEL_ROUND_SECS: u16 = 10;
const DUEL_INTERMISSION_MS: u64 = 2_400;
const DUEL_NEXT_COUNTDOWN_SECS: u64 = 2;
const MAX_ACTIVE_ROOMS: usize = 500;
const MAX_WS_MSG_BYTES: usize = 64 * 1024;
const EMPTY_GRACE_SECS: u64 = 15;
const TICK_INTERVAL_MS: u64 = 150;
const LAP_CHARS: f64 = 150.0;

#[derive(Clone, Debug)]
enum Phase {
    Waiting {
        wait_deadline: Option<Instant>,
        empty_since: Option<Instant>,
    },
    Countdown {
        started_at: Instant,
        total_secs: u64,
        last_sec_sent: u8,
    },
    Racing {
        started_at: Instant,
        last_tick_at: Instant,
    },
    Collecting {
        started_at: Instant,
    },
    DuelIntermission {
        started_at: Instant,
        ko: bool,
    },
    Finished {
        empty_since: Option<Instant>,
    },
}

impl Phase {
    fn as_str(&self) -> &'static str {
        match self {
            Phase::Waiting { .. } => "waiting",
            Phase::Countdown { .. } => "countdown",
            Phase::Racing { .. } | Phase::Collecting { .. } => "racing",
            Phase::DuelIntermission { .. } => "duel_intermission",
            Phase::Finished { .. } => "finished",
        }
    }
}

#[derive(Clone, Debug)]
struct SubmittedScore {
    net_wpm: u32,
    raw_wpm: u32,
    accuracy: f64,
    laps: f64,
    points_preview: u32,
}

#[derive(Clone, Debug)]
struct Racer {
    id: String,
    player_id: Option<String>,
    name: String,
    cat_id: String,
    hat_id: Option<String>,
    necklace_id: Option<String>,
    is_bot: bool,
    connected: bool,
    chars: u32,
    wpm: u32,
    bot: Option<BotState>,
    submitted: Option<SubmittedScore>,
    hp: u8,
    rounds_won: u32,
    total_damage: u32,
    best_round_wpm: u32,
    total_wpm_sum: u32,
    total_acc_sum: f64,
    rounds_scored: u32,
}

struct RoomInner {
    code: String,
    is_public: bool,
    duration_secs: u16,
    race_style: String,
    phase: Phase,
    host_id: Option<String>,
    words: Vec<String>,
    max_chars: usize,
    round: u32,
    last_quote_id: Option<u32>,
    quote_source: Option<String>,
    racers: Vec<Racer>,
    next_racer_num: u32,
    last_results: Option<Vec<Standing>>,
}

impl RoomInner {
    fn is_duel(&self) -> bool {
        self.race_style == "duel"
    }

    fn public_cap(&self) -> usize {
        if self.is_duel() {
            DUEL_MAX_RACERS
        } else {
            PUBLIC_MAX_RACERS
        }
    }
}

pub struct Room {
    inner: Mutex<RoomInner>,
    tx: broadcast::Sender<String>,
}

struct HubInner {
    rooms: HashMap<String, Arc<Room>>,
    public_waiting: HashMap<(u16, String), String>,
}

// ponytail: single Mutex<HubInner> + per-room Mutex<RoomInner>; swap to sharded map only if 500-room cap becomes a bottleneck
pub struct RoomHub {
    db: Arc<Db>,
    word_pool: Vec<&'static str>,
    quote_pool: Vec<QuoteDef>,
    inner: Mutex<HubInner>,
    public_wait_secs: u64,
    countdown_secs: u64,
    collect_grace_ms: u64,
}

#[derive(Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
enum ClientMsg {
    JoinPublic {
        duration_secs: u16,
        name: String,
        cat_id: String,
        #[serde(default)]
        race_style: Option<String>,
    },
    CreatePrivate {
        duration_secs: u16,
        name: String,
        cat_id: String,
        #[serde(default)]
        race_style: Option<String>,
    },
    JoinPrivate {
        code: String,
        name: String,
        cat_id: String,
    },
    UpdateProfile {
        name: String,
        cat_id: String,
    },
    SetStyle {
        race_style: String,
    },
    AddBot,
    StartRace,
    Rematch,
    Progress {
        chars: u32,
        wpm: u32,
    },
    Submit {
        completed_words: Vec<String>,
        current_word: String,
        elapsed_ms: u64,
        keystrokes: Keystrokes,
    },
    Leave,
}

#[derive(Serialize, Clone)]
struct RacerSummary {
    id: String,
    name: String,
    cat_id: String,
    hat_id: Option<String>,
    necklace_id: Option<String>,
    is_bot: bool,
    chars: u32,
    wpm: u32,
    hp: u8,
    max_hp: u8,
    connected: bool,
}

#[derive(Serialize, Clone)]
struct TickRacer {
    id: String,
    chars: u32,
    wpm: u32,
}

#[derive(Serialize, Clone, Debug)]
pub struct DuelFighterResult {
    pub id: String,
    pub name: String,
    pub cat_id: String,
    pub hp: u8,
    pub max_hp: u8,
    pub net_wpm: u32,
    pub accuracy: f64,
}

#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct Standing {
    pub rank: usize,
    pub id: String,
    pub name: String,
    pub cat_id: String,
    pub hat_id: Option<String>,
    pub necklace_id: Option<String>,
    pub is_bot: bool,
    pub net_wpm: u32,
    pub raw_wpm: u32,
    pub accuracy: f64,
    pub laps: f64,
    pub points_preview: u32,
    pub connected: bool,
    #[serde(default)]
    pub hp: u8,
    #[serde(default)]
    pub rounds_won: u32,
}

#[derive(Serialize)]
#[serde(tag = "type", rename_all = "snake_case")]
enum ServerMsg {
    Welcome {
        you_id: String,
    },
    RoomState {
        code: String,
        is_public: bool,
        duration_secs: u16,
        race_style: String,
        phase: &'static str,
        host_id: Option<String>,
        wait_remaining_ms: u64,
        countdown_secs: u8,
        round: u32,
        #[serde(skip_serializing_if = "Option::is_none")]
        quote_source: Option<String>,
        words: Option<Vec<String>>,
        racers: Vec<RacerSummary>,
    },
    RaceTick {
        remaining_ms: u64,
        racers: Vec<TickRacer>,
    },
    RaceEnding,
    DuelRoundResult {
        round: u32,
        winner_id: Option<String>,
        loser_id: Option<String>,
        damage: u8,
        crit: bool,
        ko: bool,
        fighters: Vec<DuelFighterResult>,
    },
    RaceResults {
        standings: Vec<Standing>,
    },
    Error {
        message: String,
    },
}

fn to_json(msg: &ServerMsg) -> String {
    serde_json::to_string(msg).expect("ServerMsg serialization cannot fail")
}

fn sanitize_name(raw: &str) -> String {
    let cleaned: String = raw
        .trim()
        .chars()
        .filter(|c| !c.is_control())
        .take(16)
        .collect();
    if cleaned.is_empty() {
        "Neko".to_string()
    } else {
        cleaned
    }
}

fn sanitize_style(raw: Option<&str>) -> String {
    match raw {
        Some("track") => "track".to_string(),
        Some("beach") => "beach".to_string(),
        Some("city") => "city".to_string(),
        Some("duel") => "duel".to_string(),
        _ => "space".to_string(),
    }
}

fn sanitize_multi_style(raw: &str) -> String {
    match raw {
        "track" => "track".to_string(),
        "beach" => "beach".to_string(),
        "city" => "city".to_string(),
        _ => "space".to_string(),
    }
}

fn gen_code<R: Rng + ?Sized>(rng: &mut R) -> String {
    (0..CODE_LEN)
        .map(|_| CODE_ALPHABET[rng.gen_range(0..CODE_ALPHABET.len())] as char)
        .collect()
}

fn room_state_json(inner: &RoomInner, now: Instant) -> String {
    let wait_remaining_ms = match inner.phase {
        Phase::Waiting {
            wait_deadline: Some(dl),
            ..
        } => dl.saturating_duration_since(now).as_millis() as u64,
        _ => 0,
    };
    let countdown_secs = match inner.phase {
        Phase::Countdown {
            started_at,
            total_secs,
            ..
        } => {
            let elapsed = now.saturating_duration_since(started_at).as_secs();
            total_secs.saturating_sub(elapsed).min(255) as u8
        }
        _ => 0,
    };
    let words = match inner.phase {
        Phase::Countdown { .. } | Phase::Racing { .. } | Phase::Collecting { .. } => {
            Some(inner.words.clone())
        }
        _ => None,
    };
    let racers = inner
        .racers
        .iter()
        .map(|r| RacerSummary {
            id: r.id.clone(),
            name: r.name.clone(),
            cat_id: r.cat_id.clone(),
            hat_id: r.hat_id.clone(),
            necklace_id: r.necklace_id.clone(),
            is_bot: r.is_bot,
            chars: r.chars,
            wpm: r.wpm,
            hp: r.hp,
            max_hp: DUEL_MAX_HP,
            connected: r.connected,
        })
        .collect();

    to_json(&ServerMsg::RoomState {
        code: inner.code.clone(),
        is_public: inner.is_public,
        duration_secs: inner.duration_secs,
        race_style: inner.race_style.clone(),
        phase: inner.phase.as_str(),
        host_id: inner.host_id.clone(),
        wait_remaining_ms,
        countdown_secs,
        round: inner.round,
        quote_source: inner.quote_source.clone(),
        words,
        racers,
    })
}

fn start_countdown_locked(
    inner: &mut RoomInner,
    now: Instant,
    word_pool: &[&str],
    quote_pool: &[QuoteDef],
    countdown_total: u64,
) -> String {
    let mut rng = rand::thread_rng();
    let total_secs = if inner.is_duel() {
        if inner.round == 0 {
            inner.round = 1;
            for r in inner.racers.iter_mut() {
                r.hp = DUEL_MAX_HP;
                r.rounds_won = 0;
                r.total_damage = 0;
                r.best_round_wpm = 0;
                r.total_wpm_sum = 0;
                r.total_acc_sum = 0.0;
                r.rounds_scored = 0;
            }
        }
        let q = quotes::pick_quote(quote_pool, "short", inner.last_quote_id, &mut rng)
            .expect("short quotes always exist");
        inner.last_quote_id = Some(q.id);
        inner.quote_source = Some(q.source.clone());
        let batch: Vec<String> = q.text.split_whitespace().map(str::to_string).collect();
        inner.max_chars = batch.iter().map(|w| w.len() + 1).sum();
        inner.words = batch;
        inner.last_results = None;

        for r in inner.racers.iter_mut() {
            r.chars = 0;
            r.wpm = 0;
            r.submitted = None;
            if r.is_bot {
                r.bot = Some(bots::new_duel_bot_state(&mut rng));
            }
        }
        if inner.round == 1 {
            countdown_total
        } else {
            DUEL_NEXT_COUNTDOWN_SECS.min(countdown_total)
        }
    } else {
        let count = words::batch_size(inner.duration_secs).unwrap_or(180);
        let batch = words::generate_batch(word_pool, count, &mut rng);
        inner.max_chars = batch.iter().map(|w| w.len() + 1).sum();
        inner.words = batch;
        inner.quote_source = None;
        inner.last_results = None;

        for (idx, r) in inner.racers.iter_mut().enumerate() {
            r.chars = 0;
            r.wpm = 0;
            r.submitted = None;
            if r.is_bot {
                r.bot = Some(bots::new_bot_state(idx, &mut rng));
            }
        }
        countdown_total
    };

    inner.phase = Phase::Countdown {
        started_at: now,
        total_secs,
        last_sec_sent: total_secs as u8,
    };
    room_state_json(inner, now)
}

fn spawn_bot_locked(inner: &mut RoomInner) {
    let mut rng = rand::thread_rng();
    let existing_names: Vec<&str> = inner.racers.iter().map(|r| r.name.as_str()).collect();
    let existing_cats: Vec<&str> = inner.racers.iter().map(|r| r.cat_id.as_str()).collect();
    let (name, cat_id) = bots::pick_bot_identity(&existing_names, &existing_cats, &mut rng);
    inner.next_racer_num += 1;
    let id = format!("b{}", inner.next_racer_num);
    let slot_idx = inner.racers.len();
    let bot = if inner.is_duel() {
        bots::new_duel_bot_state(&mut rng)
    } else {
        bots::new_bot_state(slot_idx, &mut rng)
    };
    inner.racers.push(Racer {
        id,
        player_id: None,
        name,
        cat_id,
        hat_id: None,
        necklace_id: None,
        is_bot: true,
        connected: true,
        chars: 0,
        wpm: 0,
        bot: Some(bot),
        submitted: None,
        hp: DUEL_MAX_HP,
        rounds_won: 0,
        total_damage: 0,
        best_round_wpm: 0,
        total_wpm_sum: 0,
        total_acc_sum: 0.0,
        rounds_scored: 0,
    });
}

fn finalize_race_locked(inner: &mut RoomInner, now: Instant, db: &Db) -> String {
    let minutes = f64::from(inner.duration_secs) / 60.0;
    let mut standings: Vec<Standing> = inner
        .racers
        .iter()
        .map(|r| {
            if let Some(ref bot) = r.bot {
                let s = bots::finalize_bot_score(bot, inner.duration_secs);
                Standing {
                    rank: 0,
                    id: r.id.clone(),
                    name: r.name.clone(),
                    cat_id: r.cat_id.clone(),
                    hat_id: None,
                    necklace_id: None,
                    is_bot: true,
                    net_wpm: s.net_wpm,
                    raw_wpm: s.raw_wpm,
                    accuracy: s.accuracy,
                    laps: s.laps,
                    points_preview: s.points_preview,
                    connected: true,
                    hp: 0,
                    rounds_won: 0,
                }
            } else if let Some(ref sub) = r.submitted {
                Standing {
                    rank: 0,
                    id: r.id.clone(),
                    name: r.name.clone(),
                    cat_id: r.cat_id.clone(),
                    hat_id: r.hat_id.clone(),
                    necklace_id: r.necklace_id.clone(),
                    is_bot: false,
                    net_wpm: sub.net_wpm,
                    raw_wpm: sub.raw_wpm,
                    accuracy: sub.accuracy,
                    laps: sub.laps,
                    points_preview: sub.points_preview,
                    connected: r.connected,
                    hp: 0,
                    rounds_won: 0,
                }
            } else {
                let net_wpm = ((f64::from(r.chars) / 5.0) / minutes).round() as u32;
                let laps = ((f64::from(r.chars) / LAP_CHARS) * 100.0).round() / 100.0;
                Standing {
                    rank: 0,
                    id: r.id.clone(),
                    name: r.name.clone(),
                    cat_id: r.cat_id.clone(),
                    hat_id: r.hat_id.clone(),
                    necklace_id: r.necklace_id.clone(),
                    is_bot: false,
                    net_wpm: net_wpm.min(350),
                    raw_wpm: r.wpm.min(350),
                    accuracy: 0.0,
                    laps,
                    points_preview: 0,
                    connected: r.connected,
                    hp: 0,
                    rounds_won: 0,
                }
            }
        })
        .collect();

    standings.sort_by(|a, b| {
        b.net_wpm
            .cmp(&a.net_wpm)
            .then_with(|| b.accuracy.total_cmp(&a.accuracy))
            .then_with(|| b.raw_wpm.cmp(&a.raw_wpm))
    });

    let multi = standings.len() >= 2;
    let today_days = db::utc_days_now();
    for (idx, s) in standings.iter_mut().enumerate() {
        s.rank = idx + 1;
        if multi && s.net_wpm > 0 && s.accuracy >= 50.0 {
            let bonus = match s.rank {
                1 => 15,
                2 => 8,
                3 => 4,
                _ => 0,
            };
            s.points_preview = s.points_preview.saturating_add(bonus);
        }
        if !s.is_bot {
            if let Some(racer) = inner.racers.iter().find(|r| r.id == s.id) {
                if let (Some(ref pid), Some(_)) = (&racer.player_id, &racer.submitted) {
                    if let Ok(outcome) = db.credit_run_reward(
                        pid,
                        s.points_preview,
                        db::RunLogInput {
                            source: "battle",
                            mode: None,
                            duration_secs: inner.duration_secs,
                            net_wpm: s.net_wpm,
                            raw_wpm: s.raw_wpm,
                            accuracy: s.accuracy,
                            laps: s.laps,
                            cat_id: Some(&s.cat_id),
                        },
                        today_days,
                    ) {
                        s.points_preview = outcome.points_awarded;
                    }
                }
            }
        }
    }

    let empty_since = if inner.racers.iter().any(|r| !r.is_bot && r.connected) {
        None
    } else {
        Some(now)
    };
    inner.phase = Phase::Finished { empty_since };
    inner.last_results = Some(standings.clone());
    to_json(&ServerMsg::RaceResults { standings })
}

fn resolve_duel_round_locked(inner: &mut RoomInner, now: Instant, round_elapsed_secs: f64) -> String {
    let mut scores: Vec<(u32, f64)> = Vec::with_capacity(inner.racers.len());
    for r in inner.racers.iter_mut() {
        let (wpm, acc) = if let Some(ref sub) = r.submitted {
            (sub.net_wpm, sub.accuracy)
        } else if let Some(ref bot) = r.bot {
            let s = bots::finalize_bot_score_with_elapsed(
                bot,
                round_elapsed_secs.min(f64::from(inner.duration_secs)),
                inner.duration_secs,
            );
            (s.net_wpm, s.accuracy)
        } else {
            let mins = round_elapsed_secs.max(1.0) / 60.0;
            let est = ((f64::from(r.chars) / 5.0) / mins).round() as u32;
            (est.min(350), 0.0)
        };
        r.rounds_scored += 1;
        r.total_wpm_sum = r.total_wpm_sum.saturating_add(wpm);
        r.total_acc_sum += acc;
        r.best_round_wpm = r.best_round_wpm.max(wpm);
        scores.push((wpm, acc));
    }

    let mut winner_id: Option<String> = None;
    let mut loser_id: Option<String> = None;
    let mut damage: u8 = 0;
    let mut crit = false;

    if inner.racers.len() >= 2 {
        let (w0, a0) = scores[0];
        let (w1, a1) = scores[1];
        let outcome = if w0 == 0 && w1 == 0 {
            None
        } else if w0 != w1 {
            if w0 > w1 { Some((0usize, 1usize)) } else { Some((1usize, 0usize)) }
        } else if (a0 - a1).abs() >= 0.05 {
            if a0 > a1 { Some((0usize, 1usize)) } else { Some((1usize, 0usize)) }
        } else {
            None
        };

        if let Some((wi, li)) = outcome {
            let (win_wpm, win_acc) = scores[wi];
            crit = win_acc >= 100.0 && win_wpm > 0;
            damage = if crit { 2 } else { 1 };
            inner.racers[wi].rounds_won += 1;
            inner.racers[wi].total_damage += u32::from(damage);
            inner.racers[li].hp = inner.racers[li].hp.saturating_sub(damage);
            winner_id = Some(inner.racers[wi].id.clone());
            loser_id = Some(inner.racers[li].id.clone());
        }
    }

    let ko = inner.racers.iter().any(|r| r.hp == 0);
    let fighters: Vec<DuelFighterResult> = inner
        .racers
        .iter()
        .zip(scores.iter())
        .map(|(r, (wpm, acc))| DuelFighterResult {
            id: r.id.clone(),
            name: r.name.clone(),
            cat_id: r.cat_id.clone(),
            hp: r.hp,
            max_hp: DUEL_MAX_HP,
            net_wpm: *wpm,
            accuracy: (*acc * 10.0).round() / 10.0,
        })
        .collect();

    inner.phase = Phase::DuelIntermission { started_at: now, ko };
    to_json(&ServerMsg::DuelRoundResult {
        round: inner.round,
        winner_id,
        loser_id,
        damage,
        crit,
        ko,
        fighters,
    })
}

fn finalize_duel_match_locked(inner: &mut RoomInner, now: Instant, db: &Db) -> String {
    let mut standings: Vec<Standing> = inner
        .racers
        .iter()
        .map(|r| {
            let avg_wpm = if r.rounds_scored > 0 {
                (f64::from(r.total_wpm_sum) / f64::from(r.rounds_scored)).round() as u32
            } else {
                0
            };
            let avg_acc = if r.rounds_scored > 0 {
                ((r.total_acc_sum / f64::from(r.rounds_scored)) * 10.0).round() / 10.0
            } else {
                0.0
            };
            let base_pts = if avg_wpm == 0 || avg_acc < 50.0 {
                0
            } else {
                (f64::from(avg_wpm) * (avg_acc / 100.0)).round().max(1.0) as u32
            };
            Standing {
                rank: 0,
                id: r.id.clone(),
                name: r.name.clone(),
                cat_id: r.cat_id.clone(),
                hat_id: r.hat_id.clone(),
                necklace_id: r.necklace_id.clone(),
                is_bot: r.is_bot,
                net_wpm: avg_wpm,
                raw_wpm: r.best_round_wpm,
                accuracy: avg_acc,
                laps: 0.0,
                points_preview: base_pts,
                connected: r.connected,
                hp: r.hp,
                rounds_won: r.rounds_won,
            }
        })
        .collect();

    standings.sort_by(|a, b| {
        b.hp.cmp(&a.hp)
            .then_with(|| b.rounds_won.cmp(&a.rounds_won))
            .then_with(|| b.net_wpm.cmp(&a.net_wpm))
    });

    let today_days = db::utc_days_now();
    for (idx, s) in standings.iter_mut().enumerate() {
        s.rank = idx + 1;
        if s.rank == 1 && s.hp > 0 {
            s.points_preview = s.points_preview.saturating_add(30);
        } else if s.rounds_won > 0 {
            s.points_preview = s.points_preview.saturating_add(10);
        }
        if !s.is_bot && s.net_wpm > 0 {
            if let Some(racer) = inner.racers.iter().find(|r| r.id == s.id) {
                if let Some(ref pid) = racer.player_id {
                    if let Ok(outcome) = db.credit_run_reward(
                        pid,
                        s.points_preview,
                        db::RunLogInput {
                            source: "battle",
                            mode: Some("duel"),
                            duration_secs: 0,
                            net_wpm: s.net_wpm,
                            raw_wpm: s.raw_wpm.max(s.net_wpm),
                            accuracy: s.accuracy,
                            laps: 0.0,
                            cat_id: Some(&s.cat_id),
                        },
                        today_days,
                    ) {
                        s.points_preview = outcome.points_awarded;
                    }
                }
            }
        }
    }

    let empty_since = if inner.racers.iter().any(|r| !r.is_bot && r.connected) {
        None
    } else {
        Some(now)
    };
    inner.phase = Phase::Finished { empty_since };
    inner.last_results = Some(standings.clone());
    to_json(&ServerMsg::RaceResults { standings })
}

struct TickAction {
    broadcasts: Vec<String>,
    clear_public_key: Option<(u16, String)>,
    prune_room: bool,
}

impl Room {
    fn tick(
        &self,
        now: Instant,
        word_pool: &[&str],
        quote_pool: &[QuoteDef],
        countdown_total: u64,
        collect_grace_ms: u64,
        db: &Db,
    ) -> TickAction {
        let mut inner = self.inner.lock().unwrap_or_else(|e| e.into_inner());
        let mut action = TickAction {
            broadcasts: Vec::new(),
            clear_public_key: None,
            prune_room: false,
        };

        let connected_humans = inner.racers.iter().filter(|r| !r.is_bot && r.connected).count();

        match inner.phase.clone() {
            Phase::Waiting {
                wait_deadline,
                empty_since,
            } => {
                if connected_humans == 0 {
                    if inner.is_public
                        || empty_since
                            .map(|t| now.saturating_duration_since(t) >= Duration::from_secs(EMPTY_GRACE_SECS))
                            .unwrap_or(true)
                    {
                        action.prune_room = true;
                        if inner.is_public {
                            action.clear_public_key =
                                Some((inner.duration_secs, inner.race_style.clone()));
                        }
                    }
                    return action;
                }
                if let Some(deadline) = wait_deadline {
                    if now >= deadline {
                        let cap = inner.public_cap();
                        while inner.racers.len() < cap {
                            spawn_bot_locked(&mut inner);
                        }
                        action.clear_public_key =
                            Some((inner.duration_secs, inner.race_style.clone()));
                        action.broadcasts.push(start_countdown_locked(
                            &mut inner,
                            now,
                            word_pool,
                            quote_pool,
                            countdown_total,
                        ));
                    }
                }
            }
            Phase::Countdown {
                started_at,
                total_secs,
                last_sec_sent,
            } => {
                if connected_humans == 0 {
                    action.prune_room = true;
                    return action;
                }
                let elapsed = now.saturating_duration_since(started_at).as_secs();
                if elapsed >= total_secs {
                    inner.phase = Phase::Racing {
                        started_at: now,
                        last_tick_at: now,
                    };
                    action.broadcasts.push(room_state_json(&inner, now));
                } else {
                    let rem = (total_secs - elapsed) as u8;
                    if rem < last_sec_sent {
                        inner.phase = Phase::Countdown {
                            started_at,
                            total_secs,
                            last_sec_sent: rem,
                        };
                        action.broadcasts.push(room_state_json(&inner, now));
                    }
                }
            }
            Phase::Racing {
                started_at,
                last_tick_at,
            } => {
                if connected_humans == 0 {
                    action.prune_room = true;
                    return action;
                }
                let elapsed = now.saturating_duration_since(started_at);
                let dt = now.saturating_duration_since(last_tick_at).as_secs_f64();
                let elapsed_secs = elapsed.as_secs_f64();
                let max_chars = inner.max_chars;
                let is_duel = inner.is_duel();
                let dur_secs = inner.duration_secs;

                for r in inner.racers.iter_mut() {
                    if let Some(ref mut bot) = r.bot {
                        if r.submitted.is_none() {
                            let (chars, wpm) = bots::step_bot(bot, elapsed_secs, dt, max_chars);
                            r.chars = chars;
                            r.wpm = wpm;
                            if is_duel && max_chars > 0 && usize::try_from(chars).unwrap_or(0) >= max_chars {
                                let s = bots::finalize_bot_score_with_elapsed(bot, elapsed_secs, dur_secs);
                                r.submitted = Some(SubmittedScore {
                                    net_wpm: s.net_wpm,
                                    raw_wpm: s.raw_wpm,
                                    accuracy: s.accuracy,
                                    laps: s.laps,
                                    points_preview: s.points_preview,
                                });
                            }
                        }
                    }
                }

                let all_duel_finished_early = is_duel
                    && inner
                        .racers
                        .iter()
                        .filter(|r| r.is_bot || r.connected)
                        .all(|r| r.submitted.is_some());

                let dur_ms = u64::from(inner.duration_secs) * 1000;
                let elapsed_ms = elapsed.as_millis() as u64;
                if all_duel_finished_early {
                    action.broadcasts.push(resolve_duel_round_locked(
                        &mut inner,
                        now,
                        elapsed_secs,
                    ));
                } else if elapsed_ms >= dur_ms {
                    inner.phase = Phase::Collecting { started_at: now };
                    action.broadcasts.push(to_json(&ServerMsg::RaceEnding));
                } else {
                    inner.phase = Phase::Racing {
                        started_at,
                        last_tick_at: now,
                    };
                    let tick_msg = to_json(&ServerMsg::RaceTick {
                        remaining_ms: dur_ms - elapsed_ms,
                        racers: inner
                            .racers
                            .iter()
                            .map(|r| TickRacer {
                                id: r.id.clone(),
                                chars: r.chars,
                                wpm: r.wpm,
                            })
                            .collect(),
                    });
                    action.broadcasts.push(tick_msg);
                }
            }
            Phase::Collecting { started_at } => {
                let all_submitted = inner
                    .racers
                    .iter()
                    .filter(|r| !r.is_bot && r.connected)
                    .all(|r| r.submitted.is_some());
                let timed_out =
                    now.saturating_duration_since(started_at).as_millis() as u64 >= collect_grace_ms;
                if all_submitted || timed_out {
                    if inner.is_duel() {
                        let dur = f64::from(inner.duration_secs);
                        action
                            .broadcasts
                            .push(resolve_duel_round_locked(&mut inner, now, dur));
                    } else {
                        action.broadcasts.push(finalize_race_locked(&mut inner, now, db));
                    }
                }
            }
            Phase::DuelIntermission { started_at, ko } => {
                if connected_humans == 0 {
                    action.prune_room = true;
                    return action;
                }
                if now.saturating_duration_since(started_at).as_millis() as u64 >= DUEL_INTERMISSION_MS {
                    if ko {
                        action
                            .broadcasts
                            .push(finalize_duel_match_locked(&mut inner, now, db));
                    } else {
                        inner.round += 1;
                        action.broadcasts.push(start_countdown_locked(
                            &mut inner,
                            now,
                            word_pool,
                            quote_pool,
                            countdown_total,
                        ));
                    }
                }
            }
            Phase::Finished { empty_since } => {
                if connected_humans == 0
                    && empty_since
                        .map(|t| now.saturating_duration_since(t) >= Duration::from_secs(EMPTY_GRACE_SECS))
                        .unwrap_or(true)
                {
                    action.prune_room = true;
                }
            }
        }

        action
    }
}

type JoinResult = Result<(Arc<Room>, String, broadcast::Receiver<String>, Vec<String>), &'static str>;

impl RoomHub {
    pub fn new(db: Arc<Db>) -> Self {
        Self::with_timings(db, 15, 3, 2500)
    }

    pub fn with_timings(
        db: Arc<Db>,
        public_wait_secs: u64,
        countdown_secs: u64,
        collect_grace_ms: u64,
    ) -> Self {
        Self {
            db,
            word_pool: words::load_words(),
            quote_pool: quotes::load_quotes(),
            inner: Mutex::new(HubInner {
                rooms: HashMap::new(),
                public_waiting: HashMap::new(),
            }),
            public_wait_secs,
            countdown_secs,
            collect_grace_ms,
        }
    }

    fn resolve_human_cat(
        &self,
        player_id: Option<&str>,
        raw: &str,
    ) -> (String, Option<String>, Option<String>) {
        let cat_id = if raw == "mochi" {
            "mochi".to_string()
        } else if let Some(pid) = player_id {
            if self.db.owns_cat(pid, raw) {
                raw.to_string()
            } else {
                "mochi".to_string()
            }
        } else {
            "mochi".to_string()
        };
        let (hat_id, necklace_id) = player_id
            .map(|pid| self.db.get_cat_outfit(pid, &cat_id))
            .unwrap_or((None, None));
        (cat_id, hat_id, necklace_id)
    }

    pub fn is_active_private_room(&self, code: &str) -> bool {
        let room = {
            let hub = self.inner.lock().unwrap_or_else(|e| e.into_inner());
            hub.rooms.get(code).cloned()
        };
        let Some(room) = room else { return false };
        let inner = room.inner.lock().unwrap_or_else(|e| e.into_inner());
        !inner.is_public
    }

    fn spawn_ticker(self: &Arc<Self>, code: String, room: Arc<Room>) {
        let hub = Arc::clone(self);
        tokio::spawn(async move {
            let mut interval = tokio::time::interval(Duration::from_millis(TICK_INTERVAL_MS));
            loop {
                interval.tick().await;
                let action = room.tick(
                    Instant::now(),
                    &hub.word_pool,
                    &hub.quote_pool,
                    hub.countdown_secs,
                    hub.collect_grace_ms,
                    &hub.db,
                );
                for msg in action.broadcasts {
                    let _ = room.tx.send(msg);
                }
                if action.clear_public_key.is_some() || action.prune_room {
                    let mut h = hub.inner.lock().unwrap_or_else(|e| e.into_inner());
                    if let Some(key) = action.clear_public_key {
                        if h.public_waiting.get(&key).map(String::as_str) == Some(code.as_str()) {
                            h.public_waiting.remove(&key);
                        }
                    }
                    if action.prune_room {
                        h.rooms.remove(&code);
                        break;
                    }
                }
            }
        });
    }

    fn create_room_locked(
        &self,
        hub: &mut HubInner,
        is_public: bool,
        duration_secs: u16,
        race_style: String,
        now: Instant,
    ) -> Result<(String, Arc<Room>), &'static str> {
        if hub.rooms.len() >= MAX_ACTIVE_ROOMS {
            return Err("server is at room capacity, try again shortly");
        }
        let mut rng = rand::thread_rng();
        let mut code = gen_code(&mut rng);
        while hub.rooms.contains_key(&code) {
            code = gen_code(&mut rng);
        }
        let (tx, _) = broadcast::channel(64);
        let wait_deadline = if is_public {
            Some(now + Duration::from_secs(self.public_wait_secs))
        } else {
            None
        };
        let room = Arc::new(Room {
            inner: Mutex::new(RoomInner {
                code: code.clone(),
                is_public,
                duration_secs,
                race_style: race_style.clone(),
                phase: Phase::Waiting {
                    wait_deadline,
                    empty_since: None,
                },
                host_id: None,
                words: Vec::new(),
                max_chars: 0,
                round: 0,
                last_quote_id: None,
                quote_source: None,
                racers: Vec::new(),
                next_racer_num: 0,
                last_results: None,
            }),
            tx,
        });
        hub.rooms.insert(code.clone(), Arc::clone(&room));
        if is_public {
            hub.public_waiting
                .insert((duration_secs, race_style), code.clone());
        }
        Ok((code, room))
    }

    pub fn join_public(
        self: &Arc<Self>,
        duration_secs: u16,
        player_id: Option<String>,
        name: &str,
        cat_id: &str,
        race_style: Option<&str>,
        spawn_ticker: bool,
    ) -> JoinResult {
        let style = sanitize_style(race_style);
        let eff_duration = if style == "duel" {
            DUEL_ROUND_SECS
        } else {
            if words::batch_size(duration_secs).is_none() {
                return Err("duration_secs must be 30 or 60");
            }
            duration_secs
        };
        let (safe_cat, hat_id, necklace_id) = self.resolve_human_cat(player_id.as_deref(), cat_id);
        let bucket_key = (eff_duration, style.clone());
        let now = Instant::now();

        // Try existing open public room matching duration + race style
        let existing = {
            let hub = self.inner.lock().unwrap_or_else(|e| e.into_inner());
            hub.public_waiting
                .get(&bucket_key)
                .and_then(|c| hub.rooms.get(c))
                .cloned()
        };

        if let Some(room) = existing {
            let mut inner = room.inner.lock().unwrap_or_else(|e| e.into_inner());
            let cap = inner.public_cap();
            if matches!(inner.phase, Phase::Waiting { .. }) && inner.racers.len() < cap {
                let rx = room.tx.subscribe();
                let racer_id = add_human_locked(&mut inner, player_id, name, &safe_cat, hat_id, necklace_id);
                let full = inner.racers.len() >= cap;
                let state_msg = if full {
                    start_countdown_locked(
                        &mut inner,
                        now,
                        &self.word_pool,
                        &self.quote_pool,
                        self.countdown_secs,
                    )
                } else {
                    room_state_json(&inner, now)
                };
                let code = inner.code.clone();
                drop(inner);

                if full {
                    let mut hub = self.inner.lock().unwrap_or_else(|e| e.into_inner());
                    if hub.public_waiting.get(&bucket_key).map(String::as_str)
                        == Some(code.as_str())
                    {
                        hub.public_waiting.remove(&bucket_key);
                    }
                }
                let _ = room.tx.send(state_msg.clone());
                return Ok((
                    room,
                    racer_id.clone(),
                    rx,
                    vec![to_json(&ServerMsg::Welcome { you_id: racer_id }), state_msg],
                ));
            }
        }

        // Open a fresh public room
        let (code, room) = {
            let mut hub = self.inner.lock().unwrap_or_else(|e| e.into_inner());
            self.create_room_locked(&mut hub, true, eff_duration, style, now)?
        };
        let rx = room.tx.subscribe();
        let (racer_id, state_msg) = {
            let mut inner = room.inner.lock().unwrap_or_else(|e| e.into_inner());
            let id = add_human_locked(&mut inner, player_id, name, &safe_cat, hat_id, necklace_id);
            let msg = room_state_json(&inner, now);
            (id, msg)
        };
        if spawn_ticker {
            self.spawn_ticker(code, Arc::clone(&room));
        }
        Ok((
            room,
            racer_id.clone(),
            rx,
            vec![to_json(&ServerMsg::Welcome { you_id: racer_id }), state_msg],
        ))
    }

    pub fn create_private(
        self: &Arc<Self>,
        duration_secs: u16,
        player_id: Option<String>,
        name: &str,
        cat_id: &str,
        race_style: Option<&str>,
        spawn_ticker: bool,
    ) -> JoinResult {
        let style = sanitize_style(race_style);
        let eff_duration = if style == "duel" {
            DUEL_ROUND_SECS
        } else {
            if words::batch_size(duration_secs).is_none() {
                return Err("duration_secs must be 30 or 60");
            }
            duration_secs
        };
        let (safe_cat, hat_id, necklace_id) = self.resolve_human_cat(player_id.as_deref(), cat_id);
        let now = Instant::now();
        let (code, room) = {
            let mut hub = self.inner.lock().unwrap_or_else(|e| e.into_inner());
            self.create_room_locked(&mut hub, false, eff_duration, style, now)?
        };
        let rx = room.tx.subscribe();
        let (racer_id, state_msg) = {
            let mut inner = room.inner.lock().unwrap_or_else(|e| e.into_inner());
            let id = add_human_locked(&mut inner, player_id, name, &safe_cat, hat_id, necklace_id);
            inner.host_id = Some(id.clone());
            let msg = room_state_json(&inner, now);
            (id, msg)
        };
        if spawn_ticker {
            self.spawn_ticker(code, Arc::clone(&room));
        }
        Ok((
            room,
            racer_id.clone(),
            rx,
            vec![to_json(&ServerMsg::Welcome { you_id: racer_id }), state_msg],
        ))
    }

    pub fn join_private(
        self: &Arc<Self>,
        raw_code: &str,
        player_id: Option<String>,
        name: &str,
        cat_id: &str,
    ) -> JoinResult {
        let code = raw_code.trim().to_ascii_uppercase();
        let (safe_cat, hat_id, necklace_id) = self.resolve_human_cat(player_id.as_deref(), cat_id);
        let room = {
            let hub = self.inner.lock().unwrap_or_else(|e| e.into_inner());
            hub.rooms.get(&code).cloned()
        }
        .ok_or("room not found or expired")?;

        let now = Instant::now();
        let mut inner = room.inner.lock().unwrap_or_else(|e| e.into_inner());
        if inner.is_public {
            return Err("room not found or expired");
        }
        match inner.phase {
            Phase::Waiting {
                ref mut empty_since,
                ..
            }
            | Phase::Finished {
                ref mut empty_since,
            } => {
                *empty_since = None;
            }
            _ => return Err("room is currently mid-race — wait for the next round"),
        }
        if inner.is_duel() && inner.racers.len() >= DUEL_MAX_RACERS {
            return Err("1v1 duel room is full (2/2)");
        }

        let rx = room.tx.subscribe();
        let racer_id = add_human_locked(&mut inner, player_id, name, &safe_cat, hat_id, necklace_id);
        if inner.host_id.is_none() {
            inner.host_id = Some(racer_id.clone());
        }
        let state_msg = room_state_json(&inner, now);
        let prior_results = inner
            .last_results
            .as_ref()
            .map(|standings| to_json(&ServerMsg::RaceResults { standings: standings.clone() }));
        drop(inner);

        let _ = room.tx.send(state_msg.clone());
        let mut initial = vec![to_json(&ServerMsg::Welcome { you_id: racer_id.clone() }), state_msg];
        if let Some(res_msg) = prior_results {
            initial.push(res_msg);
        }
        Ok((room, racer_id, rx, initial))
    }

    pub fn leave_room(&self, room: &Arc<Room>, racer_id: &str) {
        let now = Instant::now();
        let mut inner = room.inner.lock().unwrap_or_else(|e| e.into_inner());

        match inner.phase {
            Phase::Waiting { .. } => {
                inner.racers.retain(|r| r.id != racer_id);
            }
            _ => {
                if let Some(r) = inner.racers.iter_mut().find(|r| r.id == racer_id) {
                    r.connected = false;
                }
            }
        }

        if inner.host_id.as_deref() == Some(racer_id) {
            inner.host_id = inner
                .racers
                .iter()
                .find(|r| !r.is_bot && r.connected)
                .map(|r| r.id.clone());
        }

        let remaining_humans = inner.racers.iter().filter(|r| !r.is_bot && r.connected).count();
        let mut clear_public: Option<(u16, String)> = None;
        let mut prune_now = false;
        let mut bcast: Option<String> = None;

        let is_public = inner.is_public;
        let duration_secs = inner.duration_secs;
        let race_style = inner.race_style.clone();
        if remaining_humans == 0 {
            match inner.phase {
                Phase::Waiting {
                    ref mut empty_since,
                    ..
                } => {
                    if is_public {
                        clear_public = Some((duration_secs, race_style));
                        prune_now = true;
                    } else {
                        *empty_since = Some(now);
                    }
                }
                Phase::Finished {
                    ref mut empty_since,
                } => {
                    *empty_since = Some(now);
                }
                _ => {
                    prune_now = true;
                }
            }
        } else if inner.is_duel()
            && matches!(
                inner.phase,
                Phase::Countdown { .. }
                    | Phase::Racing { .. }
                    | Phase::Collecting { .. }
                    | Phase::DuelIntermission { .. }
            )
        {
            if let Some(left) = inner.racers.iter_mut().find(|r| r.id == racer_id) {
                left.hp = 0;
            }
            bcast = Some(finalize_duel_match_locked(&mut inner, now, &self.db));
        } else if matches!(inner.phase, Phase::Collecting { .. }) {
            let all_submitted = inner
                .racers
                .iter()
                .filter(|r| !r.is_bot && r.connected)
                .all(|r| r.submitted.is_some());
            if all_submitted {
                bcast = Some(finalize_race_locked(&mut inner, now, &self.db));
            }
        } else {
            bcast = Some(room_state_json(&inner, now));
        }

        let code = inner.code.clone();
        drop(inner);

        if let Some(msg) = bcast {
            let _ = room.tx.send(msg);
        }
        if clear_public.is_some() || prune_now {
            let mut hub = self.inner.lock().unwrap_or_else(|e| e.into_inner());
            if let Some(key) = clear_public {
                if hub.public_waiting.get(&key).map(String::as_str) == Some(code.as_str()) {
                    hub.public_waiting.remove(&key);
                }
            }
            if prune_now {
                hub.rooms.remove(&code);
            }
        }
    }

    fn handle_room_action(
        &self,
        room: &Arc<Room>,
        racer_id: &str,
        msg: ClientMsg,
    ) -> Option<String> {
        let now = Instant::now();
        let mut inner = room.inner.lock().unwrap_or_else(|e| e.into_inner());
        let mut bcast: Option<String> = None;
        let mut direct_err: Option<String> = None;

        match msg {
            ClientMsg::UpdateProfile { name, cat_id } => {
                if matches!(inner.phase, Phase::Waiting { .. }) {
                    let pid = inner
                        .racers
                        .iter()
                        .find(|r| r.id == racer_id)
                        .and_then(|r| r.player_id.clone());
                    let (safe_cat, hat_id, necklace_id) =
                        self.resolve_human_cat(pid.as_deref(), &cat_id);
                    if let Some(r) = inner.racers.iter_mut().find(|r| r.id == racer_id) {
                        r.name = sanitize_name(&name);
                        r.cat_id = safe_cat;
                        r.hat_id = hat_id;
                        r.necklace_id = necklace_id;
                        bcast = Some(room_state_json(&inner, now));
                    }
                }
            }
            ClientMsg::SetStyle { race_style } => {
                if inner.is_public || inner.host_id.as_deref() != Some(racer_id) {
                    direct_err = Some("only the private room host can change battle style".into());
                } else if inner.is_duel() {
                    direct_err = Some("1v1 duel rooms stay in duel mode".into());
                } else if !matches!(inner.phase, Phase::Waiting { .. }) {
                    direct_err = Some("can only change battle style while waiting".into());
                } else {
                    inner.race_style = sanitize_multi_style(&race_style);
                    bcast = Some(room_state_json(&inner, now));
                }
            }
            ClientMsg::AddBot => {
                if inner.is_public || inner.host_id.as_deref() != Some(racer_id) {
                    direct_err = Some("only the private room host can add bots".into());
                } else if !matches!(inner.phase, Phase::Waiting { .. }) {
                    direct_err = Some("can only add bots while waiting".into());
                } else if inner.is_duel() && inner.racers.len() >= DUEL_MAX_RACERS {
                    direct_err = Some("1v1 duel room is full (2/2)".into());
                } else if !inner.is_duel()
                    && inner.racers.iter().filter(|r| r.is_bot).count() >= PRIVATE_MAX_BOTS
                {
                    direct_err = Some("maximum of 3 bots per private room".into());
                } else {
                    spawn_bot_locked(&mut inner);
                    bcast = Some(room_state_json(&inner, now));
                }
            }
            ClientMsg::StartRace => {
                if inner.is_public || inner.host_id.as_deref() != Some(racer_id) {
                    direct_err = Some("only the private room host can start the battle".into());
                } else if !matches!(inner.phase, Phase::Waiting { .. }) {
                    direct_err = Some("battle already in progress".into());
                } else if inner.racers.len() < 2 {
                    direct_err = Some("need at least 2 racers (invite a friend or add a bot)".into());
                } else {
                    bcast = Some(start_countdown_locked(
                        &mut inner,
                        now,
                        &self.word_pool,
                        &self.quote_pool,
                        self.countdown_secs,
                    ));
                }
            }
            ClientMsg::Rematch => {
                if inner.is_public || inner.host_id.as_deref() != Some(racer_id) {
                    direct_err = Some("only the private room host can start a rematch".into());
                } else if !matches!(inner.phase, Phase::Finished { .. }) {
                    direct_err = Some("battle is not finished yet".into());
                } else {
                    inner.racers.retain(|r| r.is_bot || r.connected);
                    for r in inner.racers.iter_mut() {
                        r.chars = 0;
                        r.wpm = 0;
                        r.submitted = None;
                        r.hp = DUEL_MAX_HP;
                        r.rounds_won = 0;
                        r.total_damage = 0;
                        r.best_round_wpm = 0;
                        r.total_wpm_sum = 0;
                        r.total_acc_sum = 0.0;
                        r.rounds_scored = 0;
                    }
                    inner.round = 0;
                    inner.quote_source = None;
                    inner.last_results = None;
                    inner.phase = Phase::Waiting {
                        wait_deadline: None,
                        empty_since: None,
                    };
                    bcast = Some(room_state_json(&inner, now));
                }
            }
            ClientMsg::Progress { chars, wpm } => {
                if matches!(inner.phase, Phase::Racing { .. }) {
                    let cap = inner.max_chars as u32;
                    if let Some(r) = inner.racers.iter_mut().find(|r| r.id == racer_id) {
                        r.chars = chars.min(cap);
                        r.wpm = wpm.min(350);
                    }
                }
            }
            ClientMsg::Submit {
                completed_words,
                current_word,
                elapsed_ms,
                keystrokes,
            } => {
                if matches!(inner.phase, Phase::Racing { .. } | Phase::Collecting { .. }) {
                    let req = FinishRunRequest {
                        run_id: String::new(),
                        completed_words,
                        current_word,
                        elapsed_ms,
                        keystrokes,
                    };
                    let scored = match runs::score_run(&inner.words, inner.duration_secs, &req) {
                        Ok(res) => SubmittedScore {
                            net_wpm: res.net_wpm,
                            raw_wpm: res.raw_wpm,
                            accuracy: res.accuracy,
                            laps: res.laps,
                            points_preview: res.points_preview,
                        },
                        Err(err_msg) => {
                            direct_err = Some(err_msg.to_string());
                            SubmittedScore {
                                net_wpm: 0,
                                raw_wpm: 0,
                                accuracy: 0.0,
                                laps: 0.0,
                                points_preview: 0,
                            }
                        }
                    };
                    if let Some(r) = inner.racers.iter_mut().find(|r| r.id == racer_id) {
                        r.submitted = Some(scored);
                    }
                    if inner.is_duel() {
                        if let Phase::Racing { started_at, .. } = inner.phase {
                            let all_done = inner
                                .racers
                                .iter()
                                .filter(|r| r.is_bot || r.connected)
                                .all(|r| r.submitted.is_some());
                            if all_done {
                                let elapsed = now.saturating_duration_since(started_at).as_secs_f64();
                                bcast = Some(resolve_duel_round_locked(&mut inner, now, elapsed));
                            }
                        } else if matches!(inner.phase, Phase::Collecting { .. }) {
                            let all_done = inner
                                .racers
                                .iter()
                                .filter(|r| !r.is_bot && r.connected)
                                .all(|r| r.submitted.is_some());
                            if all_done {
                                let dur = f64::from(inner.duration_secs);
                                bcast = Some(resolve_duel_round_locked(&mut inner, now, dur));
                            }
                        }
                    } else if matches!(inner.phase, Phase::Collecting { .. }) {
                        let all_done = inner
                            .racers
                            .iter()
                            .filter(|r| !r.is_bot && r.connected)
                            .all(|r| r.submitted.is_some());
                        if all_done {
                            bcast = Some(finalize_race_locked(&mut inner, now, &self.db));
                        }
                    }
                }
            }
            _ => {}
        }

        drop(inner);
        if let Some(msg) = bcast {
            let _ = room.tx.send(msg);
        }
        direct_err.map(|message| to_json(&ServerMsg::Error { message }))
    }
}

fn add_human_locked(
    inner: &mut RoomInner,
    player_id: Option<String>,
    name: &str,
    cat_id: &str,
    hat_id: Option<String>,
    necklace_id: Option<String>,
) -> String {
    inner.next_racer_num += 1;
    let id = format!("p{}", inner.next_racer_num);
    inner.racers.push(Racer {
        id: id.clone(),
        player_id,
        name: sanitize_name(name),
        cat_id: cat_id.to_string(),
        hat_id,
        necklace_id,
        is_bot: false,
        connected: true,
        chars: 0,
        wpm: 0,
        bot: None,
        submitted: None,
        hp: DUEL_MAX_HP,
        rounds_won: 0,
        total_damage: 0,
        best_round_wpm: 0,
        total_wpm_sum: 0,
        total_acc_sum: 0.0,
        rounds_scored: 0,
    });
    id
}

pub async fn ws_rooms(
    State(hub): State<Arc<RoomHub>>,
    headers: HeaderMap,
    ws: WebSocketUpgrade,
) -> impl IntoResponse {
    let player_id = profile::extract_session_token(&headers)
        .and_then(|tok| hub.db.resolve_session(&tok));
    ws.max_message_size(MAX_WS_MSG_BYTES)
        .on_upgrade(move |socket| handle_socket(socket, hub, player_id))
}

async fn handle_socket(mut socket: WebSocket, hub: Arc<RoomHub>, player_id: Option<String>) {
    let mut current: Option<(Arc<Room>, String, broadcast::Receiver<String>)> = None;

    loop {
        if let Some((ref room, ref racer_id, ref mut rx)) = current {
            tokio::select! {
                incoming = socket.recv() => {
                    match incoming {
                        Some(Ok(Message::Text(text))) => {
                            if text.len() > MAX_WS_MSG_BYTES {
                                let _ = socket.send(Message::Text(to_json(&ServerMsg::Error { message: "message too large".into() }).into())).await;
                                continue;
                            }
                            let Ok(msg) = serde_json::from_str::<ClientMsg>(&text) else {
                                let _ = socket.send(Message::Text(to_json(&ServerMsg::Error { message: "invalid message".into() }).into())).await;
                                continue;
                            };
                            match msg {
                                ClientMsg::Leave => {
                                    hub.leave_room(room, racer_id);
                                    current = None;
                                }
                                ClientMsg::JoinPublic { duration_secs, name, cat_id, race_style } => {
                                    hub.leave_room(room, racer_id);
                                    current = None;
                                    match hub.join_public(duration_secs, player_id.clone(), &name, &cat_id, race_style.as_deref(), true) {
                                        Ok((r, id, new_rx, init)) => {
                                            for m in init { let _ = socket.send(Message::Text(m.into())).await; }
                                            current = Some((r, id, new_rx));
                                        }
                                        Err(e) => {
                                            let _ = socket.send(Message::Text(to_json(&ServerMsg::Error { message: e.into() }).into())).await;
                                        }
                                    }
                                }
                                ClientMsg::CreatePrivate { duration_secs, name, cat_id, race_style } => {
                                    hub.leave_room(room, racer_id);
                                    current = None;
                                    match hub.create_private(duration_secs, player_id.clone(), &name, &cat_id, race_style.as_deref(), true) {
                                        Ok((r, id, new_rx, init)) => {
                                            for m in init { let _ = socket.send(Message::Text(m.into())).await; }
                                            current = Some((r, id, new_rx));
                                        }
                                        Err(e) => {
                                            let _ = socket.send(Message::Text(to_json(&ServerMsg::Error { message: e.into() }).into())).await;
                                        }
                                    }
                                }
                                ClientMsg::JoinPrivate { code, name, cat_id } => {
                                    hub.leave_room(room, racer_id);
                                    current = None;
                                    match hub.join_private(&code, player_id.clone(), &name, &cat_id) {
                                        Ok((r, id, new_rx, init)) => {
                                            for m in init { let _ = socket.send(Message::Text(m.into())).await; }
                                            current = Some((r, id, new_rx));
                                        }
                                        Err(e) => {
                                            let _ = socket.send(Message::Text(to_json(&ServerMsg::Error { message: e.into() }).into())).await;
                                        }
                                    }
                                }
                                other => {
                                    if let Some(err_json) = hub.handle_room_action(room, racer_id, other) {
                                        let _ = socket.send(Message::Text(err_json.into())).await;
                                    }
                                }
                            }
                        }
                        Some(Ok(Message::Close(_))) | None => break,
                        Some(Err(_)) => break,
                        _ => {}
                    }
                }
                bcast = rx.recv() => {
                    match bcast {
                        Ok(payload) => {
                            if socket.send(Message::Text(payload.into())).await.is_err() {
                                break;
                            }
                        }
                        Err(broadcast::error::RecvError::Lagged(_)) => {
                            let snap = {
                                let inner = room.inner.lock().unwrap_or_else(|e| e.into_inner());
                                room_state_json(&inner, Instant::now())
                            };
                            if socket.send(Message::Text(snap.into())).await.is_err() {
                                break;
                            }
                        }
                        Err(broadcast::error::RecvError::Closed) => break,
                    }
                }
            }
        } else {
            match socket.recv().await {
                Some(Ok(Message::Text(text))) => {
                    let Ok(msg) = serde_json::from_str::<ClientMsg>(&text) else {
                        let _ = socket
                            .send(Message::Text(
                                to_json(&ServerMsg::Error {
                                    message: "invalid message".into(),
                                })
                                .into(),
                            ))
                            .await;
                        continue;
                    };
                    let res = match msg {
                        ClientMsg::JoinPublic {
                            duration_secs,
                            name,
                            cat_id,
                            race_style,
                        } => hub.join_public(duration_secs, player_id.clone(), &name, &cat_id, race_style.as_deref(), true),
                        ClientMsg::CreatePrivate {
                            duration_secs,
                            name,
                            cat_id,
                            race_style,
                        } => hub.create_private(duration_secs, player_id.clone(), &name, &cat_id, race_style.as_deref(), true),
                        ClientMsg::JoinPrivate { code, name, cat_id } => {
                            hub.join_private(&code, player_id.clone(), &name, &cat_id)
                        }
                        ClientMsg::Leave => continue,
                        _ => Err("join or create a room first"),
                    };
                    match res {
                        Ok((room, racer_id, rx, init)) => {
                            for m in init {
                                if socket.send(Message::Text(m.into())).await.is_err() {
                                    hub.leave_room(&room, &racer_id);
                                    return;
                                }
                            }
                            current = Some((room, racer_id, rx));
                        }
                        Err(e) => {
                            let _ = socket
                                .send(Message::Text(
                                    to_json(&ServerMsg::Error { message: e.into() }).into(),
                                ))
                                .await;
                        }
                    }
                }
                Some(Ok(Message::Close(_))) | None | Some(Err(_)) => break,
                _ => {}
            }
        }
    }

    if let Some((room, racer_id, _)) = current {
        hub.leave_room(&room, &racer_id);
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use axum::body::{to_bytes, Body};
    use axum::http::{Request, StatusCode};
    use tower::ServiceExt;

    #[test]
    fn public_room_starts_early_at_4_and_fills_bots_at_15s_deadline() {
        let db = Arc::new(Db::open_in_memory().unwrap());
        let hub = Arc::new(RoomHub::with_timings(Arc::clone(&db), 15, 3, 2500));

        // 4 players join -> starts countdown immediately on 4th
        let (r1, _, _, _) = hub.join_public(30, None, "A", "mochi", Some("nyan"), false).unwrap();
        let (r2, _, _, _) = hub.join_public(30, None, "B", "mochi", Some("nyan"), false).unwrap();
        let (r3, _, _, _) = hub.join_public(30, None, "C", "mochi", Some("nyan"), false).unwrap();
        let (r4, _, _, _) = hub.join_public(30, None, "D", "mochi", Some("nyan"), false).unwrap();
        assert!(Arc::ptr_eq(&r1, &r2) && Arc::ptr_eq(&r2, &r3) && Arc::ptr_eq(&r3, &r4));
        {
            let inner = r1.inner.lock().unwrap();
            assert_eq!(inner.phase.as_str(), "countdown");
            assert_eq!(inner.words.len(), 180);
            assert_eq!(inner.racers.len(), 4);
        }

        // Track, Beach, City styles match in their own public buckets separate from Space (nyan alias -> space)
        let (rt, _, _, _) = hub.join_public(30, None, "TrackCat", "mochi", Some("track"), false).unwrap();
        let (rb, _, _, _) = hub.join_public(30, None, "BeachCat", "mochi", Some("beach"), false).unwrap();
        let (rc, _, _, _) = hub.join_public(30, None, "CityCat", "mochi", Some("city"), false).unwrap();
        let (r5, _, _, _) = hub.join_public(30, None, "SoloWaiter", "mochi", Some("nyan"), false).unwrap();
        assert!(!Arc::ptr_eq(&rt, &r5) && !Arc::ptr_eq(&rb, &rc));
        assert_eq!(rt.inner.lock().unwrap().race_style, "track");
        assert_eq!(rb.inner.lock().unwrap().race_style, "beach");
        assert_eq!(rc.inner.lock().unwrap().race_style, "city");
        assert_eq!(r5.inner.lock().unwrap().race_style, "space");
        assert!(!Arc::ptr_eq(&r1, &r5));
        let future = Instant::now() + Duration::from_secs(16);
        let action = r5.tick(future, &hub.word_pool, &hub.quote_pool, 3, 2500, &db);
        assert_eq!(action.clear_public_key, Some((30, "space".to_string())));
        let inner = r5.inner.lock().unwrap();
        assert_eq!(inner.phase.as_str(), "countdown");
        assert_eq!(inner.racers.len(), 4);
        assert_eq!(inner.racers.iter().filter(|r| r.is_bot).count(), 3);
    }

    #[test]
    fn private_room_supports_unlimited_players_host_transfer_bots_and_rematch() {
        let db = Arc::new(Db::open_in_memory().unwrap());
        let (pid, _) = db.create_guest().unwrap();
        let hub = Arc::new(RoomHub::with_timings(Arc::clone(&db), 15, 3, 2500));
        let (room, host_id, _, _) = hub
            .create_private(30, None, "HostCat", "mochi", Some("nyan"), false)
            .unwrap();
        // Host can toggle battle style to track before start
        assert!(hub
            .handle_room_action(
                &room,
                &host_id,
                ClientMsg::SetStyle {
                    race_style: "track".into(),
                }
            )
            .is_none());
        assert_eq!(room.inner.lock().unwrap().race_style, "track");
        let code = room.inner.lock().unwrap().code.clone();

        // Join 7 more friends (total 8 > public cap of 4); friend 0 is linked to SQLite player
        let mut ids = vec![host_id.clone()];
        for i in 0..7 {
            let p = if i == 0 { Some(pid.clone()) } else { None };
            let (_, id, _, _) = hub
                .join_private(&code, p, &format!("Friend{i}"), "mochi")
                .unwrap();
            ids.push(id);
        }
        assert_eq!(room.inner.lock().unwrap().racers.len(), 8);

        // Max 3 bots enforced
        for _ in 0..3 {
            assert!(hub.handle_room_action(&room, &host_id, ClientMsg::AddBot).is_none());
        }
        assert!(hub.handle_room_action(&room, &host_id, ClientMsg::AddBot).is_some());

        // Host disconnect transfers host to next oldest connected human
        hub.leave_room(&room, &host_id);
        let new_host = room.inner.lock().unwrap().host_id.clone().unwrap();
        assert_eq!(new_host, ids[1]);

        // Start race -> advance past countdown -> advance past 30s -> submit & finalize -> rematch
        assert!(hub.handle_room_action(&room, &new_host, ClientMsg::StartRace).is_none());
        let t_go = Instant::now() + Duration::from_secs(4);
        room.tick(t_go, &hub.word_pool, &hub.quote_pool, 3, 2500, &db);
        assert_eq!(room.inner.lock().unwrap().phase.as_str(), "racing");

        let words_snap = room.inner.lock().unwrap().words.clone();
        let submit = ClientMsg::Submit {
            completed_words: words_snap[0..10].to_vec(),
            current_word: String::new(),
            elapsed_ms: 30_000,
            keystrokes: Keystrokes {
                correct: 50,
                incorrect: 0,
            },
        };
        assert!(hub.handle_room_action(&room, &new_host, submit).is_none());

        // Trigger Collecting -> grace timeout finalizes all racers & credits SQLite player
        let t_end = t_go + Duration::from_secs(31);
        room.tick(t_end, &hub.word_pool, &hub.quote_pool, 3, 2500, &db);
        let t_final = t_end + Duration::from_secs(3);
        let action = room.tick(t_final, &hub.word_pool, &hub.quote_pool, 3, 2500, &db);
        assert!(!action.broadcasts.is_empty());
        {
            let inner = room.inner.lock().unwrap();
            assert_eq!(inner.phase.as_str(), "finished");
            let standings = inner.last_results.as_ref().unwrap();
            assert_eq!(standings[0].rank, 1);
            assert!(standings[0].points_preview >= 15);
            // Linked player had real points + daily streak credited in SQLite!
            let prof = db.get_profile(&pid, db::utc_days_now()).unwrap();
            assert!(prof.points > 100);
            assert_eq!(prof.streak_days, 1);
        }

        // Rematch resets room to waiting with connected roster intact
        assert!(hub.handle_room_action(&room, &new_host, ClientMsg::Rematch).is_none());
        assert_eq!(room.inner.lock().unwrap().phase.as_str(), "waiting");
    }

    #[tokio::test]
    async fn qr_and_room_spa_routes_work() {
        let db = Arc::new(Db::open_in_memory().unwrap());
        let hub = Arc::new(RoomHub::new(Arc::clone(&db)));
        let (room, _, _, _) = hub.create_private(30, None, "Host", "mochi", None, false).unwrap();
        let code = room.inner.lock().unwrap().code.clone();

        let app = crate::build_app(Arc::new(crate::runs::RunStore::new()), hub, db, "static");

        // Private room QR returns SVG
        let qr_res = app
            .clone()
            .oneshot(
                Request::builder()
                    .uri(format!("/api/rooms/{code}/qr.svg"))
                    .header("host", "neko.example.com")
                    .body(Body::empty())
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(qr_res.status(), StatusCode::OK);
        let body = to_bytes(qr_res.into_body(), usize::MAX).await.unwrap();
        assert!(std::str::from_utf8(&body).unwrap().contains("<svg"));

        // Unknown room QR returns 404
        let missing_qr = app
            .clone()
            .oneshot(
                Request::builder()
                    .uri("/api/rooms/ZZZZZZ/qr.svg")
                    .body(Body::empty())
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(missing_qr.status(), StatusCode::NOT_FOUND);

        // /room/{code} serves index.html
        let spa_res = app
            .oneshot(
                Request::builder()
                    .uri(format!("/room/{code}"))
                    .body(Body::empty())
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(spa_res.status(), StatusCode::OK);
    }

    #[test]
    fn duel_1v1_enforces_2p_cap_deals_1_and_2_crit_dmg_and_ends_on_ko() {
        let db = Arc::new(Db::open_in_memory().unwrap());
        let (pid1, _) = db.create_guest().unwrap();
        let hub = Arc::new(RoomHub::with_timings(Arc::clone(&db), 15, 3, 2500));

        let (room, p1_id, mut rx, _) = hub
            .create_private(30, Some(pid1.clone()), "FighterA", "mochi", Some("duel"), false)
            .unwrap();
        let code = room.inner.lock().unwrap().code.clone();
        assert_eq!(room.inner.lock().unwrap().duration_secs, DUEL_ROUND_SECS);

        // 2nd player joins cleanly, 3rd player is rejected (2/2 cap)
        let (_, p2_id, _, _) = hub.join_private(&code, None, "FighterB", "mochi").unwrap();
        assert!(hub.join_private(&code, None, "ThirdCat", "mochi").is_err());

        // Start duel -> round 1 countdown -> racing
        assert!(hub.handle_room_action(&room, &p1_id, ClientMsg::StartRace).is_none());
        let mut t = Instant::now() + Duration::from_secs(4);
        room.tick(t, &hub.word_pool, &hub.quote_pool, 3, 2500, &db);
        assert_eq!(room.inner.lock().unwrap().phase.as_str(), "racing");
        assert_eq!(room.inner.lock().unwrap().round, 1);

        // Round 1: P1 finishes quote with 100% accuracy (faster -> 2 dmg CRIT!), P2 slower
        let words1 = room.inner.lock().unwrap().words.clone();
        let chars1: u32 = words1.iter().map(|w| w.len() as u32).sum::<u32>() + (words1.len() as u32 - 1);
        assert!(hub
            .handle_room_action(
                &room,
                &p1_id,
                ClientMsg::Submit {
                    completed_words: words1.clone(),
                    current_word: String::new(),
                    elapsed_ms: 5_000,
                    keystrokes: Keystrokes { correct: chars1, incorrect: 0 },
                }
            )
            .is_none());
        assert!(hub
            .handle_room_action(
                &room,
                &p2_id,
                ClientMsg::Submit {
                    completed_words: words1.clone(),
                    current_word: String::new(),
                    elapsed_ms: 8_000,
                    keystrokes: Keystrokes { correct: chars1, incorrect: 2 },
                }
            )
            .is_none());
        // Both submitted early -> immediate duel_intermission with P2 down to 8 HP (2 dmg CRIT)!
        assert_eq!(room.inner.lock().unwrap().phase.as_str(), "duel_intermission");
        assert_eq!(room.inner.lock().unwrap().racers[0].hp, 10);
        assert_eq!(room.inner.lock().unwrap().racers[1].hp, 8);

        // Drain channel and verify duel_round_result crit=true, damage=2
        let mut saw_crit = false;
        while let Ok(msg) = rx.try_recv() {
            if msg.contains("\"type\":\"duel_round_result\"") && msg.contains("\"crit\":true") && msg.contains("\"damage\":2") {
                saw_crit = true;
            }
        }
        assert!(saw_crit);

        // Advance past intermission -> Round 2 countdown -> racing
        t += Duration::from_secs(3);
        room.tick(t, &hub.word_pool, &hub.quote_pool, 3, 2500, &db);
        assert_eq!(room.inner.lock().unwrap().round, 2);
        t += Duration::from_secs(3);
        room.tick(t, &hub.word_pool, &hub.quote_pool, 3, 2500, &db);
        assert_eq!(room.inner.lock().unwrap().phase.as_str(), "racing");

        // Round 2: P1 wins with < 100% accuracy -> 1 dmg (P2 HP 8 -> 7)
        let words2 = room.inner.lock().unwrap().words.clone();
        let chars2: u32 = words2.iter().map(|w| w.len() as u32).sum::<u32>() + (words2.len() as u32 - 1);
        hub.handle_room_action(
            &room,
            &p1_id,
            ClientMsg::Submit {
                completed_words: words2.clone(),
                current_word: String::new(),
                elapsed_ms: 5_000,
                keystrokes: Keystrokes { correct: chars2, incorrect: 1 },
            },
        );
        hub.handle_room_action(
            &room,
            &p2_id,
            ClientMsg::Submit {
                completed_words: words2,
                current_word: String::new(),
                elapsed_ms: 9_000,
                keystrokes: Keystrokes { correct: chars2, incorrect: 3 },
            },
        );
        assert_eq!(room.inner.lock().unwrap().racers[1].hp, 7);

        // Fast-forward P2 to 1 HP and finish with KO -> match finishes & credits SQLite points!
        room.inner.lock().unwrap().racers[1].hp = 1;
        t += Duration::from_secs(3);
        room.tick(t, &hub.word_pool, &hub.quote_pool, 3, 2500, &db);
        t += Duration::from_secs(3);
        room.tick(t, &hub.word_pool, &hub.quote_pool, 3, 2500, &db);
        let words3 = room.inner.lock().unwrap().words.clone();
        let chars3: u32 = words3.iter().map(|w| w.len() as u32).sum::<u32>() + (words3.len() as u32 - 1);
        hub.handle_room_action(
            &room,
            &p1_id,
            ClientMsg::Submit {
                completed_words: words3.clone(),
                current_word: String::new(),
                elapsed_ms: 5_000,
                keystrokes: Keystrokes { correct: chars3, incorrect: 0 },
            },
        );
        hub.handle_room_action(
            &room,
            &p2_id,
            ClientMsg::Submit {
                completed_words: words3,
                current_word: String::new(),
                elapsed_ms: 9_000,
                keystrokes: Keystrokes { correct: chars3, incorrect: 2 },
            },
        );
        assert_eq!(room.inner.lock().unwrap().racers[1].hp, 0);
        t += Duration::from_secs(3);
        room.tick(t, &hub.word_pool, &hub.quote_pool, 3, 2500, &db);
        assert_eq!(room.inner.lock().unwrap().phase.as_str(), "finished");
        let prof = db.get_profile(&pid1, db::utc_days_now()).unwrap();
        assert!(prof.points > 150);
    }
}
