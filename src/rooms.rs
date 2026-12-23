use std::collections::HashMap;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use axum::extract::ws::{Message, WebSocket, WebSocketUpgrade};
use axum::extract::State;
use axum::http::{Extensions, HeaderMap, StatusCode};
use axum::response::{IntoResponse, Response};
use rand::Rng;
use serde::{Deserialize, Serialize};
use tokio::sync::broadcast;

use crate::bots::{self, BotState};
use crate::db::{self, Db, SYNC_ALPHABET};
use crate::duel::{
    can_attempt_parry, pick_duel_winner, resolve_exchange, AttackKind, FighterState, Weapon,
    DUEL_MAX_HP, KATANA_MAX_PARRIES,
};
use crate::profile;
use crate::quotes::{self, QuoteDef};
use crate::runs::{self, FinishRunRequest, Keystrokes};
use crate::words;

const CODE_LEN: usize = 6;
const PUBLIC_MAX_RACERS: usize = 4;
const DUEL_MAX_RACERS: usize = 2;
const PRIVATE_MAX_RACERS: usize = 64;
const PRIVATE_MAX_BOTS: usize = 3;
const DUEL_ROUND_SECS: u16 = 10;
const DUEL_INTERMISSION_MS: u64 = 2_400;
const DUEL_NEXT_COUNTDOWN_SECS: u64 = 2;
const PARRY_QTE_DELAY_MIN_MS: u64 = 600;
const PARRY_QTE_DELAY_MAX_MS: u64 = 1_200;
const PARRY_QTE_WINDOW_MS: u64 = 300;
const PARRY_QTE_STRAY_GRACE_MS: u64 = 250;
const PARRY_QTE_TAIL_GRACE_MS: u64 = 100;
const PRACTICE_MIN_WPM: u32 = 20;
const PRACTICE_MAX_WPM: u32 = 160;
const PING_COOLDOWN_SECS: u64 = 5;
// ponytail: sized for a 256mb VM; raise when upgrading RAM (and move DummyBot practice client-side if solo practice crowds it)
const MAX_ACTIVE_ROOMS: usize = 500;
const MAX_WS_CONNECTIONS: usize = 1_200;
const MAX_WS_PER_IP: usize = 15;
const MAX_WS_MSGS_PER_SEC: u32 = 30;
const CREATE_PRIVATE_MAX_PER_MIN: usize = 5;
const JOIN_PRIVATE_MAX_PER_MIN: usize = 30;
const START_PRACTICE_MAX_PER_MIN: usize = 15;
const JOIN_PUBLIC_MAX_PER_MIN: usize = 20;
const WS_IDLE_TIMEOUT: Duration = Duration::from_secs(10 * 60);
const SUBMIT_ELAPSED_GRACE_MS: u64 = 2_500;
const SUBMIT_ELAPSED_UNDER_GRACE_MS: u64 = 1_500;
const BROADCAST_CAPACITY: usize = 32;
const MAX_WS_MSG_BYTES: usize = 64 * 1024;
const EMPTY_GRACE_SECS: u64 = 15;
const TICK_INTERVAL_MS: u64 = 150;

#[derive(Clone, Debug)]
struct DuelRoundScore {
    wpm: u32,
    accuracy: f64,
    points_preview: u32,
    clean_chars: bool,
    finished_prompt: bool,
}

#[derive(Clone, Debug)]
struct PendingDuelExchange {
    active_indices: Vec<usize>,
    scores: Vec<DuelRoundScore>,
    f0: Option<FighterState>,
    f1: Option<FighterState>,
    defender_slot: usize,
}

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
        race_started_at: Instant,
    },
    DuelParryQte {
        started_at: Instant,
        delay_ms: u64,
        window_ms: u64,
        defender_id: String,
        pending: PendingDuelExchange,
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
            Phase::DuelParryQte { .. } | Phase::DuelIntermission { .. } => "duel_intermission",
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
    clean_chars: bool,
    finished_prompt: bool,
}

#[derive(Clone, Debug)]
struct Racer {
    id: String,
    player_id: Option<String>,
    name: String,
    cat_id: String,
    hat_id: Option<String>,
    necklace_id: Option<String>,
    badge_id: Option<String>,
    is_bot: bool,
    connected: bool,
    weapon: Weapon,
    iai_armed: bool,
    parries_left: u8,
    hammer_streak: u8,
    marked: bool,
    ready: bool,
    spectating: bool,
    temp_bot: bool,
    last_pinged_at: Option<Instant>,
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
    total_points_sum: u32,
    rounds_scored: u32,
}

struct RoomInner {
    code: String,
    is_public: bool,
    practice_dummy_wpm: Option<u32>,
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
    results_seq: u64,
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
    active_ws: AtomicUsize,
    active_ws_per_ip: Mutex<HashMap<String, usize>>,
    create_private_limiter: profile::LinkRateLimiter,
    join_private_limiter: profile::LinkRateLimiter,
    practice_limiter: profile::LinkRateLimiter,
    public_join_limiter: profile::LinkRateLimiter,
    public_wait_secs: u64,
    countdown_secs: u64,
    collect_grace_ms: u64,
}

struct WsGuard {
    hub: Arc<RoomHub>,
    ip: String,
}

impl Drop for WsGuard {
    fn drop(&mut self) {
        self.hub.active_ws.fetch_sub(1, Ordering::AcqRel);
        let mut per_ip = self
            .hub
            .active_ws_per_ip
            .lock()
            .unwrap_or_else(|e| e.into_inner());
        if let Some(count) = per_ip.get_mut(&self.ip) {
            if *count <= 1 {
                per_ip.remove(&self.ip);
            } else {
                *count -= 1;
            }
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum MsgRateDecision {
    Allow,
    RejectNotify,
    RejectSilent,
}

struct MsgRateWindow {
    window_start: Instant,
    count: u32,
}

impl MsgRateWindow {
    fn new(now: Instant) -> Self {
        Self {
            window_start: now,
            count: 0,
        }
    }

    fn check(&mut self, now: Instant) -> MsgRateDecision {
        if now.saturating_duration_since(self.window_start) >= Duration::from_secs(1) {
            self.window_start = now;
            self.count = 0;
        }
        self.count = self.count.saturating_add(1);
        if self.count <= MAX_WS_MSGS_PER_SEC {
            MsgRateDecision::Allow
        } else if self.count == MAX_WS_MSGS_PER_SEC + 1 {
            MsgRateDecision::RejectNotify
        } else {
            MsgRateDecision::RejectSilent
        }
    }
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
        #[serde(default)]
        weapon: Option<String>,
    },
    CreatePrivate {
        duration_secs: u16,
        name: String,
        cat_id: String,
        #[serde(default)]
        race_style: Option<String>,
        #[serde(default)]
        weapon: Option<String>,
    },
    JoinPrivate {
        code: String,
        name: String,
        cat_id: String,
        #[serde(default)]
        weapon: Option<String>,
    },
    StartPractice {
        name: String,
        cat_id: String,
        #[serde(default)]
        weapon: Option<String>,
        dummy_wpm: u32,
    },
    UpdateProfile {
        name: String,
        cat_id: String,
    },
    SetStyle {
        race_style: String,
    },
    SetWeapon {
        weapon: String,
    },
    SetReady {
        ready: bool,
    },
    PingPlayer {
        target_id: String,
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
    ParryPress {
        round: u32,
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
    badge_id: Option<String>,
    is_bot: bool,
    weapon: Weapon,
    iai_armed: bool,
    parries_left: u8,
    hammer_streak: u8,
    marked: bool,
    ready: bool,
    spectating: bool,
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
    pub weapon: Weapon,
    pub iai_armed: bool,
    pub parries_left: u8,
    pub hammer_streak: u8,
    pub marked: bool,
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
    pub badge_id: Option<String>,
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
        #[serde(skip_serializing_if = "std::ops::Not::not")]
        is_practice: bool,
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
    DuelParryQte {
        round: u32,
        attacker_id: String,
        defender_id: String,
        attacker_weapon: Weapon,
        delay_ms: u64,
        window_ms: u64,
    },
    DuelRoundResult {
        round: u32,
        winner_id: Option<String>,
        loser_id: Option<String>,
        damage: u8,
        crit: bool,
        ko: bool,
        attack_kind: AttackKind,
        attacker_weapon: Option<Weapon>,
        defender_weapon: Option<Weapon>,
        parried: bool,
        #[serde(skip_serializing_if = "std::ops::Not::not")]
        parry_missed: bool,
        #[serde(skip_serializing_if = "std::ops::Not::not")]
        marked_hit: bool,
        fighters: Vec<DuelFighterResult>,
    },
    ReadyPing {
        target_id: String,
        from_name: String,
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

fn sanitize_style(raw: Option<&str>) -> String {
    match raw {
        Some("track") => "track".to_string(),
        Some("beach") => "beach".to_string(),
        Some("city") => "city".to_string(),
        Some("jungle") => "jungle".to_string(),
        Some("mountain") => "mountain".to_string(),
        Some("duel") => "duel".to_string(),
        _ => "space".to_string(),
    }
}

fn sanitize_multi_style(raw: &str) -> String {
    match raw {
        "track" => "track".to_string(),
        "beach" => "beach".to_string(),
        "city" => "city".to_string(),
        "jungle" => "jungle".to_string(),
        "mountain" => "mountain".to_string(),
        _ => "space".to_string(),
    }
}

fn gen_code<R: Rng + ?Sized>(rng: &mut R) -> String {
    (0..CODE_LEN)
        .map(|_| SYNC_ALPHABET[rng.gen_range(0..SYNC_ALPHABET.len())] as char)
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
    let show_words = matches!(
        inner.phase,
        Phase::Countdown { .. } | Phase::Racing { .. } | Phase::Collecting { .. }
    );
    let words = if show_words {
        Some(inner.words.clone())
    } else {
        None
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
            badge_id: r.badge_id.clone(),
            is_bot: r.is_bot,
            weapon: r.weapon,
            iai_armed: r.iai_armed,
            parries_left: r.parries_left,
            hammer_streak: r.hammer_streak,
            marked: r.marked,
            ready: r.ready,
            spectating: r.spectating,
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
        is_practice: inner.practice_dummy_wpm.is_some(),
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
                r.iai_armed = false;
                r.parries_left = KATANA_MAX_PARRIES;
                r.hammer_streak = 0;
                r.marked = false;
                r.rounds_won = 0;
                r.total_damage = 0;
                r.best_round_wpm = 0;
                r.total_wpm_sum = 0;
                r.total_acc_sum = 0.0;
                r.total_points_sum = 0;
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

        let practice_wpm = inner.practice_dummy_wpm;
        let is_first_round = inner.round == 1;
        for r in inner.racers.iter_mut() {
            r.chars = 0;
            r.wpm = 0;
            r.submitted = None;
            if r.is_bot && !r.spectating {
                if let Some(target_wpm) = practice_wpm {
                    r.bot = Some(bots::new_practice_bot_state(target_wpm, &mut rng));
                } else if is_first_round || r.bot.is_none() {
                    r.bot = Some(bots::new_duel_bot_state(&mut rng));
                } else if let Some(ref mut bot) = r.bot {
                    bots::reset_duel_bot_round(bot, &mut rng);
                }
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

        for r in inner.racers.iter_mut() {
            r.chars = 0;
            r.wpm = 0;
            r.submitted = None;
            if r.is_bot && !r.spectating {
                r.bot = Some(bots::new_bot_state(&mut rng));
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

fn spawn_bot_locked(inner: &mut RoomInner, temp_bot: bool) {
    let mut rng = rand::thread_rng();
    let existing_names: Vec<&str> = inner.racers.iter().map(|r| r.name.as_str()).collect();
    let existing_cats: Vec<&str> = inner.racers.iter().map(|r| r.cat_id.as_str()).collect();
    let (name, cat_id) = bots::pick_bot_identity(&existing_names, &existing_cats, &mut rng);
    inner.next_racer_num += 1;
    let id = format!("b{}", inner.next_racer_num);
    let bot = if inner.is_duel() {
        bots::new_duel_bot_state(&mut rng)
    } else {
        bots::new_bot_state(&mut rng)
    };
    let weapon = if inner.is_duel() {
        Weapon::random(&mut rng)
    } else {
        Weapon::Sword
    };
    inner.racers.push(Racer {
        id,
        player_id: None,
        name,
        cat_id,
        hat_id: None,
        necklace_id: None,
        badge_id: None,
        is_bot: true,
        connected: true,
        weapon,
        iai_armed: false,
        parries_left: KATANA_MAX_PARRIES,
        hammer_streak: 0,
        marked: false,
        ready: true,
        spectating: false,
        temp_bot,
        last_pinged_at: None,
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
        total_points_sum: 0,
        rounds_scored: 0,
    });
}

struct PendingFinalization {
    results_seq: u64,
    today_days: i64,
    standings: Vec<Standing>,
    // (index into standings, batched reward payload)
    rewards: Vec<(usize, db::BattleRewardInput)>,
}

fn apply_finalization_outcomes(
    room: &Room,
    mut pending: PendingFinalization,
    outcomes: Vec<Option<db::RewardOutcome>>,
) -> String {
    for ((idx, _), outcome) in pending.rewards.iter().zip(outcomes) {
        if let Some(outcome) = outcome {
            pending.standings[*idx].points_preview = outcome.points_awarded;
        }
    }
    let json = to_json(&ServerMsg::RaceResults {
        standings: pending.standings.clone(),
    });
    let mut inner = room.inner.lock().unwrap_or_else(|e| e.into_inner());
    if inner.results_seq == pending.results_seq && matches!(inner.phase, Phase::Finished { .. }) {
        inner.last_results = Some(pending.standings);
    }
    json
}

#[cfg(test)]
fn commit_finalization_sync(room: &Room, db: &Db, pending: PendingFinalization) -> String {
    let outcomes = if pending.rewards.is_empty() {
        Vec::new()
    } else {
        let batch: Vec<db::BattleRewardInput> =
            pending.rewards.iter().map(|(_, r)| r.clone()).collect();
        db.credit_battle_rewards(&batch, pending.today_days)
    };
    apply_finalization_outcomes(room, pending, outcomes)
}

async fn commit_finalization_async(room: &Room, db: &Arc<Db>, pending: PendingFinalization) -> String {
    let outcomes = if pending.rewards.is_empty() {
        Vec::new()
    } else {
        let batch: Vec<db::BattleRewardInput> =
            pending.rewards.iter().map(|(_, r)| r.clone()).collect();
        let today = pending.today_days;
        db.run(move |db| db.credit_battle_rewards(&batch, today))
            .await
    };
    apply_finalization_outcomes(room, pending, outcomes)
}

fn finalize_race_plan(inner: &mut RoomInner, now: Instant) -> PendingFinalization {
    let mut standings: Vec<Standing> = inner
        .racers
        .iter()
        .filter(|r| !r.spectating)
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
                    badge_id: None,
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
                    badge_id: r.badge_id.clone(),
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
                // Never score unsubmitted human racers from unverified client Progress ticks
                Standing {
                    rank: 0,
                    id: r.id.clone(),
                    name: r.name.clone(),
                    cat_id: r.cat_id.clone(),
                    hat_id: r.hat_id.clone(),
                    necklace_id: r.necklace_id.clone(),
                    badge_id: r.badge_id.clone(),
                    is_bot: false,
                    net_wpm: 0,
                    raw_wpm: 0,
                    accuracy: 0.0,
                    laps: 0.0,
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
    let mut rewards = Vec::new();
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
                    rewards.push((
                        idx,
                        db::BattleRewardInput {
                            player_id: pid.clone(),
                            base_points: s.points_preview,
                            source: "battle",
                            mode: None,
                            duration_secs: inner.duration_secs,
                            net_wpm: s.net_wpm,
                            raw_wpm: s.raw_wpm,
                            accuracy: s.accuracy,
                            laps: s.laps,
                            cat_id: Some(s.cat_id.clone()),
                        },
                    ));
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
    inner.results_seq = inner.results_seq.wrapping_add(1);
    inner.last_results = None;
    PendingFinalization {
        results_seq: inner.results_seq,
        today_days,
        standings,
        rewards,
    }
}

fn resolve_duel_round_locked(inner: &mut RoomInner, now: Instant, round_elapsed_secs: f64) -> String {
    let active_indices: Vec<usize> = inner
        .racers
        .iter()
        .enumerate()
        .filter(|(_, r)| !r.spectating)
        .map(|(i, _)| i)
        .collect();
    let dur_secs = inner.duration_secs;
    let mut scores: Vec<DuelRoundScore> = Vec::with_capacity(active_indices.len());
    for &idx in &active_indices {
        let r = &inner.racers[idx];
        let score = if let Some(ref sub) = r.submitted {
            DuelRoundScore {
                wpm: sub.net_wpm,
                accuracy: sub.accuracy,
                points_preview: sub.points_preview,
                clean_chars: sub.clean_chars,
                finished_prompt: sub.finished_prompt,
            }
        } else if let Some(ref bot) = r.bot {
            let s = bots::finalize_bot_score_with_elapsed(
                bot,
                round_elapsed_secs.min(f64::from(dur_secs)),
            );
            let cap = inner.max_chars;
            let finished = cap > 0 && usize::try_from(r.chars).unwrap_or(0) >= cap;
            DuelRoundScore {
                wpm: s.net_wpm,
                accuracy: s.accuracy,
                points_preview: s.points_preview,
                clean_chars: s.accuracy >= 100.0,
                finished_prompt: finished,
            }
        } else {
            // Unsubmitted human racers cannot win duel rounds off forged Progress ticks
            DuelRoundScore {
                wpm: 0,
                accuracy: 0.0,
                points_preview: 0,
                clean_chars: false,
                finished_prompt: false,
            }
        };
        scores.push(score);
    }

    let (mut f0, mut f1) = if active_indices.len() >= 2 {
        let i0 = active_indices[0];
        let i1 = active_indices[1];
        (
            Some(FighterState {
                weapon: inner.racers[i0].weapon,
                hp: inner.racers[i0].hp,
                iai_armed: inner.racers[i0].iai_armed,
                parries_left: inner.racers[i0].parries_left,
                hammer_streak: inner.racers[i0].hammer_streak,
                marked: inner.racers[i0].marked,
                wpm: scores[0].wpm,
                accuracy: scores[0].accuracy,
                clean_chars: scores[0].clean_chars,
                finished_prompt: scores[0].finished_prompt,
                parry_success: false,
            }),
            Some(FighterState {
                weapon: inner.racers[i1].weapon,
                hp: inner.racers[i1].hp,
                iai_armed: inner.racers[i1].iai_armed,
                parries_left: inner.racers[i1].parries_left,
                hammer_streak: inner.racers[i1].hammer_streak,
                marked: inner.racers[i1].marked,
                wpm: scores[1].wpm,
                accuracy: scores[1].accuracy,
                clean_chars: scores[1].clean_chars,
                finished_prompt: scores[1].finished_prompt,
                parry_success: false,
            }),
        )
    } else {
        (None, None)
    };

    if let (Some(ref mut a), Some(ref mut b)) = (&mut f0, &mut f1) {
        if let Some((wi, li)) = pick_duel_winner(a, b) {
            let eligible = if wi == 0 {
                can_attempt_parry(a, b)
            } else {
                can_attempt_parry(b, a)
            };
            if eligible {
                let ai = active_indices[wi];
                let di = active_indices[li];
                let mut rng = rand::thread_rng();
                if inner.racers[di].is_bot {
                    let chance = inner.racers[di]
                        .bot
                        .as_ref()
                        .map(bots::duel_bot_parry_chance)
                        .unwrap_or(50);
                    let ok = rng.gen_range(0..100) < chance;
                    if li == 0 {
                        a.parry_success = ok;
                    } else {
                        b.parry_success = ok;
                    }
                } else {
                    let delay_ms = rng.gen_range(PARRY_QTE_DELAY_MIN_MS..=PARRY_QTE_DELAY_MAX_MS);
                    let attacker_id = inner.racers[ai].id.clone();
                    let defender_id = inner.racers[di].id.clone();
                    let attacker_weapon = inner.racers[ai].weapon;
                    let round = inner.round;
                    let pending = PendingDuelExchange {
                        active_indices,
                        scores,
                        f0,
                        f1,
                        defender_slot: li,
                    };
                    inner.phase = Phase::DuelParryQte {
                        started_at: now,
                        delay_ms,
                        window_ms: PARRY_QTE_WINDOW_MS,
                        defender_id: defender_id.clone(),
                        pending,
                    };
                    return to_json(&ServerMsg::DuelParryQte {
                        round,
                        attacker_id,
                        defender_id,
                        attacker_weapon,
                        delay_ms,
                        window_ms: PARRY_QTE_WINDOW_MS,
                    });
                }
            }
        }
    }

    finish_duel_round_locked(
        inner,
        now,
        PendingDuelExchange {
            active_indices,
            scores,
            f0,
            f1,
            defender_slot: 0,
        },
        false,
    )
}

fn finish_duel_round_locked(
    inner: &mut RoomInner,
    now: Instant,
    pending: PendingDuelExchange,
    parry_missed: bool,
) -> String {
    let PendingDuelExchange {
        active_indices,
        scores,
        f0,
        f1,
        ..
    } = pending;

    for (&idx, sc) in active_indices.iter().zip(scores.iter()) {
        let r = &mut inner.racers[idx];
        r.rounds_scored += 1;
        r.total_wpm_sum = r.total_wpm_sum.saturating_add(sc.wpm);
        r.total_acc_sum += sc.accuracy;
        r.total_points_sum = r.total_points_sum.saturating_add(sc.points_preview);
        r.best_round_wpm = r.best_round_wpm.max(sc.wpm);
    }

    let mut winner_id: Option<String> = None;
    let mut loser_id: Option<String> = None;
    let mut damage: u8 = 0;
    let mut crit = false;
    let mut attack_kind = AttackKind::Clash;
    let mut attacker_weapon: Option<Weapon> = None;
    let mut defender_weapon: Option<Weapon> = None;
    let mut parried = false;
    let mut marked_hit = false;

    if let (Some(ref a), Some(ref b)) = (f0, f1) {
        let out = resolve_exchange(a, b);
        attack_kind = out.attack_kind;
        damage = out.damage;
        crit = out.crit;
        parried = out.parried;
        marked_hit = out.marked_hit;

        for (slot, fo) in out.fighters.iter().enumerate() {
            let r = &mut inner.racers[active_indices[slot]];
            r.hp = fo.hp;
            r.iai_armed = fo.iai_armed;
            r.parries_left = fo.parries_left;
            r.hammer_streak = fo.hammer_streak;
            r.marked = fo.marked;
        }

        if let (Some(wi), Some(li)) = (out.winner_idx, out.loser_idx) {
            let ai = active_indices[wi];
            let di = active_indices[li];
            attacker_weapon = Some(inner.racers[ai].weapon);
            defender_weapon = Some(inner.racers[di].weapon);
            winner_id = Some(inner.racers[ai].id.clone());
            loser_id = Some(inner.racers[di].id.clone());
            if !out.parried {
                inner.racers[ai].rounds_won += 1;
                inner.racers[ai].total_damage += u32::from(out.damage);
            }
        }
    }

    let ko = active_indices.iter().any(|&i| inner.racers[i].hp == 0);
    let fighters: Vec<DuelFighterResult> = active_indices
        .iter()
        .zip(scores.iter())
        .map(|(&idx, sc)| {
            let r = &inner.racers[idx];
            DuelFighterResult {
                id: r.id.clone(),
                name: r.name.clone(),
                cat_id: r.cat_id.clone(),
                weapon: r.weapon,
                iai_armed: r.iai_armed,
                parries_left: r.parries_left,
                hammer_streak: r.hammer_streak,
                marked: r.marked,
                hp: r.hp,
                max_hp: DUEL_MAX_HP,
                net_wpm: sc.wpm,
                accuracy: (sc.accuracy * 10.0).round() / 10.0,
            }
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
        attack_kind,
        attacker_weapon,
        defender_weapon,
        parried,
        parry_missed,
        marked_hit,
        fighters,
    })
}

fn finalize_duel_match_plan(inner: &mut RoomInner, now: Instant) -> PendingFinalization {
    let mut standings: Vec<Standing> = inner
        .racers
        .iter()
        .filter(|r| !r.spectating)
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
            let base_pts = r.total_points_sum;
            Standing {
                rank: 0,
                id: r.id.clone(),
                name: r.name.clone(),
                cat_id: r.cat_id.clone(),
                hat_id: r.hat_id.clone(),
                necklace_id: r.necklace_id.clone(),
                badge_id: r.badge_id.clone(),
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

    let is_practice = inner.practice_dummy_wpm.is_some();
    let today_days = db::utc_days_now();
    let mut rewards = Vec::new();
    for (idx, s) in standings.iter_mut().enumerate() {
        s.rank = idx + 1;
        if !is_practice {
            if s.rank == 1 && s.hp > 0 {
                s.points_preview = s.points_preview.saturating_add(30);
            } else if s.rounds_won > 0 {
                s.points_preview = s.points_preview.saturating_add(10);
            }
        }
        if !s.is_bot && s.net_wpm > 0 {
            if let Some(racer) = inner.racers.iter().find(|r| r.id == s.id) {
                if let Some(ref pid) = racer.player_id {
                    rewards.push((
                        idx,
                        db::BattleRewardInput {
                            player_id: pid.clone(),
                            base_points: s.points_preview,
                            source: if is_practice { "solo" } else { "battle" },
                            mode: Some(if is_practice { "train" } else { "duel" }),
                            duration_secs: 0,
                            net_wpm: s.net_wpm,
                            raw_wpm: s.raw_wpm.max(s.net_wpm),
                            accuracy: s.accuracy,
                            laps: 0.0,
                            cat_id: Some(s.cat_id.clone()),
                        },
                    ));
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
    inner.results_seq = inner.results_seq.wrapping_add(1);
    inner.last_results = None;
    PendingFinalization {
        results_seq: inner.results_seq,
        today_days,
        standings,
        rewards,
    }
}

#[cfg(test)]
fn finalize_duel_match_locked(inner: &mut RoomInner, now: Instant, db: &Db) -> String {
    let mut pending = finalize_duel_match_plan(inner, now);
    if !pending.rewards.is_empty() {
        let batch: Vec<db::BattleRewardInput> =
            pending.rewards.iter().map(|(_, r)| r.clone()).collect();
        let outcomes = db.credit_battle_rewards(&batch, pending.today_days);
        for ((idx, _), outcome) in pending.rewards.iter().zip(outcomes) {
            if let Some(outcome) = outcome {
                pending.standings[*idx].points_preview = outcome.points_awarded;
            }
        }
    }
    inner.last_results = Some(pending.standings.clone());
    to_json(&ServerMsg::RaceResults {
        standings: pending.standings,
    })
}

struct TickAction {
    broadcasts: Vec<String>,
    pending_finalization: Option<PendingFinalization>,
    clear_public_key: Option<(u16, String)>,
    prune_room: bool,
}

impl Room {
    #[cfg(test)]
    fn tick(
        &self,
        now: Instant,
        word_pool: &[&str],
        quote_pool: &[QuoteDef],
        countdown_total: u64,
        collect_grace_ms: u64,
        db: &Db,
    ) -> TickAction {
        let mut action = self.tick_step(now, word_pool, quote_pool, countdown_total, collect_grace_ms);
        if let Some(pending) = action.pending_finalization.take() {
            action.broadcasts.push(commit_finalization_sync(self, db, pending));
        }
        action
    }

    fn tick_step(
        &self,
        now: Instant,
        word_pool: &[&str],
        quote_pool: &[QuoteDef],
        countdown_total: u64,
        collect_grace_ms: u64,
    ) -> TickAction {
        let mut inner = self.inner.lock().unwrap_or_else(|e| e.into_inner());
        let mut action = TickAction {
            broadcasts: Vec::new(),
            pending_finalization: None,
            clear_public_key: None,
            prune_room: false,
        };

        let connected_humans = inner.racers.iter().filter(|r| !r.is_bot && r.connected).count();

        if let Phase::DuelParryQte {
            started_at,
            delay_ms,
            window_ms,
            ..
        } = inner.phase
        {
            if connected_humans == 0 {
                action.prune_room = true;
                return action;
            }
            let elapsed_ms = now.saturating_duration_since(started_at).as_millis() as u64;
            if elapsed_ms > delay_ms + window_ms + PARRY_QTE_TAIL_GRACE_MS {
                if let Phase::DuelParryQte { pending, .. } =
                    std::mem::replace(&mut inner.phase, Phase::Finished { empty_since: None })
                {
                    action
                        .broadcasts
                        .push(finish_duel_round_locked(&mut inner, now, pending, true));
                }
            }
            return action;
        }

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
                            spawn_bot_locked(&mut inner, false);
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

                for r in inner.racers.iter_mut() {
                    if r.spectating {
                        continue;
                    }
                    let cap = max_chars;
                    if let Some(ref mut bot) = r.bot {
                        if r.submitted.is_none() {
                            let (chars, wpm) = bots::step_bot(bot, elapsed_secs, dt, cap);
                            r.chars = chars;
                            r.wpm = wpm;
                            if is_duel && cap > 0 && usize::try_from(chars).unwrap_or(0) >= cap {
                                let s = bots::finalize_bot_score_with_elapsed(bot, elapsed_secs);
                                r.submitted = Some(SubmittedScore {
                                    net_wpm: s.net_wpm,
                                    raw_wpm: s.raw_wpm,
                                    accuracy: s.accuracy,
                                    laps: s.laps,
                                    points_preview: s.points_preview,
                                    clean_chars: s.accuracy >= 100.0,
                                    finished_prompt: true,
                                });
                            }
                        }
                    }
                }

                let all_duel_finished_early = is_duel
                    && inner
                        .racers
                        .iter()
                        .filter(|r| !r.spectating && (r.is_bot || r.connected))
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
                    inner.phase = Phase::Collecting {
                        started_at: now,
                        race_started_at: started_at,
                    };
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
                            .filter(|r| !r.spectating)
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
            Phase::Collecting { started_at, .. } => {
                let all_submitted = inner
                    .racers
                    .iter()
                    .filter(|r| !r.spectating && !r.is_bot && r.connected)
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
                        action.pending_finalization = Some(finalize_race_plan(&mut inner, now));
                    }
                }
            }
            Phase::DuelParryQte { .. } => unreachable!("handled before phase clone"),
            Phase::DuelIntermission { started_at, ko } => {
                if connected_humans == 0 {
                    action.prune_room = true;
                    return action;
                }
                if now.saturating_duration_since(started_at).as_millis() as u64 >= DUEL_INTERMISSION_MS {
                    if ko {
                        action.pending_finalization = Some(finalize_duel_match_plan(&mut inner, now));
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
            active_ws: AtomicUsize::new(0),
            active_ws_per_ip: Mutex::new(HashMap::new()),
            create_private_limiter: profile::LinkRateLimiter::with_limits(
                Duration::from_secs(60),
                CREATE_PRIVATE_MAX_PER_MIN,
            ),
            join_private_limiter: profile::LinkRateLimiter::with_limits(
                Duration::from_secs(60),
                JOIN_PRIVATE_MAX_PER_MIN,
            ),
            practice_limiter: profile::LinkRateLimiter::with_limits(
                Duration::from_secs(60),
                START_PRACTICE_MAX_PER_MIN,
            ),
            public_join_limiter: profile::LinkRateLimiter::with_limits(
                Duration::from_secs(60),
                JOIN_PUBLIC_MAX_PER_MIN,
            ),
            public_wait_secs,
            countdown_secs,
            collect_grace_ms,
        }
    }

    fn try_acquire_ws(self: &Arc<Self>, ip: &str) -> Option<WsGuard> {
        let mut per_ip = self
            .active_ws_per_ip
            .lock()
            .unwrap_or_else(|e| e.into_inner());
        let ip_count = per_ip.get(ip).copied().unwrap_or(0);
        if ip_count >= MAX_WS_PER_IP {
            return None;
        }
        let mut cur = self.active_ws.load(Ordering::Acquire);
        loop {
            if cur >= MAX_WS_CONNECTIONS {
                return None;
            }
            match self.active_ws.compare_exchange_weak(
                cur,
                cur + 1,
                Ordering::AcqRel,
                Ordering::Acquire,
            ) {
                Ok(_) => {
                    per_ip.insert(ip.to_string(), ip_count + 1);
                    return Some(WsGuard {
                        hub: Arc::clone(self),
                        ip: ip.to_string(),
                    });
                }
                Err(next) => cur = next,
            }
        }
    }

    fn allow_create_private(&self, ip: &str, now: Instant) -> bool {
        self.create_private_limiter.check_and_record(ip, now)
    }

    fn allow_join_private(&self, ip: &str, now: Instant) -> bool {
        self.join_private_limiter.check_and_record(ip, now)
    }

    fn allow_start_practice(&self, ip: &str, now: Instant) -> bool {
        self.practice_limiter.check_and_record(ip, now)
    }

    fn allow_join_public(&self, ip: &str, now: Instant) -> bool {
        self.public_join_limiter.check_and_record(ip, now)
    }

    #[cfg(test)]
    fn resolve_human_cat(
        &self,
        player_id: Option<&str>,
        raw: &str,
    ) -> ResolvedHumanCat {
        resolve_human_cat_on_db(&self.db, player_id, raw)
    }

    async fn resolve_human_cat_async(
        &self,
        player_id: Option<String>,
        raw: String,
    ) -> ResolvedHumanCat {
        if player_id.is_none() {
            return ("mochi".to_string(), None, None, None);
        }
        self.db
            .run(move |db| resolve_human_cat_on_db(db, player_id.as_deref(), &raw))
            .await
    }

    pub fn is_active_private_room(&self, code: &str) -> bool {
        let room = {
            let hub = self.inner.lock().unwrap_or_else(|e| e.into_inner());
            hub.rooms.get(code).cloned()
        };
        let Some(room) = room else { return false };
        let inner = room.inner.lock().unwrap_or_else(|e| e.into_inner());
        !inner.is_public && inner.practice_dummy_wpm.is_none()
    }

    fn room_has_no_connected_humans(room: &Room) -> bool {
        let inner = room.inner.lock().unwrap_or_else(|e| e.into_inner());
        inner.racers.iter().all(|r| r.is_bot || !r.connected)
    }

    fn spawn_ticker(self: &Arc<Self>, code: String, room: Arc<Room>) {
        let hub = Arc::clone(self);
        tokio::spawn(async move {
            let mut interval = tokio::time::interval(Duration::from_millis(TICK_INTERVAL_MS));
            loop {
                interval.tick().await;
                let action = room.tick_step(
                    Instant::now(),
                    &hub.word_pool,
                    &hub.quote_pool,
                    hub.countdown_secs,
                    hub.collect_grace_ms,
                );
                for msg in action.broadcasts {
                    let _ = room.tx.send(msg);
                }
                if let Some(pending) = action.pending_finalization {
                    let res_msg = commit_finalization_async(&room, &hub.db, pending).await;
                    let _ = room.tx.send(res_msg);
                }
                if action.clear_public_key.is_some() || action.prune_room {
                    let mut h = hub.inner.lock().unwrap_or_else(|e| e.into_inner());
                    if let Some(key) = action.clear_public_key {
                        if h.public_waiting.get(&key).map(String::as_str) == Some(code.as_str()) {
                            h.public_waiting.remove(&key);
                        }
                    }
                    if action.prune_room && Self::room_has_no_connected_humans(&room) {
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
        let (tx, _) = broadcast::channel(BROADCAST_CAPACITY);
        let wait_deadline = if is_public {
            Some(now + Duration::from_secs(self.public_wait_secs))
        } else {
            None
        };
        let room = Arc::new(Room {
            inner: Mutex::new(RoomInner {
                code: code.clone(),
                is_public,
                practice_dummy_wpm: None,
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
                results_seq: 0,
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

    #[allow(clippy::too_many_arguments)]
    #[cfg(test)]
    pub fn join_public(
        self: &Arc<Self>,
        duration_secs: u16,
        player_id: Option<String>,
        name: &str,
        cat_id: &str,
        race_style: Option<&str>,
        weapon: Option<&str>,
        spawn_ticker: bool,
    ) -> JoinResult {
        let resolved = self.resolve_human_cat(player_id.as_deref(), cat_id);
        self.join_public_with_cat(duration_secs, player_id, name, resolved, race_style, weapon, spawn_ticker)
    }

    #[allow(clippy::too_many_arguments)]
    fn join_public_with_cat(
        self: &Arc<Self>,
        duration_secs: u16,
        player_id: Option<String>,
        name: &str,
        (safe_cat, hat_id, necklace_id, badge_id): ResolvedHumanCat,
        race_style: Option<&str>,
        weapon: Option<&str>,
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
                let racer_id = add_human_locked(
                    &mut inner,
                    player_id,
                    name,
                    &safe_cat,
                    hat_id,
                    necklace_id,
                    badge_id,
                    Weapon::from_opt(weapon),
                    true,
                );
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
            let id = add_human_locked(
                &mut inner,
                player_id,
                name,
                &safe_cat,
                hat_id,
                necklace_id,
                badge_id,
                Weapon::from_opt(weapon),
                true,
            );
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

    #[allow(clippy::too_many_arguments)]
    #[cfg(test)]
    pub fn create_private(
        self: &Arc<Self>,
        duration_secs: u16,
        player_id: Option<String>,
        name: &str,
        cat_id: &str,
        race_style: Option<&str>,
        weapon: Option<&str>,
        spawn_ticker: bool,
    ) -> JoinResult {
        let resolved = self.resolve_human_cat(player_id.as_deref(), cat_id);
        self.create_private_with_cat(duration_secs, player_id, name, resolved, race_style, weapon, spawn_ticker)
    }

    #[allow(clippy::too_many_arguments)]
    fn create_private_with_cat(
        self: &Arc<Self>,
        duration_secs: u16,
        player_id: Option<String>,
        name: &str,
        (safe_cat, hat_id, necklace_id, badge_id): ResolvedHumanCat,
        race_style: Option<&str>,
        weapon: Option<&str>,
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
        let now = Instant::now();
        let (code, room) = {
            let mut hub = self.inner.lock().unwrap_or_else(|e| e.into_inner());
            self.create_room_locked(&mut hub, false, eff_duration, style, now)?
        };
        let rx = room.tx.subscribe();
        let (racer_id, state_msg) = {
            let mut inner = room.inner.lock().unwrap_or_else(|e| e.into_inner());
            let id = add_human_locked(
                &mut inner,
                player_id,
                name,
                &safe_cat,
                hat_id,
                necklace_id,
                badge_id,
                Weapon::from_opt(weapon),
                true,
            );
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

    #[cfg(test)]
    pub fn start_practice(
        self: &Arc<Self>,
        player_id: Option<String>,
        name: &str,
        cat_id: &str,
        weapon: Option<&str>,
        dummy_wpm: u32,
        spawn_ticker: bool,
    ) -> JoinResult {
        let resolved = self.resolve_human_cat(player_id.as_deref(), cat_id);
        self.start_practice_with_cat(player_id, name, resolved, weapon, dummy_wpm, spawn_ticker)
    }

    fn start_practice_with_cat(
        self: &Arc<Self>,
        player_id: Option<String>,
        name: &str,
        (safe_cat, hat_id, necklace_id, badge_id): ResolvedHumanCat,
        weapon: Option<&str>,
        dummy_wpm: u32,
        spawn_ticker: bool,
    ) -> JoinResult {
        let clamped_wpm = dummy_wpm.clamp(PRACTICE_MIN_WPM, PRACTICE_MAX_WPM);
        let now = Instant::now();
        let (code, room) = {
            let mut hub = self.inner.lock().unwrap_or_else(|e| e.into_inner());
            self.create_room_locked(&mut hub, false, DUEL_ROUND_SECS, "duel".to_string(), now)?
        };
        let rx = room.tx.subscribe();
        let (racer_id, state_msg) = {
            let mut inner = room.inner.lock().unwrap_or_else(|e| e.into_inner());
            inner.practice_dummy_wpm = Some(clamped_wpm);
            let id = add_human_locked(
                &mut inner,
                player_id,
                name,
                &safe_cat,
                hat_id,
                necklace_id,
                badge_id,
                Weapon::from_opt(weapon),
                true,
            );
            inner.host_id = Some(id.clone());
            spawn_bot_locked(&mut inner, false);
            if let Some(dummy) = inner.racers.last_mut() {
                dummy.name = "DummyBot".to_string();
                dummy.weapon = Weapon::Sword;
                let mut rng = rand::thread_rng();
                dummy.bot = Some(bots::new_practice_bot_state(clamped_wpm, &mut rng));
            }
            let msg = start_countdown_locked(
                &mut inner,
                now,
                &self.word_pool,
                &self.quote_pool,
                self.countdown_secs,
            );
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

    #[cfg(test)]
    pub fn join_private(
        self: &Arc<Self>,
        raw_code: &str,
        player_id: Option<String>,
        name: &str,
        cat_id: &str,
        weapon: Option<&str>,
    ) -> JoinResult {
        let resolved = self.resolve_human_cat(player_id.as_deref(), cat_id);
        self.join_private_with_cat(raw_code, player_id, name, resolved, weapon)
    }

    fn join_private_with_cat(
        self: &Arc<Self>,
        raw_code: &str,
        player_id: Option<String>,
        name: &str,
        (safe_cat, hat_id, necklace_id, badge_id): ResolvedHumanCat,
        weapon: Option<&str>,
    ) -> JoinResult {
        let code = raw_code.trim().to_ascii_uppercase();
        let room = {
            let hub = self.inner.lock().unwrap_or_else(|e| e.into_inner());
            hub.rooms.get(&code).cloned()
        }
        .ok_or("room not found or expired")?;

        let now = Instant::now();
        let mut inner = room.inner.lock().unwrap_or_else(|e| e.into_inner());
        if inner.is_public || inner.practice_dummy_wpm.is_some() {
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
        if inner.is_duel()
            && inner.racers.iter().filter(|r| !r.temp_bot).count() >= DUEL_MAX_RACERS
        {
            return Err("1v1 duel room is full (2/2)");
        }
        if inner.racers.len() >= PRIVATE_MAX_RACERS {
            return Err("private room is full");
        }

        let rx = room.tx.subscribe();
        let becomes_host = inner.host_id.is_none();
        let racer_id = add_human_locked(
            &mut inner,
            player_id,
            name,
            &safe_cat,
            hat_id,
            necklace_id,
            badge_id,
            Weapon::from_opt(weapon),
            becomes_host,
        );
        if becomes_host {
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

    #[cfg(test)]
    pub fn leave_room(&self, room: &Arc<Room>, racer_id: &str) {
        if let Some(pending) = self.leave_room_step(room, racer_id) {
            let msg = commit_finalization_sync(room, &self.db, pending);
            let _ = room.tx.send(msg);
        }
    }

    async fn leave_room_async(&self, room: &Arc<Room>, racer_id: &str) {
        if let Some(pending) = self.leave_room_step(room, racer_id) {
            let msg = commit_finalization_async(room, &self.db, pending).await;
            let _ = room.tx.send(msg);
        }
    }

    fn leave_room_step(&self, room: &Arc<Room>, racer_id: &str) -> Option<PendingFinalization> {
        let now = Instant::now();
        let mut inner = room.inner.lock().unwrap_or_else(|e| e.into_inner());

        let was_spectator = inner
            .racers
            .iter()
            .find(|r| r.id == racer_id)
            .is_some_and(|r| r.spectating);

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
            let next_host = inner
                .racers
                .iter()
                .find(|r| !r.is_bot && r.connected)
                .map(|r| r.id.clone());
            if let (Some(ref nh), true) = (&next_host, matches!(inner.phase, Phase::Waiting { .. }))
            {
                if let Some(r) = inner.racers.iter_mut().find(|r| &r.id == nh) {
                    r.ready = true;
                }
            }
            inner.host_id = next_host;
        }

        let remaining_humans = inner.racers.iter().filter(|r| !r.is_bot && r.connected).count();
        let mut clear_public: Option<(u16, String)> = None;
        let mut prune_now = false;
        let mut bcasts: Vec<String> = Vec::new();

        let is_public = inner.is_public;
        let is_practice = inner.practice_dummy_wpm.is_some();
        let duration_secs = inner.duration_secs;
        let race_style = inner.race_style.clone();
        let mut pending_finalization: Option<PendingFinalization> = None;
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
                    if is_practice {
                        prune_now = true;
                    } else {
                        *empty_since = Some(now);
                    }
                }
                _ => {
                    prune_now = true;
                }
            }
        } else if inner.is_duel()
            && !was_spectator
            && matches!(
                inner.phase,
                Phase::Countdown { .. }
                    | Phase::Racing { .. }
                    | Phase::Collecting { .. }
                    | Phase::DuelParryQte { .. }
                    | Phase::DuelIntermission { .. }
            )
        {
            if let Some(left) = inner.racers.iter_mut().find(|r| r.id == racer_id) {
                left.hp = 0;
            }
            pending_finalization = Some(finalize_duel_match_plan(&mut inner, now));
            bcasts.push(room_state_json(&inner, now));
        } else if matches!(inner.phase, Phase::Collecting { .. }) {
            let all_submitted = inner
                .racers
                .iter()
                .filter(|r| !r.spectating && !r.is_bot && r.connected)
                .all(|r| r.submitted.is_some());
            if all_submitted {
                if inner.is_duel() {
                    let dur = f64::from(inner.duration_secs);
                    let round_msg = resolve_duel_round_locked(&mut inner, now, dur);
                    bcasts.push(round_msg);
                    bcasts.push(room_state_json(&inner, now));
                } else {
                    pending_finalization = Some(finalize_race_plan(&mut inner, now));
                    bcasts.push(room_state_json(&inner, now));
                }
            } else {
                bcasts.push(room_state_json(&inner, now));
            }
        } else {
            bcasts.push(room_state_json(&inner, now));
        }

        let code = inner.code.clone();
        drop(inner);

        for msg in bcasts {
            let _ = room.tx.send(msg);
        }
        if clear_public.is_some() || prune_now {
            let mut hub = self.inner.lock().unwrap_or_else(|e| e.into_inner());
            if let Some(key) = clear_public {
                if hub.public_waiting.get(&key).map(String::as_str) == Some(code.as_str()) {
                    hub.public_waiting.remove(&key);
                }
            }
            if prune_now && Self::room_has_no_connected_humans(room) {
                hub.rooms.remove(&code);
            }
        }
        pending_finalization
    }

    #[cfg(test)]
    fn handle_room_action(
        &self,
        room: &Arc<Room>,
        racer_id: &str,
        msg: ClientMsg,
    ) -> Option<String> {
        self.handle_room_action_at(room, racer_id, msg, Instant::now())
    }

    #[cfg(test)]
    fn handle_room_action_at(
        &self,
        room: &Arc<Room>,
        racer_id: &str,
        msg: ClientMsg,
        now: Instant,
    ) -> Option<String> {
        if let ClientMsg::UpdateProfile { name, cat_id } = msg {
            if let Some(pid) = self.waiting_racer_player_id(room, racer_id) {
                let resolved = self.resolve_human_cat(pid.as_deref(), &cat_id);
                self.apply_profile_update(room, racer_id, &name, resolved);
            }
            return None;
        }
        let (err, pending) = self.handle_room_action_step(room, racer_id, msg, now);
        if let Some(pending) = pending {
            let res_msg = commit_finalization_sync(room, &self.db, pending);
            let _ = room.tx.send(res_msg);
        }
        err
    }

    async fn handle_room_action_async(
        &self,
        room: &Arc<Room>,
        racer_id: &str,
        msg: ClientMsg,
    ) -> Option<String> {
        if let ClientMsg::UpdateProfile { name, cat_id } = msg {
            if let Some(pid) = self.waiting_racer_player_id(room, racer_id) {
                let resolved = self.resolve_human_cat_async(pid, cat_id).await;
                self.apply_profile_update(room, racer_id, &name, resolved);
            }
            return None;
        }
        let (err, pending) = self.handle_room_action_step(room, racer_id, msg, Instant::now());
        if let Some(pending) = pending {
            let res_msg = commit_finalization_async(room, &self.db, pending).await;
            let _ = room.tx.send(res_msg);
        }
        err
    }

    fn waiting_racer_player_id(&self, room: &Arc<Room>, racer_id: &str) -> Option<Option<String>> {
        let inner = room.inner.lock().unwrap_or_else(|e| e.into_inner());
        if !matches!(inner.phase, Phase::Waiting { .. }) {
            return None;
        }
        inner
            .racers
            .iter()
            .find(|r| r.id == racer_id)
            .map(|r| r.player_id.clone())
    }

    fn apply_profile_update(
        &self,
        room: &Arc<Room>,
        racer_id: &str,
        name: &str,
        (safe_cat, hat_id, necklace_id, badge_id): ResolvedHumanCat,
    ) {
        let now = Instant::now();
        let bcast = {
            let mut inner = room.inner.lock().unwrap_or_else(|e| e.into_inner());
            if !matches!(inner.phase, Phase::Waiting { .. }) {
                None
            } else if let Some(r) = inner.racers.iter_mut().find(|r| r.id == racer_id) {
                r.name = db::sanitize_nickname(name);
                r.cat_id = safe_cat;
                r.hat_id = hat_id;
                r.necklace_id = necklace_id;
                r.badge_id = badge_id;
                Some(room_state_json(&inner, now))
            } else {
                None
            }
        };
        if let Some(msg) = bcast {
            let _ = room.tx.send(msg);
        }
    }

    fn handle_room_action_step(
        &self,
        room: &Arc<Room>,
        racer_id: &str,
        msg: ClientMsg,
        now: Instant,
    ) -> (Option<String>, Option<PendingFinalization>) {
        let mut inner = room.inner.lock().unwrap_or_else(|e| e.into_inner());
        let mut bcast: Option<String> = None;
        let mut pending_finalization: Option<PendingFinalization> = None;
        let mut direct_err: Option<String> = None;

        match msg {
            ClientMsg::UpdateProfile { .. } => {}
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
            ClientMsg::SetWeapon { weapon } => {
                if !inner.is_duel() {
                    direct_err = Some("weapons can only be chosen in 1v1 duel rooms".into());
                } else if !matches!(inner.phase, Phase::Waiting { .. }) {
                    direct_err = Some("can only change weapon while waiting".into());
                } else if let Some(r) = inner.racers.iter_mut().find(|r| r.id == racer_id) {
                    r.weapon = Weapon::from_opt(Some(&weapon));
                    bcast = Some(room_state_json(&inner, now));
                }
            }
            ClientMsg::SetReady { ready } => {
                if inner.is_public {
                    direct_err = Some("public rooms auto-ready all players".into());
                } else if !matches!(inner.phase, Phase::Waiting { .. }) {
                    direct_err = Some("can only toggle ready while waiting".into());
                } else if inner.host_id.as_deref() == Some(racer_id) {
                    direct_err = Some("the room host is always ready".into());
                } else if let Some(r) = inner.racers.iter_mut().find(|r| r.id == racer_id) {
                    r.ready = ready;
                    if ready {
                        r.last_pinged_at = None;
                    }
                    bcast = Some(room_state_json(&inner, now));
                }
            }
            ClientMsg::PingPlayer { target_id } => {
                if inner.is_public || inner.host_id.as_deref() != Some(racer_id) {
                    direct_err = Some("only the private room host can ping players".into());
                } else if !matches!(inner.phase, Phase::Waiting { .. }) {
                    direct_err = Some("can only ping players while waiting".into());
                } else if inner.host_id.as_deref() == Some(target_id.as_str()) {
                    direct_err = Some("cannot ping the host".into());
                } else {
                    let from_name = inner
                        .racers
                        .iter()
                        .find(|r| r.id == racer_id)
                        .map(|r| r.name.clone())
                        .unwrap_or_else(|| "Host".into());
                    match inner.racers.iter_mut().find(|r| r.id == target_id) {
                        None => direct_err = Some("player not found".into()),
                        Some(t) if t.is_bot || !t.connected => {
                            direct_err = Some("cannot ping that player".into());
                        }
                        Some(t) if t.ready => {
                            direct_err = Some("player is already ready".into());
                        }
                        Some(t)
                            if t.last_pinged_at.is_some_and(|prev| {
                                now.saturating_duration_since(prev)
                                    < Duration::from_secs(PING_COOLDOWN_SECS)
                            }) =>
                        {
                            direct_err = Some("Wait a few seconds before pinging again.".into());
                        }
                        Some(t) => {
                            t.last_pinged_at = Some(now);
                            bcast = Some(to_json(&ServerMsg::ReadyPing {
                                target_id,
                                from_name,
                            }));
                        }
                    }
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
                    spawn_bot_locked(&mut inner, false);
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
                    let ready_count = inner
                        .racers
                        .iter()
                        .filter(|r| r.ready && (r.is_bot || r.connected))
                        .count();
                    if inner.is_duel() {
                        if ready_count < 1 {
                            direct_err = Some("need at least 1 ready fighter".into());
                        } else {
                            if ready_count == 1 {
                                spawn_bot_locked(&mut inner, true);
                            }
                            for r in inner.racers.iter_mut() {
                                r.spectating = !r.ready;
                            }
                            bcast = Some(start_countdown_locked(
                                &mut inner,
                                now,
                                &self.word_pool,
                                &self.quote_pool,
                                self.countdown_secs,
                            ));
                        }
                    } else if ready_count < 2 {
                        direct_err = Some(
                            "need at least 2 ready racers (wait for players to ready up or add a bot)"
                                .into(),
                        );
                    } else {
                        for r in inner.racers.iter_mut() {
                            r.spectating = !r.ready;
                        }
                        bcast = Some(start_countdown_locked(
                            &mut inner,
                            now,
                            &self.word_pool,
                            &self.quote_pool,
                            self.countdown_secs,
                        ));
                    }
                }
            }
            ClientMsg::Rematch => {
                if inner.is_public || inner.host_id.as_deref() != Some(racer_id) {
                    direct_err = Some("only the private room host can start a rematch".into());
                } else if !matches!(inner.phase, Phase::Finished { .. }) {
                    direct_err = Some("battle is not finished yet".into());
                } else {
                    let host_id_snap = inner.host_id.clone();
                    inner
                        .racers
                        .retain(|r| (r.is_bot && !r.temp_bot) || (!r.is_bot && r.connected));
                    for r in inner.racers.iter_mut() {
                        r.chars = 0;
                        r.wpm = 0;
                        r.submitted = None;
                        r.hp = DUEL_MAX_HP;
                        r.iai_armed = false;
                        r.parries_left = KATANA_MAX_PARRIES;
                        r.hammer_streak = 0;
                        r.marked = false;
                        r.spectating = false;
                        r.last_pinged_at = None;
                        r.ready = r.is_bot || host_id_snap.as_deref() == Some(r.id.as_str());
                        r.rounds_won = 0;
                        r.total_damage = 0;
                        r.best_round_wpm = 0;
                        r.total_wpm_sum = 0;
                        r.total_acc_sum = 0.0;
                        r.total_points_sum = 0;
                        r.rounds_scored = 0;
                    }
                    inner.round = 0;
                    inner.quote_source = None;
                    inner.last_results = None;
                    if inner.practice_dummy_wpm.is_some() {
                        bcast = Some(start_countdown_locked(
                            &mut inner,
                            now,
                            &self.word_pool,
                            &self.quote_pool,
                            self.countdown_secs,
                        ));
                    } else {
                        inner.phase = Phase::Waiting {
                            wait_deadline: None,
                            empty_since: None,
                        };
                        bcast = Some(room_state_json(&inner, now));
                    }
                }
            }
            ClientMsg::Progress { chars, wpm } => {
                if matches!(inner.phase, Phase::Racing { .. }) {
                    let cap = inner.max_chars as u32;
                    if let Some(r) = inner
                        .racers
                        .iter_mut()
                        .find(|r| r.id == racer_id && !r.spectating)
                    {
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
                    let dur_ms = u64::from(inner.duration_secs) * 1000;
                    let server_ms_opt = match inner.phase {
                        Phase::Racing { started_at, .. } if now >= started_at => {
                            Some(now.saturating_duration_since(started_at).as_millis() as u64)
                        }
                        Phase::Collecting { race_started_at, .. } if now >= race_started_at => {
                            Some(
                                (now.saturating_duration_since(race_started_at).as_millis() as u64)
                                    .min(dur_ms),
                            )
                        }
                        _ => None,
                    };
                    let racing_elapsed_exceeded = server_ms_opt
                        .is_some_and(|server_ms| elapsed_ms > server_ms.saturating_add(SUBMIT_ELAPSED_GRACE_MS));
                    let can_submit = inner
                        .racers
                        .iter()
                        .any(|r| r.id == racer_id && !r.spectating && r.submitted.is_none());
                    if can_submit && racing_elapsed_exceeded {
                        direct_err = Some("elapsed_ms exceeds server elapsed time".into());
                    } else if can_submit {
                        // Floor early-finish elapsed_ms to server elapsed time minus network jitter
                        // so players cannot under-report elapsed_ms after stalling to inflate WPM.
                        let finished_early = completed_words.len() == inner.words.len();
                        let effective_elapsed_ms = if finished_early {
                            if let Some(server_ms) = server_ms_opt {
                                elapsed_ms
                                    .max(server_ms.saturating_sub(SUBMIT_ELAPSED_UNDER_GRACE_MS))
                                    .min(dur_ms.max(elapsed_ms))
                            } else {
                                elapsed_ms
                            }
                        } else {
                            elapsed_ms
                        };
                        let req = FinishRunRequest {
                            run_id: String::new(),
                            completed_words,
                            current_word,
                            elapsed_ms: effective_elapsed_ms,
                            keystrokes,
                            dirty_words: Vec::new(),
                        };
                        match runs::score_run(&inner.words, inner.duration_secs, &req) {
                            Ok(res) => {
                                let clean_chars = res.chars.incorrect == 0
                                    && res.chars.extra == 0
                                    && res.chars.missed == 0;
                                let finished_prompt = req.completed_words.len() == inner.words.len();
                                let scored = SubmittedScore {
                                    net_wpm: res.net_wpm,
                                    raw_wpm: res.raw_wpm,
                                    accuracy: res.accuracy,
                                    laps: res.laps,
                                    points_preview: res.points_preview,
                                    clean_chars,
                                    finished_prompt,
                                };
                                if let Some(r) = inner.racers.iter_mut().find(|r| r.id == racer_id) {
                                    r.submitted = Some(scored);
                                }
                            }
                            Err(err_msg) => {
                                direct_err = Some(err_msg.to_string());
                            }
                        }
                        if inner.is_duel() {
                            if let Phase::Racing { started_at, .. } = inner.phase {
                                let all_done = inner
                                    .racers
                                    .iter()
                                    .filter(|r| !r.spectating && (r.is_bot || r.connected))
                                    .all(|r| r.submitted.is_some());
                                if all_done {
                                    let elapsed = now.saturating_duration_since(started_at).as_secs_f64();
                                    bcast = Some(resolve_duel_round_locked(&mut inner, now, elapsed));
                                }
                            } else if matches!(inner.phase, Phase::Collecting { .. }) {
                                let all_done = inner
                                    .racers
                                    .iter()
                                    .filter(|r| !r.spectating && !r.is_bot && r.connected)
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
                                .filter(|r| !r.spectating && !r.is_bot && r.connected)
                                .all(|r| r.submitted.is_some());
                            if all_done {
                                pending_finalization = Some(finalize_race_plan(&mut inner, now));
                            }
                        }
                    }
                }
            }
            ClientMsg::ParryPress { round } => {
                let qte_info = match inner.phase {
                    Phase::DuelParryQte {
                        started_at,
                        delay_ms,
                        window_ms,
                        ref defender_id,
                        ..
                    } if inner.round == round && defender_id == racer_id => {
                        Some((started_at, delay_ms, window_ms))
                    }
                    _ => None,
                };
                if let Some((started_at, delay_ms, window_ms)) = qte_info {
                    let elapsed_ms = now.saturating_duration_since(started_at).as_millis() as u64;
                    if elapsed_ms >= PARRY_QTE_STRAY_GRACE_MS {
                        let parry_ok =
                            elapsed_ms >= delay_ms && elapsed_ms <= delay_ms + window_ms + PARRY_QTE_TAIL_GRACE_MS;
                        if let Phase::DuelParryQte { mut pending, .. } =
                            std::mem::replace(&mut inner.phase, Phase::Finished { empty_since: None })
                        {
                            if pending.defender_slot == 0 {
                                if let Some(ref mut f) = pending.f0 {
                                    f.parry_success = parry_ok;
                                }
                            } else if let Some(ref mut f) = pending.f1 {
                                f.parry_success = parry_ok;
                            }
                            bcast = Some(finish_duel_round_locked(&mut inner, now, pending, !parry_ok));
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
        (
            direct_err.map(|message| to_json(&ServerMsg::Error { message })),
            pending_finalization,
        )
    }
}

type ResolvedHumanCat = (String, Option<String>, Option<String>, Option<String>);

fn resolve_human_cat_on_db(
    db: &Db,
    player_id: Option<&str>,
    raw: &str,
) -> ResolvedHumanCat {
    let cat_id = if raw == "mochi" {
        "mochi".to_string()
    } else if let Some(pid) = player_id {
        if db.owns_cat(pid, raw) {
            raw.to_string()
        } else {
            "mochi".to_string()
        }
    } else {
        "mochi".to_string()
    };
    let (hat_id, necklace_id) = player_id
        .map(|pid| db.get_cat_outfit(pid, &cat_id))
        .unwrap_or((None, None));
    let badge_id = player_id.and_then(|pid| db.get_active_badge(pid));
    (cat_id, hat_id, necklace_id, badge_id)
}

#[allow(clippy::too_many_arguments)]
fn add_human_locked(
    inner: &mut RoomInner,
    player_id: Option<String>,
    name: &str,
    cat_id: &str,
    hat_id: Option<String>,
    necklace_id: Option<String>,
    badge_id: Option<String>,
    weapon: Weapon,
    ready: bool,
) -> String {
    inner.next_racer_num += 1;
    let id = format!("p{}", inner.next_racer_num);
    inner.racers.push(Racer {
        id: id.clone(),
        player_id,
        name: db::sanitize_nickname(name),
        cat_id: cat_id.to_string(),
        hat_id,
        necklace_id,
        badge_id,
        is_bot: false,
        connected: true,
        weapon,
        iai_armed: false,
        parries_left: KATANA_MAX_PARRIES,
        hammer_streak: 0,
        marked: false,
        ready,
        spectating: false,
        temp_bot: false,
        last_pinged_at: None,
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
        total_points_sum: 0,
        rounds_scored: 0,
    });
    id
}

pub async fn ws_rooms(
    State(hub): State<Arc<RoomHub>>,
    extensions: Extensions,
    headers: HeaderMap,
    ws: WebSocketUpgrade,
) -> Response {
    if !profile::same_origin_ok(&headers) {
        return (StatusCode::FORBIDDEN, "cross-origin websocket rejected").into_response();
    }
    let ip = profile::client_ip_from_ext(&headers, &extensions);
    let Some(guard) = hub.try_acquire_ws(&ip) else {
        return (StatusCode::SERVICE_UNAVAILABLE, "server busy, try again shortly").into_response();
    };
    let player_id = match profile::extract_session_token(&headers) {
        Some(tok) => hub.db.run(move |db| db.resolve_session(&tok)).await,
        None => None,
    };
    ws.max_message_size(MAX_WS_MSG_BYTES)
        .max_frame_size(MAX_WS_MSG_BYTES)
        .on_upgrade(move |socket| handle_socket(socket, hub, player_id, ip, guard))
        .into_response()
}

type ActiveRoom = (Arc<Room>, String, broadcast::Receiver<String>);

async fn send_ws_err(socket: &mut WebSocket, message: &str) {
    let _ = socket
        .send(Message::Text(
            to_json(&ServerMsg::Error {
                message: message.into(),
            })
            .into(),
        ))
        .await;
}

async fn leave_if_active(hub: &Arc<RoomHub>, cur: &mut Option<ActiveRoom>) {
    if let Some((r, id, _)) = cur.take() {
        hub.leave_room_async(&r, &id).await;
    }
}

/// Returns `false` if the socket should close.
async fn handle_text_msg(
    text: &str,
    socket: &mut WebSocket,
    hub: &Arc<RoomHub>,
    player_id: &Option<String>,
    ip: &str,
    current: &mut Option<ActiveRoom>,
) -> bool {
    let Ok(msg) = serde_json::from_str::<ClientMsg>(text) else {
        send_ws_err(socket, "invalid message").await;
        return true;
    };
    let now = Instant::now();
    let join_res = match msg {
        ClientMsg::Leave => {
            leave_if_active(hub, current).await;
            return true;
        }
        ClientMsg::JoinPublic { duration_secs, name, cat_id, race_style, weapon } => {
            if !hub.allow_join_public(ip, now) {
                Err("too many public rooms joined — wait a moment")
            } else {
                leave_if_active(hub, current).await;
                let resolved = hub.resolve_human_cat_async(player_id.clone(), cat_id).await;
                hub.join_public_with_cat(duration_secs, player_id.clone(), &name, resolved, race_style.as_deref(), weapon.as_deref(), true)
            }
        }
        ClientMsg::CreatePrivate { duration_secs, name, cat_id, race_style, weapon } => {
            if !hub.allow_create_private(ip, now) {
                Err("too many private rooms created — wait a minute")
            } else {
                leave_if_active(hub, current).await;
                let resolved = hub.resolve_human_cat_async(player_id.clone(), cat_id).await;
                hub.create_private_with_cat(duration_secs, player_id.clone(), &name, resolved, race_style.as_deref(), weapon.as_deref(), true)
            }
        }
        ClientMsg::JoinPrivate { code, name, cat_id, weapon } => {
            let norm_code = code.trim().to_ascii_uppercase();
            if !hub.allow_join_private(ip, now) {
                Err("too many room join attempts — wait a moment")
            } else if !hub.is_active_private_room(&norm_code) {
                Err("room not found")
            } else {
                leave_if_active(hub, current).await;
                let resolved = hub.resolve_human_cat_async(player_id.clone(), cat_id).await;
                hub.join_private_with_cat(&norm_code, player_id.clone(), &name, resolved, weapon.as_deref())
            }
        }
        ClientMsg::StartPractice { name, cat_id, weapon, dummy_wpm } => {
            if !hub.allow_start_practice(ip, now) {
                Err("too many practice rooms created — wait a minute")
            } else {
                leave_if_active(hub, current).await;
                let resolved = hub.resolve_human_cat_async(player_id.clone(), cat_id).await;
                hub.start_practice_with_cat(player_id.clone(), &name, resolved, weapon.as_deref(), dummy_wpm, true)
            }
        }
        other => {
            if let Some((ref room, ref racer_id, _)) = current {
                if let Some(err_json) = hub.handle_room_action_async(room, racer_id, other).await {
                    let _ = socket.send(Message::Text(err_json.into())).await;
                }
            } else {
                send_ws_err(socket, "join or create a room first").await;
            }
            return true;
        }
    };
    match join_res {
        Ok((room, racer_id, rx, init)) => {
            for m in init {
                if socket.send(Message::Text(m.into())).await.is_err() {
                    hub.leave_room_async(&room, &racer_id).await;
                    return false;
                }
            }
            *current = Some((room, racer_id, rx));
        }
        Err(e) => send_ws_err(socket, e).await,
    }
    true
}

async fn recv_next_ws(
    socket: &mut WebSocket,
    current: &mut Option<ActiveRoom>,
) -> Option<Result<Option<Message>, ()>> {
    let sleep = tokio::time::sleep(WS_IDLE_TIMEOUT);
    tokio::pin!(sleep);
    loop {
        if let Some((ref room, _, ref mut rx)) = current {
            tokio::select! {
                _ = &mut sleep => return None,
                incoming = socket.recv() => {
                    return match incoming {
                        Some(Ok(msg)) => Some(Ok(Some(msg))),
                        _ => None,
                    };
                }
                bcast = rx.recv() => {
                    match bcast {
                        Ok(payload) => {
                            if socket.send(Message::Text(payload.into())).await.is_err() {
                                return None;
                            }
                        }
                        Err(broadcast::error::RecvError::Lagged(_)) => {
                            let snap = {
                                let inner = room.inner.lock().unwrap_or_else(|e| e.into_inner());
                                room_state_json(&inner, Instant::now())
                            };
                            if socket.send(Message::Text(snap.into())).await.is_err() {
                                return None;
                            }
                        }
                        Err(broadcast::error::RecvError::Closed) => return None,
                    }
                }
            }
        } else {
            tokio::select! {
                _ = &mut sleep => return None,
                incoming = socket.recv() => {
                    return match incoming {
                        Some(Ok(msg)) => Some(Ok(Some(msg))),
                        _ => None,
                    };
                }
            }
        }
    }
}

async fn handle_socket(
    mut socket: WebSocket,
    hub: Arc<RoomHub>,
    player_id: Option<String>,
    ip: String,
    _guard: WsGuard,
) {
    let mut current: Option<ActiveRoom> = None;
    let mut rate = MsgRateWindow::new(Instant::now());

    while let Some(Ok(Some(frame))) = recv_next_ws(&mut socket, &mut current).await {
        match frame {
            Message::Text(text) => {
                match rate.check(Instant::now()) {
                    MsgRateDecision::Allow => {}
                    MsgRateDecision::RejectNotify => {
                        send_ws_err(&mut socket, "too many messages — slow down").await;
                        continue;
                    }
                    MsgRateDecision::RejectSilent => continue,
                }
                if !handle_text_msg(&text, &mut socket, &hub, &player_id, &ip, &mut current).await {
                    break;
                }
            }
            Message::Ping(_) | Message::Pong(_) => {
                if matches!(rate.check(Instant::now()), MsgRateDecision::RejectNotify) {
                    send_ws_err(&mut socket, "too many messages — slow down").await;
                }
            }
            Message::Binary(_) | Message::Close(_) => break,
        }
    }

    if let Some((room, racer_id, _)) = current {
        hub.leave_room_async(&room, &racer_id).await;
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
        let (r1, _, _, _) = hub.join_public(30, None, "A", "mochi", Some("nyan"), None, false).unwrap();
        let (r2, _, _, _) = hub.join_public(30, None, "B", "mochi", Some("nyan"), None, false).unwrap();
        let (r3, _, _, _) = hub.join_public(30, None, "C", "mochi", Some("nyan"), None, false).unwrap();
        let (r4, _, _, _) = hub.join_public(30, None, "D", "mochi", Some("nyan"), None, false).unwrap();
        assert!(Arc::ptr_eq(&r1, &r2) && Arc::ptr_eq(&r2, &r3) && Arc::ptr_eq(&r3, &r4));
        {
            let inner = r1.inner.lock().unwrap();
            assert_eq!(inner.phase.as_str(), "countdown");
            assert_eq!(inner.words.len(), 180);
            assert_eq!(inner.racers.len(), 4);
        }

        // Track, Beach, City styles match in their own public buckets separate from Space (nyan alias -> space)
        let (rt, _, _, _) = hub.join_public(30, None, "TrackCat", "mochi", Some("track"), None, false).unwrap();
        let (rb, _, _, _) = hub.join_public(30, None, "BeachCat", "mochi", Some("beach"), None, false).unwrap();
        let (rc, _, _, _) = hub.join_public(30, None, "CityCat", "mochi", Some("city"), None, false).unwrap();
        let (r5, _, _, _) = hub.join_public(30, None, "SoloWaiter", "mochi", Some("nyan"), None, false).unwrap();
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
            .create_private(30, None, "HostCat", "mochi", Some("nyan"), None, false)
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
                .join_private(&code, p, &format!("Friend{i}"), "mochi", None)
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
        let snap_chars: u32 = words_snap[0..10].iter().map(|w| w.len() as u32 + 1).sum();
        let submit = ClientMsg::Submit {
            completed_words: words_snap[0..10].to_vec(),
            current_word: String::new(),
            elapsed_ms: 30_000,
            keystrokes: Keystrokes {
                correct: snap_chars,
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
        let (room, _, _, _) = hub.create_private(30, None, "Host", "mochi", None, None, false).unwrap();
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
            .create_private(30, Some(pid1.clone()), "FighterA", "mochi", Some("duel"), None, false)
            .unwrap();
        let code = room.inner.lock().unwrap().code.clone();
        assert_eq!(room.inner.lock().unwrap().duration_secs, DUEL_ROUND_SECS);

        // 2nd player joins cleanly, 3rd player is rejected (2/2 cap)
        let (_, p2_id, _, _) = hub.join_private(&code, None, "FighterB", "mochi", None).unwrap();
        assert!(hub.join_private(&code, None, "ThirdCat", "mochi", None).is_err());

        // p2 readies up, then start duel -> round 1 countdown -> racing
        assert!(hub
            .handle_room_action(&room, &p2_id, ClientMsg::SetReady { ready: true })
            .is_none());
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
        // Both submitted early -> immediate duel_intermission with P2 down to 3 HP (5 - 2 dmg CRIT)!
        assert_eq!(room.inner.lock().unwrap().phase.as_str(), "duel_intermission");
        assert_eq!(room.inner.lock().unwrap().racers[0].hp, DUEL_MAX_HP);
        assert_eq!(room.inner.lock().unwrap().racers[1].hp, 3);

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

        // Round 2: P1 wins with < 100% accuracy -> 1 dmg (P2 HP 3 -> 2)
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
        assert_eq!(room.inner.lock().unwrap().racers[1].hp, 2);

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

    #[test]
    fn bow_mark_persists_one_round_crits_for_3_expires_on_clash_and_resets_on_rematch() {
        let db = Arc::new(Db::open_in_memory().unwrap());
        let hub = Arc::new(RoomHub::with_timings(Arc::clone(&db), 15, 3, 2500));
        // Legacy "staff" alias and "book" alias both resolve to Weapon::Bow
        let (room, p1, mut rx, _) = hub
            .create_private(10, None, "Archer", "mochi", Some("duel"), Some("staff"), false)
            .unwrap();
        assert_eq!(room.inner.lock().unwrap().racers[0].weapon, Weapon::Bow);
        assert!(hub.handle_room_action(&room, &p1, ClientMsg::SetWeapon { weapon: "book".into() }).is_none());
        assert_eq!(room.inner.lock().unwrap().racers[0].weapon, Weapon::Bow);
        let code = room.inner.lock().unwrap().code.clone();
        let (_, p2, _, _) = hub.join_private(&code, None, "Blade", "mochi", Some("sword")).unwrap();
        assert!(hub.handle_room_action(&room, &p2, ClientMsg::SetReady { ready: true }).is_none());
        while rx.try_recv().is_ok() {}
        assert!(hub.handle_room_action(&room, &p1, ClientMsg::StartRace).is_none());

        let state_msg = rx.try_recv().unwrap();
        assert!(!state_msg.contains("\"spell_words\""));
        assert!(!state_msg.contains("\"spell_elements\""));
        assert!(state_msg.contains("\"marked\":false"));

        let mut now = Instant::now() + Duration::from_secs(4);
        room.tick(now, &hub.word_pool, &hub.quote_pool, 3, 2500, &db);
        // SetWeapon rejected during Racing
        assert!(hub.handle_room_action(&room, &p1, ClientMsg::SetWeapon { weapon: "sword".into() }).is_some());

        // Round 1: Bow beats Sword unmarked @ 100% -> 1 dmg, NO crit, marks defender
        let qw = room.inner.lock().unwrap().words.clone();
        let qc: u32 = qw.iter().map(|w| w.len() as u32).sum::<u32>() + (qw.len() as u32 - 1);
        while rx.try_recv().is_ok() {}
        assert_eq!(hub.handle_room_action(&room, &p1, ClientMsg::Submit {
            completed_words: qw.clone(), current_word: String::new(),
            elapsed_ms: 4_000, keystrokes: Keystrokes { correct: qc, incorrect: 0 },
        }), None);
        assert_eq!(hub.handle_room_action(&room, &p2, ClientMsg::Submit {
            completed_words: qw, current_word: String::new(),
            elapsed_ms: 8_000, keystrokes: Keystrokes { correct: qc, incorrect: 0 },
        }), None);
        let r1: serde_json::Value = std::iter::from_fn(|| rx.try_recv().ok())
            .filter_map(|m| serde_json::from_str(&m).ok())
            .find(|v: &serde_json::Value| v["type"] == "duel_round_result")
            .expect("round 1 result");
        assert_eq!(r1["attack_kind"], "arrow");
        assert_eq!(r1["damage"], 1);
        assert_eq!(r1["crit"], false);
        assert!(r1.get("marked_hit").is_none());
        assert_eq!(r1["fighters"][1]["hp"], 4);
        assert_eq!(r1["fighters"][1]["marked"], true);

        // Advance intermission -> Round 2 countdown: RoomState preserves marked: true
        now += Duration::from_secs(3);
        let r2_tick = room.tick(now, &hub.word_pool, &hub.quote_pool, 3, 2500, &db);
        let r2_state: serde_json::Value = r2_tick.broadcasts.iter()
            .filter_map(|m| serde_json::from_str(m).ok())
            .find(|v: &serde_json::Value| v["type"] == "room_state")
            .expect("round 2 state");
        assert_eq!(r2_state["racers"][1]["marked"], true);

        // Round 2: Bow beats Marked Sword @ 100% -> 3 dmg crit, marked_hit: true, consumes Mark
        now += Duration::from_secs(3);
        room.tick(now, &hub.word_pool, &hub.quote_pool, 3, 2500, &db);
        let qw2 = room.inner.lock().unwrap().words.clone();
        let qc2: u32 = qw2.iter().map(|w| w.len() as u32).sum::<u32>() + (qw2.len() as u32 - 1);
        while rx.try_recv().is_ok() {}
        assert_eq!(hub.handle_room_action(&room, &p1, ClientMsg::Submit {
            completed_words: qw2.clone(), current_word: String::new(),
            elapsed_ms: 4_000, keystrokes: Keystrokes { correct: qc2, incorrect: 0 },
        }), None);
        assert_eq!(hub.handle_room_action(&room, &p2, ClientMsg::Submit {
            completed_words: qw2, current_word: String::new(),
            elapsed_ms: 8_000, keystrokes: Keystrokes { correct: qc2, incorrect: 0 },
        }), None);
        let r2: serde_json::Value = std::iter::from_fn(|| rx.try_recv().ok())
            .filter_map(|m| serde_json::from_str(&m).ok())
            .find(|v: &serde_json::Value| v["type"] == "duel_round_result")
            .expect("round 2 result");
        assert_eq!(r2["damage"], 3);
        assert_eq!(r2["crit"], true);
        assert_eq!(r2["marked_hit"], true);
        assert_eq!(r2["fighters"][1]["hp"], 1);
        assert_eq!(r2["fighters"][1]["marked"], false);

        // Round 3: raise Sword HP to 4, Bow wins unmarked @ 90% -> 1 dmg, re-marks
        now += Duration::from_secs(3);
        room.tick(now, &hub.word_pool, &hub.quote_pool, 3, 2500, &db);
        now += Duration::from_secs(3);
        room.tick(now, &hub.word_pool, &hub.quote_pool, 3, 2500, &db);
        let qw3 = {
            let mut inner = room.inner.lock().unwrap();
            inner.racers[1].hp = 4;
            inner.words.clone()
        };
        let qc3: u32 = qw3.iter().map(|w| w.len() as u32).sum::<u32>() + (qw3.len() as u32 - 1);
        while rx.try_recv().is_ok() {}
        assert_eq!(hub.handle_room_action(&room, &p1, ClientMsg::Submit {
            completed_words: qw3.clone(), current_word: String::new(),
            elapsed_ms: 4_000, keystrokes: Keystrokes { correct: qc3, incorrect: qc3 / 9 + 1 },
        }), None);
        assert_eq!(hub.handle_room_action(&room, &p2, ClientMsg::Submit {
            completed_words: qw3, current_word: String::new(),
            elapsed_ms: 8_000, keystrokes: Keystrokes { correct: qc3, incorrect: 0 },
        }), None);
        assert!(room.inner.lock().unwrap().racers[1].marked);

        // Round 4: exact Clash -> Mark expires on Racer
        now += Duration::from_secs(3);
        room.tick(now, &hub.word_pool, &hub.quote_pool, 3, 2500, &db);
        now += Duration::from_secs(3);
        room.tick(now, &hub.word_pool, &hub.quote_pool, 3, 2500, &db);
        let qw4 = room.inner.lock().unwrap().words.clone();
        let qc4: u32 = qw4.iter().map(|w| w.len() as u32).sum::<u32>() + (qw4.len() as u32 - 1);
        while rx.try_recv().is_ok() {}
        for pid in [&p1, &p2] {
            assert_eq!(hub.handle_room_action(&room, pid, ClientMsg::Submit {
                completed_words: qw4.clone(), current_word: String::new(),
                elapsed_ms: 5_000, keystrokes: Keystrokes { correct: qc4, incorrect: 0 },
            }), None);
        }
        let r4: serde_json::Value = std::iter::from_fn(|| rx.try_recv().ok())
            .filter_map(|m| serde_json::from_str(&m).ok())
            .find(|v: &serde_json::Value| v["type"] == "duel_round_result")
            .expect("round 4 result");
        assert_eq!(r4["attack_kind"], "clash");
        assert_eq!(r4["fighters"][1]["marked"], false);
        assert!(!room.inner.lock().unwrap().racers[1].marked);

        // Rematch clears marked
        {
            let mut inner = room.inner.lock().unwrap();
            inner.racers[1].marked = true;
            inner.phase = Phase::Finished { empty_since: None };
        }
        assert!(hub.handle_room_action(&room, &p1, ClientMsg::Rematch).is_none());
        assert!(!room.inner.lock().unwrap().racers[1].marked);
    }


    #[test]
    fn private_room_ready_ping_and_host_transfer() {
        let db = Arc::new(Db::open_in_memory().unwrap());
        let hub = Arc::new(RoomHub::with_timings(Arc::clone(&db), 15, 3, 2500));
        let (room, p1, mut rx, _) = hub
            .create_private(30, None, "Host", "mochi", Some("space"), None, false)
            .unwrap();
        let code = room.inner.lock().unwrap().code.clone();
        let (_, p2, _, _) = hub.join_private(&code, None, "Two", "mochi", None).unwrap();
        let (_, p3, _, _) = hub.join_private(&code, None, "Three", "mochi", None).unwrap();
        {
            let inner = room.inner.lock().unwrap();
            assert!(inner.racers[0].ready);
            assert!(!inner.racers[1].ready);
            assert!(!inner.racers[2].ready);
        }
        // Non-host ping fails
        assert!(hub
            .handle_room_action(&room, &p2, ClientMsg::PingPlayer { target_id: p3.clone() })
            .is_some());
        while rx.try_recv().is_ok() {}
        // Host pings p2 -> broadcasts ready_ping
        assert!(hub
            .handle_room_action(&room, &p1, ClientMsg::PingPlayer { target_id: p2.clone() })
            .is_none());
        let ping_msg = rx.try_recv().unwrap();
        assert!(ping_msg.contains("\"type\":\"ready_ping\""));
        assert!(ping_msg.contains(&format!("\"target_id\":\"{p2}\"")));
        // Immediate repeat fails cooldown
        assert!(hub
            .handle_room_action(&room, &p1, ClientMsg::PingPlayer { target_id: p2.clone() })
            .is_some());
        // p2 readies up -> ping fails
        assert!(hub
            .handle_room_action(&room, &p2, ClientMsg::SetReady { ready: true })
            .is_none());
        assert!(hub
            .handle_room_action(&room, &p1, ClientMsg::PingPlayer { target_id: p2.clone() })
            .is_some());
        // Host transfer to p2, then to unready p3 (auto-readies p3)
        hub.leave_room(&room, &p1);
        assert_eq!(room.inner.lock().unwrap().host_id.as_deref(), Some(p2.as_str()));
        hub.leave_room(&room, &p2);
        let inner = room.inner.lock().unwrap();
        assert_eq!(inner.host_id.as_deref(), Some(p3.as_str()));
        assert!(inner.racers.iter().find(|r| r.id == p3).unwrap().ready);
    }

    #[test]
    fn private_many_start_without_unready_spectates_and_excludes_from_rewards() {
        let db = Arc::new(Db::open_in_memory().unwrap());
        let (pid3, _) = db.create_guest().unwrap();
        let hub = Arc::new(RoomHub::with_timings(Arc::clone(&db), 15, 3, 2500));
        let (room, p1, _, _) = hub
            .create_private(30, None, "Host", "mochi", Some("space"), None, false)
            .unwrap();
        let code = room.inner.lock().unwrap().code.clone();
        let (_, p2, _, _) = hub.join_private(&code, None, "Two", "mochi", None).unwrap();
        let (_, p3, _, _) = hub.join_private(&code, Some(pid3.clone()), "Spec", "mochi", None).unwrap();

        // Only host ready -> error
        assert!(hub.handle_room_action(&room, &p1, ClientMsg::StartRace).is_some());
        assert!(hub
            .handle_room_action(&room, &p2, ClientMsg::SetReady { ready: true })
            .is_none());
        assert!(hub.handle_room_action(&room, &p1, ClientMsg::StartRace).is_none());
        assert!(room.inner.lock().unwrap().racers.iter().find(|r| r.id == p3).unwrap().spectating);

        let t_go = Instant::now() + Duration::from_secs(4);
        room.tick(t_go, &hub.word_pool, &hub.quote_pool, 3, 2500, &db);
        // Spectator progress & submit ignored
        hub.handle_room_action(&room, &p3, ClientMsg::Progress { chars: 99, wpm: 120 });
        assert_eq!(room.inner.lock().unwrap().racers.iter().find(|r| r.id == p3).unwrap().chars, 0);
        let words_snap = room.inner.lock().unwrap().words.clone();
        let snap_chars: u32 = words_snap[0..10].iter().map(|w| w.len() as u32 + 1).sum();
        let make_sub = || ClientMsg::Submit {
            completed_words: words_snap[0..10].to_vec(),
            current_word: String::new(),
            elapsed_ms: 30_000,
            keystrokes: Keystrokes { correct: snap_chars, incorrect: 0 },
        };
        hub.handle_room_action(&room, &p3, make_sub());
        assert!(room.inner.lock().unwrap().racers.iter().find(|r| r.id == p3).unwrap().submitted.is_none());

        // Enter Collecting -> submitting p1 & p2 finalizes immediately without p3
        let t_end = t_go + Duration::from_secs(31);
        room.tick(t_end, &hub.word_pool, &hub.quote_pool, 3, 2500, &db);
        assert_eq!(room.inner.lock().unwrap().phase.as_str(), "racing"); // Collecting reports "racing"
        hub.handle_room_action(&room, &p1, make_sub());
        hub.handle_room_action(&room, &p2, make_sub());
        {
            let inner = room.inner.lock().unwrap();
            assert_eq!(inner.phase.as_str(), "finished");
            let standings = inner.last_results.as_ref().unwrap();
            assert_eq!(standings.len(), 2);
            assert!(standings.iter().all(|s| s.id != p3));
        }
        assert_eq!(db.get_profile(&pid3, db::utc_days_now()).unwrap().points, 150);

        // Rematch restores p3 & resets non-host ready
        assert!(hub.handle_room_action(&room, &p1, ClientMsg::Rematch).is_none());
        let inner = room.inner.lock().unwrap();
        assert!(inner.racers.iter().find(|r| r.id == p1).unwrap().ready);
        assert!(!inner.racers.iter().find(|r| r.id == p2).unwrap().ready);
        let r3 = inner.racers.iter().find(|r| r.id == p3).unwrap();
        assert!(!r3.spectating && !r3.ready);
    }

    #[test]
    fn duel_private_start_with_unready_spawns_temp_bot_and_cleans_up_on_rematch() {
        let db = Arc::new(Db::open_in_memory().unwrap());
        let hub = Arc::new(RoomHub::with_timings(Arc::clone(&db), 15, 3, 2500));

        // Room 1: spectator leaves mid-duel -> duel does NOT forfeit
        let (room1, p1, _, _) = hub
            .create_private(10, None, "Host", "mochi", Some("duel"), None, false)
            .unwrap();
        let code1 = room1.inner.lock().unwrap().code.clone();
        let (_, p2, _, _) = hub.join_private(&code1, None, "AFK", "mochi", None).unwrap();
        assert!(hub.handle_room_action(&room1, &p1, ClientMsg::StartRace).is_none());
        {
            let inner = room1.inner.lock().unwrap();
            assert_eq!(inner.racers.len(), 3);
            assert!(inner.racers.iter().find(|r| r.id == p2).unwrap().spectating);
            assert_eq!(inner.racers.iter().filter(|r| r.temp_bot).count(), 1);
        }
        hub.leave_room(&room1, &p2);
        assert_eq!(room1.inner.lock().unwrap().phase.as_str(), "countdown");

        // Room 2: host wins vs temp_bot -> standings exclude spectator, rematch removes temp_bot
        let (room2, h1, _, _) = hub
            .create_private(10, None, "Host2", "mochi", Some("duel"), None, false)
            .unwrap();
        let code2 = room2.inner.lock().unwrap().code.clone();
        let (_, s2, _, _) = hub.join_private(&code2, None, "Spec2", "mochi", None).unwrap();
        assert!(hub.handle_room_action(&room2, &h1, ClientMsg::StartRace).is_none());
        let t = Instant::now() + Duration::from_secs(4);
        room2.tick(t, &hub.word_pool, &hub.quote_pool, 3, 2500, &db);
        {
            let mut inner = room2.inner.lock().unwrap();
            let bot = inner.racers.iter_mut().find(|r| r.temp_bot).unwrap();
            bot.hp = 0;
            let _ = finalize_duel_match_locked(&mut inner, t, &db);
            let standings = inner.last_results.as_ref().unwrap();
            assert_eq!(standings.len(), 2);
            assert!(standings.iter().all(|s| s.id != s2));
        }
        assert!(hub.handle_room_action(&room2, &h1, ClientMsg::Rematch).is_none());
        let inner = room2.inner.lock().unwrap();
        assert_eq!(inner.racers.len(), 2);
        assert_eq!(inner.racers.iter().filter(|r| r.temp_bot).count(), 0);
        let spec = inner.racers.iter().find(|r| r.id == s2).unwrap();
        assert!(!spec.spectating && !spec.ready && spec.hp == DUEL_MAX_HP);
    }

    #[test]
    fn spectator_leaving_during_duel_collecting_resolves_round_and_broadcasts_state() {
        let db = Arc::new(Db::open_in_memory().unwrap());
        let hub = Arc::new(RoomHub::with_timings(Arc::clone(&db), 15, 3, 2500));

        // Case A: all_submitted == true -> must enter duel_intermission, NOT finalize_race_locked
        let (room, h1, mut rx, _) = hub
            .create_private(10, None, "Host", "mochi", Some("duel"), None, false)
            .unwrap();
        let code = room.inner.lock().unwrap().code.clone();
        let (_, spec, _, _) = hub.join_private(&code, None, "Spec", "mochi", None).unwrap();
        assert!(hub.handle_room_action(&room, &h1, ClientMsg::StartRace).is_none());
        let t_go = Instant::now() + Duration::from_secs(4);
        room.tick(t_go, &hub.word_pool, &hub.quote_pool, 3, 2500, &db);
        let words = room.inner.lock().unwrap().words.clone();
        let chars: u32 = words.iter().map(|w| w.len() as u32).sum::<u32>() + (words.len() as u32 - 1);
        hub.handle_room_action(
            &room,
            &h1,
            ClientMsg::Submit {
                completed_words: words,
                current_word: String::new(),
                elapsed_ms: 4_000,
                keystrokes: Keystrokes { correct: chars, incorrect: 0 },
            },
        );
        // Simulate 10s expiry into Collecting while temp_bot had not finished early
        {
            let mut inner = room.inner.lock().unwrap();
            inner.phase = Phase::Collecting {
                started_at: t_go + Duration::from_secs(10),
                race_started_at: t_go,
            };
        }
        while rx.try_recv().is_ok() {}
        hub.leave_room(&room, &spec);
        assert_eq!(room.inner.lock().unwrap().phase.as_str(), "duel_intermission");
        let msg = rx.try_recv().unwrap();
        assert!(msg.contains("\"type\":\"duel_round_result\""));

        // Case B: all_submitted == false in Collecting -> still broadcasts room_state on disconnect
        let (room2, h2, mut rx2, _) = hub
            .create_private(10, None, "Host2", "mochi", Some("duel"), None, false)
            .unwrap();
        let code2 = room2.inner.lock().unwrap().code.clone();
        let (_, spec2, _, _) = hub.join_private(&code2, None, "Spec2", "mochi", None).unwrap();
        assert!(hub.handle_room_action(&room2, &h2, ClientMsg::StartRace).is_none());
        let now_collect = Instant::now();
        room2.inner.lock().unwrap().phase = Phase::Collecting {
            started_at: now_collect,
            race_started_at: now_collect,
        };
        while rx2.try_recv().is_ok() {}
        hub.leave_room(&room2, &spec2);
        let msg2 = rx2.try_recv().expect("must broadcast room_state when !all_submitted");
        assert!(msg2.contains("\"type\":\"room_state\""));
    }

    #[test]
    fn host_leaving_mid_duel_broadcasts_room_state_with_new_host_before_results() {
        let db = Arc::new(Db::open_in_memory().unwrap());
        let hub = Arc::new(RoomHub::with_timings(Arc::clone(&db), 15, 3, 2500));
        let (room, h1, mut rx, _) = hub
            .create_private(10, None, "Host", "mochi", Some("duel"), None, false)
            .unwrap();
        let code = room.inner.lock().unwrap().code.clone();
        let (_, spec, _, _) = hub.join_private(&code, None, "Spec", "mochi", None).unwrap();
        assert!(hub.handle_room_action(&room, &h1, ClientMsg::StartRace).is_none());
        while rx.try_recv().is_ok() {}
        hub.leave_room(&room, &h1);

        let mut msgs = Vec::new();
        while let Ok(m) = rx.try_recv() {
            msgs.push(m);
        }
        assert!(msgs.len() >= 2, "expected room_state + race_results, got {msgs:?}");
        assert!(msgs[0].contains("\"type\":\"room_state\""));
        assert!(msgs[0].contains(&format!("\"host_id\":\"{spec}\"")));
        assert!(msgs[1].contains("\"type\":\"race_results\""));
    }

    #[test]
    fn submit_ignores_duplicate_and_does_not_lock_on_invalid_payload() {
        let db = Arc::new(Db::open_in_memory().unwrap());
        let hub = Arc::new(RoomHub::with_timings(Arc::clone(&db), 15, 3, 2500));
        let (room, p1, _, _) = hub
            .create_private(10, None, "Mage", "mochi", Some("duel"), Some("staff"), false)
            .unwrap();
        let code = room.inner.lock().unwrap().code.clone();
        let (_, p2, _, _) = hub.join_private(&code, None, "Opp", "mochi", Some("sword")).unwrap();
        hub.handle_room_action(&room, &p2, ClientMsg::SetReady { ready: true });
        hub.handle_room_action(&room, &p1, ClientMsg::StartRace);
        room.tick(
            Instant::now() + Duration::from_secs(4),
            &hub.word_pool,
            &hub.quote_pool,
            3,
            2500,
            &db,
        );
        let sw = room.inner.lock().unwrap().words.clone();
        // Oversized invalid submission returns error and does NOT lock r.submitted
        let mut too_many = sw.clone();
        too_many.push("extra".into());
        assert!(hub
            .handle_room_action(
                &room,
                &p1,
                ClientMsg::Submit {
                    completed_words: too_many,
                    current_word: String::new(),
                    elapsed_ms: 4_000,
                    keystrokes: Keystrokes { correct: 50, incorrect: 0 },
                }
            )
            .is_some());
        assert!(room.inner.lock().unwrap().racers[0].submitted.is_none());

        // First valid submission sticks
        let bad_words: Vec<String> = sw.iter().map(|_| "zzz".to_string()).collect();
        let bad_err_ks = (sw.len() as u32) * 3;
        assert!(hub
            .handle_room_action(
                &room,
                &p1,
                ClientMsg::Submit {
                    completed_words: bad_words,
                    current_word: String::new(),
                    elapsed_ms: 8_000,
                    keystrokes: Keystrokes { correct: 5, incorrect: bad_err_ks },
                }
            )
            .is_none());
        let first = room.inner.lock().unwrap().racers[0].submitted.clone().unwrap();

        // Second submission must NOT overwrite the first
        hub.handle_room_action(
            &room,
            &p1,
            ClientMsg::Submit {
                completed_words: sw.clone(),
                current_word: String::new(),
                elapsed_ms: 3_000,
                keystrokes: Keystrokes { correct: 100, incorrect: 0 },
            },
        );
        let after = room.inner.lock().unwrap().racers[0].submitted.clone().unwrap();
        assert_eq!(after.net_wpm, first.net_wpm);
    }

    #[test]
    fn duel_parry_qte_timing_anti_mash_forfeit_and_no_double_count() {
        let db = Arc::new(Db::open_in_memory().unwrap());
        let hub = Arc::new(RoomHub::with_timings(Arc::clone(&db), 15, 3, 2500));
        let (room, p1, mut rx, _) = hub
            .create_private(10, None, "SwordCat", "mochi", Some("duel"), Some("sword"), false)
            .unwrap();
        let code = room.inner.lock().unwrap().code.clone();
        let (_, p2, _, _) = hub.join_private(&code, None, "BladeCat", "mochi", Some("katana")).unwrap();
        hub.handle_room_action(&room, &p2, ClientMsg::SetReady { ready: true });
        hub.handle_room_action(&room, &p1, ClientMsg::StartRace);
        room.tick(
            Instant::now() + Duration::from_secs(4),
            &hub.word_pool,
            &hub.quote_pool,
            3,
            2500,
            &db,
        );
        while rx.try_recv().is_ok() {}

        // Early finish: p1 5s (fast), p2 9s (slower, 100% clean, finished_prompt=true) -> enters DuelParryQte
        let qw = room.inner.lock().unwrap().words.clone();
        let qchars: u32 = qw.iter().map(|w| w.len() as u32).sum::<u32>() + (qw.len() as u32 - 1);
        hub.handle_room_action(
            &room,
            &p1,
            ClientMsg::Submit {
                completed_words: qw.clone(),
                current_word: String::new(),
                elapsed_ms: 5_000,
                keystrokes: Keystrokes { correct: qchars, incorrect: 0 },
            },
        );
        hub.handle_room_action(
            &room,
            &p2,
            ClientMsg::Submit {
                completed_words: qw.clone(),
                current_word: String::new(),
                elapsed_ms: 9_000,
                keystrokes: Keystrokes { correct: qchars, incorrect: 0 },
            },
        );
        let qte_msg = rx.try_recv().unwrap();
        assert!(qte_msg.contains("\"type\":\"duel_parry_qte\""), "got: {qte_msg}");
        let (delay_ms, window_ms) = {
            let inner = room.inner.lock().unwrap();
            assert_eq!(inner.phase.as_str(), "duel_intermission");
            assert_eq!(inner.racers[0].rounds_scored, 0);
            assert_eq!(inner.racers[1].rounds_scored, 0);
            match inner.phase {
                Phase::DuelParryQte { delay_ms, window_ms, ref defender_id, .. } => {
                    assert!((600..=1_200).contains(&delay_ms));
                    assert_eq!(window_ms, 300);
                    assert_eq!(defender_id, &p2);
                    (delay_ms, window_ms)
                }
                ref other => panic!("expected DuelParryQte, got {other:?}"),
            }
        };

        // Wrong sender, wrong round, and stray press (<250ms) are ignored
        hub.handle_room_action(&room, &p1, ClientMsg::ParryPress { round: 1 });
        hub.handle_room_action(&room, &p2, ClientMsg::ParryPress { round: 2 });
        {
            let mut inner = room.inner.lock().unwrap();
            if let Phase::DuelParryQte { ref mut started_at, .. } = inner.phase {
                *started_at = Instant::now() - Duration::from_millis(100);
            }
        }
        hub.handle_room_action(&room, &p2, ClientMsg::ParryPress { round: 1 });
        assert!(matches!(room.inner.lock().unwrap().phase, Phase::DuelParryQte { .. }));
        assert!(rx.try_recv().is_err());

        // Follow-up press inside window succeeds with no double-counting
        {
            let mut inner = room.inner.lock().unwrap();
            if let Phase::DuelParryQte { ref mut started_at, .. } = inner.phase {
                *started_at = Instant::now() - Duration::from_millis(delay_ms + 100);
            }
        }
        hub.handle_room_action(&room, &p2, ClientMsg::ParryPress { round: 1 });
        let res_msg = rx.try_recv().unwrap();
        assert!(res_msg.contains("\"type\":\"duel_round_result\""), "got: {res_msg}");
        assert!(res_msg.contains("\"parried\":true"));
        assert!(!res_msg.contains("\"parry_missed\":true"));
        assert!(res_msg.contains("\"damage\":0"));
        assert!(res_msg.contains("\"parries_left\":1"));
        {
            let inner = room.inner.lock().unwrap();
            assert!(inner.racers[1].iai_armed);
            assert_eq!(inner.racers[1].parries_left, 1);
            assert_eq!(inner.racers[0].rounds_scored, 1);
            assert_eq!(inner.racers[1].rounds_scored, 1);
        }
        // Duplicate press ignored
        hub.handle_room_action(&room, &p2, ClientMsg::ParryPress { round: 1 });
        assert!(rx.try_recv().is_err());

        // Round 2: p2 is still armed from Round 1, so losing @ 100% skips QTE, deals damage, and clears Iai
        room.tick(
            Instant::now() + Duration::from_secs(3),
            &hub.word_pool,
            &hub.quote_pool,
            3,
            2500,
            &db,
        );
        room.tick(
            Instant::now() + Duration::from_secs(7),
            &hub.word_pool,
            &hub.quote_pool,
            3,
            2500,
            &db,
        );
        while rx.try_recv().is_ok() {}
        let qw2 = room.inner.lock().unwrap().words.clone();
        let qchars2: u32 = qw2.iter().map(|w| w.len() as u32).sum::<u32>() + (qw2.len() as u32 - 1);
        hub.handle_room_action(
            &room,
            &p1,
            ClientMsg::Submit {
                completed_words: qw2.clone(),
                current_word: String::new(),
                elapsed_ms: 5_000,
                keystrokes: Keystrokes { correct: qchars2, incorrect: 0 },
            },
        );
        hub.handle_room_action(
            &room,
            &p2,
            ClientMsg::Submit {
                completed_words: qw2,
                current_word: String::new(),
                elapsed_ms: 9_000,
                keystrokes: Keystrokes { correct: qchars2, incorrect: 0 },
            },
        );
        let armed_msg = rx.try_recv().unwrap();
        assert!(armed_msg.contains("\"type\":\"duel_round_result\""), "got: {armed_msg}");
        assert!(armed_msg.contains("\"parried\":false"));
        assert!(!armed_msg.contains("\"parry_missed\":true"));
        {
            let mut inner = room.inner.lock().unwrap();
            assert!(!matches!(inner.phase, Phase::DuelParryQte { .. }));
            assert!(inner.racers[1].hp < DUEL_MAX_HP);
            assert!(!inner.racers[1].iai_armed);
            inner.racers[1].hp = DUEL_MAX_HP;
        }

        // Round 3: early press (350ms, between 250 and delay_ms) whiffs immediately once unarmed again
        room.tick(
            Instant::now() + Duration::from_secs(3),
            &hub.word_pool,
            &hub.quote_pool,
            3,
            2500,
            &db,
        );
        room.tick(
            Instant::now() + Duration::from_secs(7),
            &hub.word_pool,
            &hub.quote_pool,
            3,
            2500,
            &db,
        );
        while rx.try_recv().is_ok() {}
        let qw2b = room.inner.lock().unwrap().words.clone();
        let qchars2b: u32 = qw2b.iter().map(|w| w.len() as u32).sum::<u32>() + (qw2b.len() as u32 - 1);
        hub.handle_room_action(
            &room,
            &p1,
            ClientMsg::Submit {
                completed_words: qw2b.clone(),
                current_word: String::new(),
                elapsed_ms: 5_000,
                keystrokes: Keystrokes { correct: qchars2b, incorrect: 0 },
            },
        );
        hub.handle_room_action(
            &room,
            &p2,
            ClientMsg::Submit {
                completed_words: qw2b,
                current_word: String::new(),
                elapsed_ms: 9_000,
                keystrokes: Keystrokes { correct: qchars2b, incorrect: 0 },
            },
        );
        let _ = rx.try_recv().unwrap(); // duel_parry_qte
        {
            let mut inner = room.inner.lock().unwrap();
            if let Phase::DuelParryQte { ref mut started_at, .. } = inner.phase {
                *started_at = Instant::now() - Duration::from_millis(350);
            }
        }
        hub.handle_room_action(&room, &p2, ClientMsg::ParryPress { round: 3 });
        let whiff_msg = rx.try_recv().unwrap();
        assert!(whiff_msg.contains("\"parried\":false"));
        assert!(whiff_msg.contains("\"parry_missed\":true"));
        assert!(room.inner.lock().unwrap().racers[1].hp < DUEL_MAX_HP);
        assert!(!room.inner.lock().unwrap().racers[1].iai_armed);

        // Round 4: timeout in Room::tick resolves with parry_missed = true
        room.tick(
            Instant::now() + Duration::from_secs(3),
            &hub.word_pool,
            &hub.quote_pool,
            3,
            2500,
            &db,
        );
        room.tick(
            Instant::now() + Duration::from_secs(7),
            &hub.word_pool,
            &hub.quote_pool,
            3,
            2500,
            &db,
        );
        while rx.try_recv().is_ok() {}
        let qw3 = room.inner.lock().unwrap().words.clone();
        let qchars3: u32 = qw3.iter().map(|w| w.len() as u32).sum::<u32>() + (qw3.len() as u32 - 1);
        hub.handle_room_action(
            &room,
            &p1,
            ClientMsg::Submit {
                completed_words: qw3.clone(),
                current_word: String::new(),
                elapsed_ms: 5_000,
                keystrokes: Keystrokes { correct: qchars3, incorrect: 1 },
            },
        );
        hub.handle_room_action(
            &room,
            &p2,
            ClientMsg::Submit {
                completed_words: qw3,
                current_word: String::new(),
                elapsed_ms: 9_000,
                keystrokes: Keystrokes { correct: qchars3, incorrect: 0 },
            },
        );
        let _ = rx.try_recv().unwrap();
        let delay3 = match room.inner.lock().unwrap().phase {
            Phase::DuelParryQte { delay_ms, .. } => delay_ms,
            _ => panic!("expected DuelParryQte"),
        };
        let t_timeout = Instant::now() + Duration::from_millis(delay3 + window_ms + 200);
        let act = room.tick(
            t_timeout,
            &hub.word_pool,
            &hub.quote_pool,
            3,
            2500,
            &db,
        );
        assert!(act.broadcasts[0].contains("\"parry_missed\":true"));
        assert!(act.broadcasts[0].contains("\"parried\":false"));
        assert_eq!(room.inner.lock().unwrap().racers[1].parries_left, 1);

        // With 0 parries left (and unarmed), losing @ 100% skips DuelParryQte and takes damage
        {
            let mut inner = room.inner.lock().unwrap();
            inner.racers[1].hp = 3;
            inner.racers[1].iai_armed = false;
            inner.racers[1].parries_left = 0;
        }
        room.tick(t_timeout + Duration::from_secs(3), &hub.word_pool, &hub.quote_pool, 3, 2500, &db);
        room.tick(t_timeout + Duration::from_secs(7), &hub.word_pool, &hub.quote_pool, 3, 2500, &db);
        while rx.try_recv().is_ok() {}
        let qw_spent = room.inner.lock().unwrap().words.clone();
        let qc_spent: u32 = qw_spent.iter().map(|w| w.len() as u32).sum::<u32>() + (qw_spent.len() as u32 - 1);
        hub.handle_room_action(&room, &p1, ClientMsg::Submit { completed_words: qw_spent.clone(), current_word: String::new(), elapsed_ms: 5_000, keystrokes: Keystrokes { correct: qc_spent, incorrect: 1 } });
        hub.handle_room_action(&room, &p2, ClientMsg::Submit { completed_words: qw_spent, current_word: String::new(), elapsed_ms: 9_000, keystrokes: Keystrokes { correct: qc_spent, incorrect: 0 } });
        let spent_msg = rx.try_recv().unwrap();
        assert!(spent_msg.contains("\"type\":\"duel_round_result\""), "got: {spent_msg}");
        assert!(spent_msg.contains("\"parried\":false"));
        assert!(!spent_msg.contains("\"parry_missed\":true"));
        assert!(spent_msg.contains("\"parries_left\":0"));
        {
            let mut inner = room.inner.lock().unwrap();
            assert!(!matches!(inner.phase, Phase::DuelParryQte { .. }));
            assert_eq!(inner.racers[1].hp, 2);
            assert_eq!(inner.racers[1].parries_left, 0);
            inner.racers[1].parries_left = KATANA_MAX_PARRIES;
        }

        // Disconnect forfeit during DuelParryQte
        room.inner.lock().unwrap().racers[1].hp = 3;
        room.tick(
            t_timeout + Duration::from_secs(3),
            &hub.word_pool,
            &hub.quote_pool,
            3,
            2500,
            &db,
        );
        room.tick(
            t_timeout + Duration::from_secs(7),
            &hub.word_pool,
            &hub.quote_pool,
            3,
            2500,
            &db,
        );
        let qw4 = room.inner.lock().unwrap().words.clone();
        let qchars4: u32 = qw4.iter().map(|w| w.len() as u32).sum::<u32>() + (qw4.len() as u32 - 1);
        hub.handle_room_action(
            &room,
            &p1,
            ClientMsg::Submit {
                completed_words: qw4.clone(),
                current_word: String::new(),
                elapsed_ms: 5_000,
                keystrokes: Keystrokes { correct: qchars4, incorrect: 0 },
            },
        );
        hub.handle_room_action(
            &room,
            &p2,
            ClientMsg::Submit {
                completed_words: qw4,
                current_word: String::new(),
                elapsed_ms: 9_000,
                keystrokes: Keystrokes { correct: qchars4, incorrect: 0 },
            },
        );
        assert!(matches!(room.inner.lock().unwrap().phase, Phase::DuelParryQte { .. }));
        while rx.try_recv().is_ok() {}
        hub.leave_room(&room, &p2);
        assert_eq!(room.inner.lock().unwrap().racers[1].hp, 0);
        let mut saw_results = false;
        while let Ok(m) = rx.try_recv() {
            if m.contains("\"type\":\"race_results\"") {
                saw_results = true;
            }
        }
        assert!(saw_results);

        // Bot Katana defender skips QTE, preserves base_wpm across round 2, and 0-human QTE prunes
        let (rbot, pb, _, _) = hub
            .create_private(10, None, "Hero", "mochi", Some("duel"), Some("sword"), false)
            .unwrap();
        hub.handle_room_action(&rbot, &pb, ClientMsg::AddBot);
        hub.handle_room_action(&rbot, &pb, ClientMsg::StartRace);
        let orig_bot_wpm = rbot.inner.lock().unwrap().racers[1].bot.as_ref().unwrap().base_wpm;
        {
            let mut inner = rbot.inner.lock().unwrap();
            inner.racers[1].weapon = Weapon::Katana;
            inner.racers[0].submitted = Some(SubmittedScore {
                net_wpm: 80, raw_wpm: 80, accuracy: 95.0, laps: 0.0,
                points_preview: 20, clean_chars: true, finished_prompt: false,
            });
            inner.racers[1].submitted = Some(SubmittedScore {
                net_wpm: 50, raw_wpm: 50, accuracy: 100.0, laps: 0.0,
                points_preview: 16, clean_chars: true, finished_prompt: false,
            });
            let out = resolve_duel_round_locked(&mut inner, Instant::now(), 10.0);
            assert!(out.contains("\"type\":\"duel_round_result\""));
            assert!(!out.contains("\"parry_missed\":true"));
            inner.round += 1;
            let _ = start_countdown_locked(
                &mut inner, Instant::now(), &hub.word_pool, &hub.quote_pool, 3,
            );
            assert_eq!(inner.racers[1].bot.as_ref().unwrap().base_wpm, orig_bot_wpm);
            // Force 0 connected humans inside DuelParryQte -> prune_room
            inner.racers[0].connected = false;
            inner.phase = Phase::DuelParryQte {
                started_at: Instant::now(),
                delay_ms: 800,
                window_ms: 500,
                defender_id: pb.clone(),
                pending: PendingDuelExchange {
                    active_indices: Vec::new(),
                    scores: Vec::new(),
                    f0: None,
                    f1: None,
                    defender_slot: 0,
                },
            };
        }
        let prune_act = rbot.tick(
            Instant::now(), &hub.word_pool, &hub.quote_pool, 3, 2500, &db,
        );
        assert!(prune_act.prune_room);
    }

    #[test]
    fn practice_room_clamps_wpm_blocks_join_awards_base_points_only_and_prunes() {
        let db = Arc::new(Db::open_in_memory().unwrap());
        let (pid, _) = db.create_guest().unwrap();
        let hub = Arc::new(RoomHub::with_timings(Arc::clone(&db), 15, 3, 2500));

        let (low_room, low_id, _, _) = hub
            .start_practice(None, "Trainee", "mochi", Some("katana"), 5, false)
            .unwrap();
        let low_wpm = low_room.inner.lock().unwrap().racers[1].bot.as_ref().unwrap().base_wpm;
        assert!((low_wpm - 20.0 / bots::BOT_HESITATION_FACTOR).abs() < 0.01);
        hub.leave_room(&low_room, &low_id);

        let (room, p1, mut rx, init) = hub
            .start_practice(Some(pid.clone()), "Trainee", "mochi", Some("sword"), 999, false)
            .unwrap();
        assert!(init[1].contains("\"is_practice\":true"));
        let code = {
            let inner = room.inner.lock().unwrap();
            assert_eq!(inner.phase.as_str(), "countdown");
            assert_eq!(inner.racers[1].name, "DummyBot");
            assert_eq!(inner.racers[1].weapon, Weapon::Sword);
            let bw = inner.racers[1].bot.as_ref().unwrap().base_wpm;
            assert!((bw - 160.0 / bots::BOT_HESITATION_FACTOR).abs() < 0.01);
            inner.code.clone()
        };
        assert_eq!(
            hub.join_private(&code, None, "Intruder", "mochi", None).err(),
            Some("room not found or expired")
        );

        // Score 1 round, KO dummy (1 HP), verify round 2 dummy speed stays clamped at 160
        let before_pts = db.get_profile(&pid, db::utc_days_now()).unwrap().points;
        {
            let mut inner = room.inner.lock().unwrap();
            inner.round = 2;
            let _ = start_countdown_locked(
                &mut inner, Instant::now(), &hub.word_pool, &hub.quote_pool, 3,
            );
            let bw2 = inner.racers[1].bot.as_ref().unwrap().base_wpm;
            assert!((bw2 - 160.0 / bots::BOT_HESITATION_FACTOR).abs() < 0.01);
            inner.racers[0].total_points_sum = 100;
            inner.racers[0].total_wpm_sum = 80;
            inner.racers[0].total_acc_sum = 100.0;
            inner.racers[0].rounds_scored = 1;
            inner.racers[0].rounds_won = 1;
            inner.racers[1].hp = 0;
            let res_json = finalize_duel_match_locked(&mut inner, Instant::now(), &db);
            assert!(res_json.contains("\"type\":\"race_results\""));
        }
        let after_prof = db.get_profile(&pid, db::utc_days_now()).unwrap();
        let stats = db.get_stats(&pid, None, Some("solo")).unwrap();
        assert_eq!(stats.runs.len(), 1);
        assert_eq!(stats.runs[0].source, "solo");
        assert_eq!(stats.runs[0].mode.as_deref(), Some("train"));
        let practice_delta = after_prof.points - before_pts;

        // Compare against identical regular 1v1 duel winner -> exactly +30 more than practice!
        let (pid2, _) = db.create_guest().unwrap();
        let before2 = db.get_profile(&pid2, db::utc_days_now()).unwrap().points;
        let (reg, _, _, _) = hub
            .create_private(10, Some(pid2.clone()), "Fighter", "mochi", Some("duel"), Some("sword"), false)
            .unwrap();
        hub.handle_room_action(&reg, "p1", ClientMsg::AddBot);
        {
            let mut inner = reg.inner.lock().unwrap();
            inner.racers[0].total_points_sum = 100;
            inner.racers[0].total_wpm_sum = 80;
            inner.racers[0].total_acc_sum = 100.0;
            inner.racers[0].rounds_scored = 1;
            inner.racers[0].rounds_won = 1;
            inner.racers[1].hp = 0;
            let _ = finalize_duel_match_locked(&mut inner, Instant::now(), &db);
        }
        let after2 = db.get_profile(&pid2, db::utc_days_now()).unwrap().points;
        assert_eq!((after2 - before2), practice_delta + 30);

        // Rematch on practice room jumps straight to countdown (not waiting)
        while rx.try_recv().is_ok() {}
        assert!(hub.handle_room_action(&room, &p1, ClientMsg::Rematch).is_none());
        assert_eq!(room.inner.lock().unwrap().phase.as_str(), "countdown");

        // Leaving a finished practice room prunes immediately
        room.inner.lock().unwrap().phase = Phase::Finished { empty_since: None };
        hub.leave_room(&room, &p1);
        assert!(!hub.inner.lock().unwrap().rooms.contains_key(&code));
    }

    #[test]
    fn private_room_enforces_max_racers_cap() {
        let db = Arc::new(Db::open_in_memory().unwrap());
        let hub = Arc::new(RoomHub::new(db));
        let (room, _, _, _) = hub
            .create_private(30, None, "Host", "mochi", Some("nyan"), None, false)
            .unwrap();
        let code = room.inner.lock().unwrap().code.clone();
        for i in 1..PRIVATE_MAX_RACERS {
            hub.join_private(&code, None, &format!("P{i}"), "mochi", None)
                .unwrap();
        }
        let err = hub
            .join_private(&code, None, "Overflow", "mochi", None)
            .err()
            .unwrap();
        assert_eq!(err, "private room is full");
    }

    #[test]
    fn ws_cap_and_create_private_and_msg_rate_limits_enforce_bounds() {
        let db = Arc::new(Db::open_in_memory().unwrap());
        let hub = Arc::new(RoomHub::new(db));

        // Per-IP WS connection cap + release on drop
        let mut ip_guards = Vec::new();
        for _ in 0..MAX_WS_PER_IP {
            ip_guards.push(hub.try_acquire_ws("198.51.100.1").expect("below per-ip cap"));
        }
        assert!(hub.try_acquire_ws("198.51.100.1").is_none());
        assert!(hub.try_acquire_ws("198.51.100.2").is_some());
        ip_guards.pop();
        assert!(hub.try_acquire_ws("198.51.100.1").is_some());
        drop(ip_guards);

        // Global WS connection cap across distinct IPs
        let mut guards = Vec::new();
        for i in 0..MAX_WS_CONNECTIONS {
            let ip = format!("10.{}.{}.1", i / 250, i % 250);
            guards.push(hub.try_acquire_ws(&ip).expect("below cap"));
        }
        assert!(hub.try_acquire_ws("192.0.2.99").is_none());
        guards.pop();
        assert!(hub.try_acquire_ws("192.0.2.99").is_some());
        drop(guards);

        // CreatePrivate per-IP sliding window
        let now = Instant::now();
        for _ in 0..CREATE_PRIVATE_MAX_PER_MIN {
            assert!(hub.allow_create_private("198.51.100.7", now));
        }
        assert!(!hub.allow_create_private("198.51.100.7", now));
        for _ in 0..START_PRACTICE_MAX_PER_MIN {
            assert!(hub.allow_start_practice("198.51.100.8", now));
        }
        assert!(!hub.allow_start_practice("198.51.100.8", now));
        for _ in 0..JOIN_PUBLIC_MAX_PER_MIN {
            assert!(hub.allow_join_public("198.51.100.9", now));
        }
        assert!(!hub.allow_join_public("198.51.100.9", now));
        assert!(hub.allow_create_private("198.51.100.8", now));
        assert!(hub.allow_create_private("198.51.100.7", now + Duration::from_secs(61)));

        // Per-socket message rate window
        let mut win = MsgRateWindow::new(now);
        for _ in 0..MAX_WS_MSGS_PER_SEC {
            assert_eq!(win.check(now), MsgRateDecision::Allow);
        }
        assert_eq!(win.check(now), MsgRateDecision::RejectNotify);
        assert_eq!(win.check(now), MsgRateDecision::RejectSilent);
        assert_eq!(win.check(now + Duration::from_secs(1)), MsgRateDecision::Allow);
    }

    #[test]
    fn tick_step_defers_db_reward_writes_until_commit_outside_room_lock() {
        let db = Arc::new(Db::open_in_memory().unwrap());
        let (pid, _) = db.create_guest().unwrap();
        let before = db.get_profile(&pid, db::utc_days_now()).unwrap().points;
        let hub = Arc::new(RoomHub::with_timings(Arc::clone(&db), 15, 3, 2500));
        let (room, host, _, _) = hub
            .create_private(30, Some(pid.clone()), "Host", "mochi", Some("nyan"), None, false)
            .unwrap();
        hub.handle_room_action(&room, &host, ClientMsg::AddBot);
        hub.handle_room_action(&room, &host, ClientMsg::StartRace);
        let t_go = Instant::now() + Duration::from_secs(4);
        room.tick(t_go, &hub.word_pool, &hub.quote_pool, 3, 2500, &db);
        let words_snap = room.inner.lock().unwrap().words.clone();
        let snap_chars: u32 = words_snap[0..10].iter().map(|w| w.len() as u32 + 1).sum();
        hub.handle_room_action(
            &room,
            &host,
            ClientMsg::Submit {
                completed_words: words_snap[0..10].to_vec(),
                current_word: String::new(),
                elapsed_ms: 30_000,
                keystrokes: Keystrokes { correct: snap_chars, incorrect: 0 },
            },
        );
        let t_end = t_go + Duration::from_secs(31);
        room.tick(t_end, &hub.word_pool, &hub.quote_pool, 3, 2500, &db);
        let action = room.tick_step(t_end + Duration::from_secs(3), &hub.word_pool, &hub.quote_pool, 3, 2500);
        let pending = action.pending_finalization.expect("should produce deferred finalization");
        // DB is untouched and room lock is free while pending
        assert_eq!(db.get_profile(&pid, db::utc_days_now()).unwrap().points, before);
        assert!(room.inner.try_lock().is_ok());

        let msg = commit_finalization_sync(&room, &db, pending);
        assert!(msg.contains("\"type\":\"race_results\""));
        assert!(db.get_profile(&pid, db::utc_days_now()).unwrap().points > before);
        assert!(room.inner.lock().unwrap().last_results.is_some());
    }

    #[test]
    fn jungle_mountain_buckets_and_racer_badge_id() {
        let db = Arc::new(Db::open_in_memory().unwrap());
        let hub = Arc::new(RoomHub::new(Arc::clone(&db)));

        // Jungle and Mountain match in distinct public queues and survive sanitize_multi_style
        let (rj, _, _, _) = hub.join_public(30, None, "JungleCat", "mochi", Some("jungle"), None, false).unwrap();
        let (rm, _, _, _) = hub.join_public(30, None, "PeakCat", "mochi", Some("mountain"), None, false).unwrap();
        let (rs, _, _, _) = hub.join_public(30, None, "SpaceCat", "mochi", Some("space"), None, false).unwrap();
        assert!(!Arc::ptr_eq(&rj, &rm) && !Arc::ptr_eq(&rj, &rs) && !Arc::ptr_eq(&rm, &rs));
        assert_eq!(rj.inner.lock().unwrap().race_style, "jungle");
        assert_eq!(rm.inner.lock().unwrap().race_style, "mountain");
        assert_eq!(sanitize_multi_style("jungle"), "jungle");
        assert_eq!(sanitize_multi_style("mountain"), "mountain");

        // Equip big_spender via authentic gacha spend (8 * 13_500 = 108_000 pts)
        let (pid, _) = db.create_guest().unwrap();
        db.credit_run_reward(
            &pid,
            120_000,
            db::RunLogInput { source: "solo", mode: None, duration_secs: 30, net_wpm: 80, raw_wpm: 82, accuracy: 99.0, laps: 2.0, cat_id: None },
            db::utc_days_now(),
        ).unwrap();
        for _ in 0..8 {
            db.pull_gacha(&pid, 100).unwrap();
        }
        db.update_profile_with_badge(&pid, None, None, Some(Some("big_spender"))).unwrap();

        let (room, host, _rx, init) = hub
            .create_private(30, Some(pid.clone()), "RichCat", "mochi", Some("jungle"), None, false)
            .unwrap();
        assert!(init.iter().any(|m| m.contains("\"badge_id\":\"big_spender\"")), "init={init:?}");

        let code = room.inner.lock().unwrap().code.clone();
        let (_, guest_id, _, _) = hub.join_private(&code, None, "Guest", "mochi", None).unwrap();
        hub.handle_room_action(&room, &guest_id, ClientMsg::SetReady { ready: true });
        hub.handle_room_action(&room, &host, ClientMsg::AddBot);
        hub.handle_room_action(&room, &host, ClientMsg::StartRace);
        let t_go = Instant::now() + Duration::from_secs(4);
        room.tick(t_go, &hub.word_pool, &hub.quote_pool, 3, 2500, &db);
        let words_snap = room.inner.lock().unwrap().words.clone();
        let snap_chars: u32 = words_snap[0..5].iter().map(|w| w.len() as u32 + 1).sum();
        hub.handle_room_action(
            &room,
            &host,
            ClientMsg::Submit {
                completed_words: words_snap[0..5].to_vec(),
                current_word: String::new(),
                elapsed_ms: 15_000,
                keystrokes: Keystrokes { correct: snap_chars, incorrect: 0 },
            },
        );
        let t_end = t_go + Duration::from_secs(31);
        room.tick(t_end, &hub.word_pool, &hub.quote_pool, 3, 2500, &db);
        room.tick(t_end + Duration::from_secs(3), &hub.word_pool, &hub.quote_pool, 3, 2500, &db);

        let inner = room.inner.lock().unwrap();
        let standings = inner.last_results.as_ref().expect("standings");
        assert_eq!(standings.iter().find(|s| s.id == host).unwrap().badge_id.as_deref(), Some("big_spender"));
        assert_eq!(standings.iter().find(|s| s.id == guest_id).unwrap().badge_id, None);
        assert_eq!(standings.iter().find(|s| s.is_bot).unwrap().badge_id, None);
    }

    #[test]
    fn submit_rejects_elapsed_ms_ahead_of_server_clock() {
        let db = Arc::new(Db::open_in_memory().unwrap());
        let hub = Arc::new(RoomHub::new(Arc::clone(&db)));
        let (room, host, _, _) = hub.create_private(30, None, "FastCat", "mochi", None, None, false).unwrap();
        hub.handle_room_action(&room, &host, ClientMsg::AddBot);
        hub.handle_room_action(&room, &host, ClientMsg::StartRace);
        let t_go = Instant::now() + Duration::from_secs(4);
        room.tick(t_go, &hub.word_pool, &hub.quote_pool, 3, 2500, &db);
        let words = room.inner.lock().unwrap().words.clone();
        let err = hub.handle_room_action_at(
            &room,
            &host,
            ClientMsg::Submit {
                completed_words: words[0..3].to_vec(),
                current_word: String::new(),
                elapsed_ms: 30_000,
                keystrokes: Keystrokes { correct: 100, incorrect: 0 },
            },
            t_go + Duration::from_secs(2),
        );
        assert!(err.as_deref().is_some_and(|m| m.contains("elapsed_ms exceeds server elapsed time")));
    }

    #[tokio::test]
    async fn ws_rooms_rejects_cross_origin_upgrade() {
        let db = Arc::new(Db::open_in_memory().unwrap());
        let app = crate::build_app(
            Arc::new(crate::runs::RunStore::new()),
            Arc::new(RoomHub::new(Arc::clone(&db))),
            db,
            "static",
        );
        let res = app
            .oneshot(
                Request::builder()
                    .uri("/ws/rooms")
                    .header("host", "neko-type.fly.dev")
                    .header("origin", "https://evil.example")
                    .header("connection", "upgrade")
                    .header("upgrade", "websocket")
                    .header("sec-websocket-version", "13")
                    .header("sec-websocket-key", "dGhlIHNhbXBsZSBub25jZQ==")
                    .body(Body::empty())
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(res.status(), StatusCode::FORBIDDEN);
    }

    #[test]
    fn practice_room_is_not_active_private_and_rejoin_prevents_prune() {
        let db = Arc::new(Db::open_in_memory().unwrap());
        let hub = Arc::new(RoomHub::new(Arc::clone(&db)));
        let (prac_room, _, _, _) = hub
            .start_practice(None, "Solo", "mochi", None, 60, false)
            .unwrap();
        let prac_code = prac_room.inner.lock().unwrap().code.clone();
        assert!(!hub.is_active_private_room(&prac_code));

        let (priv_room, _host, _, _) = hub
            .create_private(30, None, "Host", "mochi", None, None, false)
            .unwrap();
        let priv_code = priv_room.inner.lock().unwrap().code.clone();
        assert!(hub.is_active_private_room(&priv_code));
        assert!(!RoomHub::room_has_no_connected_humans(&priv_room));
        {
            let mut inner = priv_room.inner.lock().unwrap();
            inner.racers[0].connected = false;
        }
        assert!(RoomHub::room_has_no_connected_humans(&priv_room));
        // A human re-joining before prune cancels pruning under hub lock
        let _ = hub
            .join_private(&priv_code, None, "Joiner", "mochi", None)
            .unwrap();
        assert!(!RoomHub::room_has_no_connected_humans(&priv_room));
    }

    #[test]
    fn unsubmitted_progress_scores_zero_and_under_reported_elapsed_is_floored() {
        let db = Arc::new(Db::open_in_memory().unwrap());
        let hub = Arc::new(RoomHub::with_timings(Arc::clone(&db), 15, 3, 2500));

        // 1) Race: forged Progress without Submit cannot take Rank #1 over honest submitter
        let (race, p1, _, _) = hub
            .create_private(30, None, "Honest", "mochi", Some("space"), None, false)
            .unwrap();
        let code = race.inner.lock().unwrap().code.clone();
        let (_, p2, _, _) = hub.join_private(&code, None, "Forger", "mochi", None).unwrap();
        assert!(hub.handle_room_action(&race, &p2, ClientMsg::SetReady { ready: true }).is_none());
        assert!(hub.handle_room_action(&race, &p1, ClientMsg::StartRace).is_none());
        let t_go = Instant::now() + Duration::from_secs(4);
        race.tick(t_go, &hub.word_pool, &hub.quote_pool, 3, 2500, &db);
        // p2 sends forged Progress but never submits; p1 submits a modest honest run
        hub.handle_room_action(&race, &p2, ClientMsg::Progress { chars: 9999, wpm: 350 });
        let words_snap = race.inner.lock().unwrap().words.clone();
        let ks: u32 = words_snap[0..5].iter().map(|w| w.len() as u32 + 1).sum();
        assert!(hub
            .handle_room_action(
                &race,
                &p1,
                ClientMsg::Submit {
                    completed_words: words_snap[0..5].to_vec(),
                    current_word: String::new(),
                    elapsed_ms: 30_000,
                    keystrokes: Keystrokes { correct: ks, incorrect: 0 },
                }
            )
            .is_none());
        let t_end = t_go + Duration::from_secs(31);
        race.tick(t_end, &hub.word_pool, &hub.quote_pool, 3, 2500, &db);
        race.tick(t_end + Duration::from_secs(4), &hub.word_pool, &hub.quote_pool, 3, 2500, &db);
        let standings = race.inner.lock().unwrap().last_results.clone().unwrap();
        assert_eq!(standings[0].id, p1, "honest submitter must outrank forged Progress");
        let forger = standings.iter().find(|s| s.id == p2).unwrap();
        assert_eq!(forger.net_wpm, 0);
        assert_eq!(forger.laps, 0.0);

        // 2) Duel: early-finish Submit after 9s with forged elapsed_ms: 2000 is floored by server_ms
        let (duel, d1, _, _) = hub
            .create_private(10, None, "Staller", "mochi", Some("duel"), Some("sword"), false)
            .unwrap();
        let dcode = duel.inner.lock().unwrap().code.clone();
        let (_, d2, _, _) = hub.join_private(&dcode, None, "Fair", "mochi", Some("sword")).unwrap();
        assert!(hub.handle_room_action(&duel, &d2, ClientMsg::SetReady { ready: true }).is_none());
        assert!(hub.handle_room_action(&duel, &d1, ClientMsg::StartRace).is_none());
        let real_start = Instant::now() - Duration::from_secs(9);
        let qw = {
            let mut inner = duel.inner.lock().unwrap();
            inner.phase = Phase::Racing {
                started_at: real_start,
                last_tick_at: real_start,
            };
            inner.words.clone()
        };
        let qc: u32 = qw.iter().map(|w| w.len() as u32).sum::<u32>() + (qw.len() as u32 - 1);
        assert!(hub
            .handle_room_action(
                &duel,
                &d1,
                ClientMsg::Submit {
                    completed_words: qw.clone(),
                    current_word: String::new(),
                    elapsed_ms: 2_000,
                    keystrokes: Keystrokes { correct: qc, incorrect: 0 },
                }
            )
            .is_none());
        let sub_wpm = duel.inner.lock().unwrap().racers[0].submitted.as_ref().unwrap().net_wpm;
        let expected_max_wpm =
            ((f64::from(qc + 1) / 5.0) / ((9_000 - SUBMIT_ELAPSED_UNDER_GRACE_MS) as f64 / 60_000.0)).round() as u32 + 2;
        assert!(
            sub_wpm <= expected_max_wpm,
            "floored wpm {sub_wpm} should not exceed ~{expected_max_wpm} (9s server elapsed - grace)"
        );
    }
}
