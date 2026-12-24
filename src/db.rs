use std::collections::{HashMap, HashSet};
use std::env;
use std::fs;
use std::path::Path;
use std::sync::{Arc, Mutex, MutexGuard};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use rand::{Rng, RngCore};
use rusqlite::{params, Connection, OpenFlags, OptionalExtension, TransactionBehavior};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};

use crate::catalog::{
    self, Rarity, EVENT_RACE_COMPENSATION_POINTS, EVENT_RACE_WINDOW_SECS, FRIENDSHIP_RUNS_PER_PCT,
    GACHA_COST_FIVE, GACHA_COST_HUNDRED, GACHA_COST_SINGLE, MAX_HOUSE_BONUS_PCT,
};

pub(crate) const SYNC_ALPHABET: &[u8] = b"ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const DEV_BACKUP_SECRET: &[u8] = b"neko-type-dev-backup-secret-change-in-prod";
const MIN_PROD_BACKUP_SECRET_BYTES: usize = 32;
pub const MAX_BACKUP_PAYLOAD_BYTES: usize = 512 * 1024;
const MAX_BACKUP_RUNS: usize = 500;
pub const SESSION_TTL_SECS: i64 = 31_536_000;
const GUEST_GC_AGE_SECS: i64 = 30 * 86_400;
pub const MAX_MASTERY_PAIRS: usize = 260;
pub const PAIR_DECAY_THRESHOLD: u32 = 400;
pub const PAIR_MIN_ATTEMPTS: u32 = 5;
const MAX_PAIR_RUN_ATTEMPTS: u32 = 200;
const MAX_PAIR_TRANSITION_MS: u32 = 2_000;
pub const MAX_ONBOARDING_TOPICS: usize = 64;
const MAX_ONBOARDING_TOPIC_LEN: usize = 32;

pub fn is_valid_onboarding_topic(s: &str) -> bool {
    let b = s.as_bytes();
    !b.is_empty()
        && b.len() <= MAX_ONBOARDING_TOPIC_LEN
        && b.iter().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || *c == b'_')
}

pub fn sanitize_onboarding_seen(ids: &[String]) -> Vec<String> {
    let mut out = Vec::new();
    let mut seen = HashSet::new();
    for id in ids {
        if out.len() >= MAX_ONBOARDING_TOPICS {
            break;
        }
        if is_valid_onboarding_topic(id) && seen.insert(id.as_str()) {
            out.push(id.clone());
        }
    }
    out
}

fn parse_onboarding_seen_json(raw: &str) -> Vec<String> {
    let parsed: Vec<String> = serde_json::from_str(raw).unwrap_or_default();
    sanitize_onboarding_seen(&parsed)
}

pub type PairStatsMap = HashMap<String, [u32; 3]>;

#[derive(Clone, Debug, Serialize)]
pub struct MasteryPairRow {
    pub pair: String,
    pub hits: u32,
    pub misses: u32,
    pub accuracy: f64,
    pub avg_ms: u32,
    pub weakness: f64,
    pub band: &'static str,
}

#[derive(Clone, Debug, Serialize)]
pub struct MasteryPayload {
    pub total_attempts: u64,
    pub tracked_pairs: usize,
    pub median_ms: u32,
    pub pairs: Vec<MasteryPairRow>,
    pub top_weak: Vec<MasteryPairRow>,
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
pub struct PairDrillSummary {
    pub pair: String,
    pub hits: u32,
    pub misses: u32,
    pub accuracy: f64,
    pub avg_ms: u32,
}

pub fn empty_mastery_payload() -> MasteryPayload {
    MasteryPayload {
        total_attempts: 0,
        tracked_pairs: 0,
        median_ms: 0,
        pairs: Vec::new(),
        top_weak: Vec::new(),
    }
}

pub fn sanitize_pair_stats(raw: &PairStatsMap, max_per_pair: u32) -> PairStatsMap {
    let mut clean = PairStatsMap::new();
    for (k, &[raw_hits, raw_misses, raw_ms]) in raw {
        if !crate::words::is_valid_pair(k) {
            continue;
        }
        let hits = raw_hits.min(max_per_pair);
        let misses = raw_misses.min(max_per_pair.saturating_sub(hits));
        if hits == 0 && misses == 0 {
            continue;
        }
        let max_ms = hits.saturating_mul(MAX_PAIR_TRANSITION_MS);
        let total_ms = raw_ms.min(max_ms);
        clean.insert(k.clone(), [hits, misses, total_ms]);
    }
    clean
}

fn decay_pair_entry(mut hits: u32, mut misses: u32, mut total_ms: u32) -> [u32; 3] {
    while hits.saturating_add(misses) > PAIR_DECAY_THRESHOLD {
        hits = ((u64::from(hits) * 3) / 4) as u32;
        misses = ((u64::from(misses) * 3) / 4) as u32;
        total_ms = ((u64::from(total_ms) * 3) / 4) as u32;
    }
    [hits, misses, total_ms]
}

fn sanitize_backup_pair_stats(raw: &PairStatsMap) -> PairStatsMap {
    let mut clean = PairStatsMap::new();
    for (k, &[raw_hits, raw_misses, raw_ms]) in raw {
        if !crate::words::is_valid_pair(k) {
            continue;
        }
        if raw_hits == 0 && raw_misses == 0 {
            continue;
        }
        // Cap absurd raw counts safely before proportional decay so avg_ms ratio is preserved.
        let capped_hits = raw_hits.min(100_000);
        let capped_misses = raw_misses.min(100_000);
        let capped_ms = raw_ms.min(capped_hits.saturating_mul(MAX_PAIR_TRANSITION_MS));
        let [hits, misses, total_ms] = decay_pair_entry(capped_hits, capped_misses, capped_ms);
        if hits > 0 || misses > 0 {
            clean.insert(k.clone(), [hits, misses, total_ms]);
        }
    }
    clean
}

fn prune_pair_map(map: &mut PairStatsMap) {
    if map.len() <= MAX_MASTERY_PAIRS {
        return;
    }
    let mut entries: Vec<(String, [u32; 3])> = map.drain().collect();
    entries.sort_by(|(ka, va), (kb, vb)| {
        let aa = va[0].saturating_add(va[1]);
        let ab = vb[0].saturating_add(vb[1]);
        ab.cmp(&aa).then_with(|| ka.cmp(kb))
    });
    entries.truncate(MAX_MASTERY_PAIRS);
    for (k, v) in entries {
        map.insert(k, v);
    }
}

pub fn summarize_drill_pairs(target_pairs: &[String], run_stats: &PairStatsMap) -> Vec<PairDrillSummary> {
    let clean = sanitize_pair_stats(run_stats, MAX_PAIR_RUN_ATTEMPTS);
    let mut out = Vec::new();
    for pair in target_pairs {
        if let Some(&[hits, misses, total_ms]) = clean.get(pair) {
            let attempts = hits.saturating_add(misses);
            if attempts == 0 {
                continue;
            }
            let accuracy = ((f64::from(hits) / f64::from(attempts)) * 1000.0).round() / 10.0;
            let avg_ms = if hits > 0 {
                (f64::from(total_ms) / f64::from(hits)).round() as u32
            } else {
                0
            };
            out.push(PairDrillSummary {
                pair: pair.clone(),
                hits,
                misses,
                accuracy,
                avg_ms,
            });
        }
    }
    out
}

fn read_dotenv_value(path: &Path, key: &str) -> Option<String> {
    let contents = fs::read_to_string(path).ok()?;
    for raw_line in contents.lines() {
        let line = raw_line.trim();
        if line.is_empty() || line.starts_with('#') {
            continue;
        }
        let line = line.strip_prefix("export ").unwrap_or(line).trim();
        let Some((k, v)) = line.split_once('=') else {
            continue;
        };
        if k.trim() != key {
            continue;
        }
        let mut val = v.trim();
        if val.len() >= 2
            && ((val.starts_with('"') && val.ends_with('"'))
                || (val.starts_with('\'') && val.ends_with('\'')))
        {
            val = &val[1..val.len() - 1];
        }
        if !val.is_empty() {
            return Some(val.to_string());
        }
    }
    None
}

// RFC 2104 HMAC-SHA256 using sha2 already in Cargo.toml (zero new dependencies).
fn hmac_sha256(key: &[u8], msg: &[u8]) -> [u8; 32] {
    let mut k_block = [0u8; 64];
    if key.len() > 64 {
        let hashed = Sha256::digest(key);
        k_block[..32].copy_from_slice(&hashed);
    } else {
        k_block[..key.len()].copy_from_slice(key);
    }
    let mut ipad = [0x36u8; 64];
    let mut opad = [0x5cu8; 64];
    for i in 0..64 {
        ipad[i] ^= k_block[i];
        opad[i] ^= k_block[i];
    }
    let mut inner = Sha256::new();
    inner.update(ipad);
    inner.update(msg);
    let inner_digest = inner.finalize();

    let mut outer = Sha256::new();
    outer.update(opad);
    outer.update(inner_digest);
    let out = outer.finalize();
    let mut mac = [0u8; 32];
    mac.copy_from_slice(&out);
    mac
}

fn decode_hex_32(hex: &str) -> Option<[u8; 32]> {
    if hex.len() != 64 {
        return None;
    }
    let bytes = hex.as_bytes();
    let mut out = [0u8; 32];
    for i in 0..32 {
        let hi = hex_nibble(bytes[i * 2])?;
        let lo = hex_nibble(bytes[i * 2 + 1])?;
        out[i] = (hi << 4) | lo;
    }
    Some(out)
}

fn hex_nibble(b: u8) -> Option<u8> {
    match b {
        b'0'..=b'9' => Some(b - b'0'),
        b'a'..=b'f' => Some(b - b'a' + 10),
        b'A'..=b'F' => Some(b - b'A' + 10),
        _ => None,
    }
}

#[derive(Clone)]
pub struct BackupSecret(Arc<Vec<u8>>);

impl BackupSecret {
    pub fn from_bytes(bytes: impl Into<Vec<u8>>) -> Self {
        Self(Arc::new(bytes.into()))
    }

    pub fn load(
        env_val: Option<&str>,
        is_prod: bool,
        dotenv_path: &Path,
    ) -> Result<Self, &'static str> {
        if let Some(val) = env_val.map(str::trim).filter(|v| !v.is_empty()) {
            if is_prod && val.len() < MIN_PROD_BACKUP_SECRET_BYTES {
                return Err("NEKO_BACKUP_SECRET must be at least 32 bytes in production");
            }
            return Ok(Self::from_bytes(val.as_bytes().to_vec()));
        }
        if is_prod {
            return Err("NEKO_BACKUP_SECRET must be set (at least 32 bytes) in production");
        }
        if let Some(val) = read_dotenv_value(dotenv_path, "NEKO_BACKUP_SECRET") {
            return Ok(Self::from_bytes(val.into_bytes()));
        }
        eprintln!("Warning: NEKO_BACKUP_SECRET is not set; using dev fallback key for signed backups.");
        Ok(Self::from_bytes(DEV_BACKUP_SECRET.to_vec()))
    }

    pub fn from_env() -> Self {
        let env_val = env::var("NEKO_BACKUP_SECRET").ok();
        let is_prod = !cfg!(debug_assertions) || env::var_os("FLY_APP_NAME").is_some();
        match Self::load(env_val.as_deref(), is_prod, Path::new(".env")) {
            Ok(secret) => secret,
            Err(msg) => {
                eprintln!("Error: {msg}");
                std::process::exit(1);
            }
        }
    }

    pub fn sign_hex(&self, msg: &[u8]) -> String {
        hex_lower(&hmac_sha256(&self.0, msg))
    }

    pub fn verify_hex(&self, msg: &[u8], sig_hex: &str) -> bool {
        let Some(given) = decode_hex_32(sig_hex.trim()) else {
            return false;
        };
        let expected = hmac_sha256(&self.0, msg);
        let diff = expected
            .iter()
            .zip(given.iter())
            .fold(0u8, |acc, (a, b)| acc | (a ^ b));
        diff == 0
    }
}

pub fn unix_secs_now() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0)
}

pub fn utc_days_now() -> i64 {
    unix_secs_now().div_euclid(86_400)
}

const SGT_OFFSET_SECS: i64 = 8 * 3600;

pub fn sgt_date_from_unix(unix_secs: i64) -> String {
    format_utc_date((unix_secs + SGT_OFFSET_SECS).div_euclid(86_400))
}

pub fn special_event_today() -> String {
    #[cfg(debug_assertions)]
    if let Ok(raw) = env::var("NEKO_SPECIAL_EVENT_DATE") {
        let trimmed = raw.trim();
        if trimmed.len() == 10
            && trimmed.as_bytes()[4] == b'-'
            && trimmed.as_bytes()[7] == b'-'
            && trimmed.bytes().enumerate().all(|(i, b)| i == 4 || i == 7 || b.is_ascii_digit())
        {
            return trimmed.to_string();
        }
    }
    sgt_date_from_unix(unix_secs_now())
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum SpecialClaimErr {
    NotFound,
    NotActive,
    SyncRequired,
    AlreadyClaimed,
    Db,
}

// Howard Hinnant's exact civil-from-days algorithm (zero date-crate dependency).
pub fn format_utc_date(days_since_epoch: i64) -> String {
    let z = days_since_epoch + 719_468;
    let era = if z >= 0 { z } else { z - 146_096 } / 146_097;
    let doe = (z - era * 146_097) as u64;
    let yoe = (doe - doe / 1460 + doe / 36524 - doe / 146_096) / 365;
    let y = yoe as i64 + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    let year = y + if m <= 2 { 1 } else { 0 };
    format!("{year:04}-{m:02}-{d:02}")
}

fn sha256_hex(input: &str) -> String {
    let digest = Sha256::digest(input.as_bytes());
    hex_lower(&digest)
}

pub(crate) fn hex_lower(bytes: &[u8]) -> String {
    const HEX: &[u8; 16] = b"0123456789abcdef";
    let mut out = String::with_capacity(bytes.len() * 2);
    for &b in bytes {
        out.push(HEX[(b >> 4) as usize] as char);
        out.push(HEX[(b & 0x0f) as usize] as char);
    }
    out
}

fn gen_hex_token(num_bytes: usize) -> String {
    let mut buf = vec![0u8; num_bytes];
    rand::thread_rng().fill_bytes(&mut buf);
    hex_lower(&buf)
}

fn gen_sync_code() -> String {
    let mut rng = rand::thread_rng();
    let mut chunk = || -> String {
        (0..4)
            .map(|_| SYNC_ALPHABET[rng.gen_range(0..SYNC_ALPHABET.len())] as char)
            .collect()
    };
    // 16 chars from 32-char alphabet = 2^80 (~1.2e24) keyspace
    format!("NEKO-{}-{}-{}-{}", chunk(), chunk(), chunk(), chunk())
}

pub(crate) fn sanitize_nickname(raw: &str) -> String {
    let clean: String = raw
        .trim()
        .chars()
        .filter(|c| !c.is_control())
        .take(16)
        .collect();
    if clean.is_empty() {
        "Neko".to_string()
    } else {
        clean
    }
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
pub struct Placement {
    pub item_id: String,
    pub zone: String,
    pub gx: u8,
    pub gy: u8,
}

#[derive(Clone, Debug, Serialize)]
pub struct OwnedCat {
    pub cat_id: String,
    pub count: u32,
    pub in_house: bool,
    pub hat_id: Option<String>,
    pub necklace_id: Option<String>,
    pub aura_mode: Option<String>,
    pub runs: u32,
    pub friendship_bonus_pct: u32,
}

#[derive(Clone, Debug, Serialize)]
pub struct CatStatsRow {
    pub runs: u32,
    pub avg_wpm: f64,
    pub best_wpm: u32,
    pub avg_accuracy: f64,
}

#[derive(Clone, Debug, Serialize)]
pub struct StoryProgressRow {
    pub chapter_id: u8,
    pub best_stars: u8,
    pub best_wpm: u32,
}

#[derive(Clone, Debug)]
pub struct StoryClearOutcome {
    pub first_clear: bool,
    pub bonus_points: u32,
    pub unlocked_accessory: Option<&'static str>,
    pub total_points: u32,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
pub struct BadgeProgress {
    pub id: &'static str,
    pub unlocked: bool,
    pub current: u64,
    pub target: u64,
}

#[derive(Clone, Debug, Serialize)]
pub struct ProfilePayload {
    pub player_id: String,
    pub nickname: String,
    pub active_cat_id: String,
    pub active_badge_id: Option<String>,
    pub badges: Vec<BadgeProgress>,
    pub points: u32,
    pub house_tier: u8,
    pub wall_theme: String,
    pub floor_theme: String,
    pub streak_days: u32,
    pub best_streak: u32,
    pub daily_claimed_today: bool,
    pub house_bonus_pct: u32,
    pub total_runs: u32,
    pub best_wpm: u32,
    pub is_synced: bool,
    pub cats: Vec<OwnedCat>,
    pub owned_accessories: Vec<String>,
    pub story_progress: Vec<StoryProgressRow>,
    pub owned_decor: HashMap<String, u32>,
    pub owned_walls: Vec<String>,
    pub owned_floors: Vec<String>,
    pub placements: Vec<Placement>,
    pub social_unread: u32,
    pub pending_special_events: Vec<&'static catalog::SpecialEventDef>,
    pub onboarding_seen: Vec<String>,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct RewardOutcome {
    pub points_awarded: u32,
    pub house_bonus_pct: u32,
    pub house_bonus_points: u32,
    pub daily_bonus_points: u32,
    pub streak_days: u32,
    pub total_points: u32,
}

#[derive(Clone, Debug, Serialize)]
pub struct EventClaimant {
    pub nickname: String,
    pub claimed_at: i64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub active_badge_id: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub is_you: Option<bool>,
}

#[derive(Clone, Debug, Serialize)]
pub struct EventStatus {
    pub id: &'static str,
    pub season_label: &'static str,
    pub title: &'static str,
    pub theme: &'static str,
    pub cat_id: &'static str,
    pub rate_pct: f32,
    pub active: bool,
    pub claimed_by: Option<EventClaimant>,
}

#[derive(Clone, Debug, Serialize)]
pub struct EventRaceLoss {
    pub event_id: &'static str,
    pub cat_id: &'static str,
    pub cat_name: &'static str,
    pub winner_nickname: String,
    pub compensation_points: u32,
}

#[derive(Clone, Debug, Serialize)]
pub struct GachaPullItem {
    pub cat_id: &'static str,
    pub name: &'static str,
    pub rarity: Rarity,
    pub is_new: bool,
    pub refund_points: u32,
    #[serde(skip_serializing_if = "std::ops::Not::not")]
    pub event_race_lost: bool,
}

#[derive(Clone, Debug, Serialize)]
pub struct GachaPullResponse {
    pub pulls: Vec<GachaPullItem>,
    pub total_points: u32,
    pub total_refund: u32,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub event_race_loss: Option<EventRaceLoss>,
}

#[derive(Clone, Copy, Debug)]
pub struct RunLogInput<'a> {
    pub source: &'a str,
    pub mode: Option<&'a str>,
    pub duration_secs: u16,
    pub net_wpm: u32,
    pub raw_wpm: u32,
    pub accuracy: f64,
    pub laps: f64,
    pub cat_id: Option<&'a str>,
}

#[derive(Clone, Debug)]
pub struct BattleRewardInput {
    pub player_id: String,
    pub base_points: u32,
    pub source: &'static str,
    pub mode: Option<&'static str>,
    pub duration_secs: u16,
    pub net_wpm: u32,
    pub raw_wpm: u32,
    pub accuracy: f64,
    pub laps: f64,
    pub cat_id: Option<String>,
}

#[derive(Clone, Debug, Serialize)]
pub struct RunHistoryRow {
    pub id: i64,
    pub source: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub mode: Option<String>,
    pub duration_secs: u16,
    pub net_wpm: u32,
    pub raw_wpm: u32,
    pub accuracy: f64,
    pub laps: f64,
    pub cat_id: String,
    pub points_awarded: u32,
    pub created_at: i64,
}

#[derive(Clone, Debug, Serialize)]
pub struct LeaderboardEntry {
    pub rank: u32,
    pub nickname: String,
    pub active_cat_id: String,
    pub active_badge_id: Option<String>,
    pub hat_id: Option<String>,
    pub necklace_id: Option<String>,
    pub value: u64,
    pub secondary: String,
    pub is_you: bool,
}

#[derive(Clone, Debug, Serialize)]
pub struct LeaderboardPayload {
    pub metric: String,
    pub period: String,
    pub entries: Vec<LeaderboardEntry>,
    pub me: Option<LeaderboardEntry>,
    pub active_event: Option<EventStatus>,
}

#[derive(Clone, Debug, Serialize)]
pub struct StatsSummary {
    pub total_runs: u32,
    pub best_wpm: u32,
    pub avg_wpm: f64,
    pub avg_accuracy: f64,
    pub recent_10_avg_wpm: f64,
}

#[derive(Clone, Debug, Serialize)]
pub struct StatsPayload {
    pub summary: StatsSummary,
    pub runs: Vec<RunHistoryRow>,
    pub daily_activity: HashMap<String, u32>,
    pub today_utc: String,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct SignedBackupEnvelope {
    pub v: u8,
    pub payload: String,
    pub sig: String,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct BackupCatRow {
    pub cat_id: String,
    pub count: u32,
    pub in_house: bool,
    pub discovered_at: i64,
    #[serde(default)]
    pub hat_id: Option<String>,
    #[serde(default)]
    pub necklace_id: Option<String>,
    #[serde(default)]
    pub aura_mode: Option<String>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct BackupStoryRow {
    pub chapter_id: u8,
    pub best_stars: u8,
    pub best_wpm: u32,
    pub completed_at: i64,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct BackupRunRow {
    pub source: String,
    #[serde(default)]
    pub mode: Option<String>,
    pub duration_secs: u16,
    pub net_wpm: u32,
    pub raw_wpm: u32,
    pub accuracy: f64,
    pub laps: f64,
    pub cat_id: String,
    pub points_awarded: u32,
    pub created_at: i64,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct PlayerBackupData {
    pub player_id: String,
    pub exported_at: i64,
    pub nickname: String,
    pub active_cat_id: String,
    #[serde(default)]
    pub active_badge_id: Option<String>,
    pub points: u32,
    pub house_tier: u8,
    pub wall_theme: String,
    pub floor_theme: String,
    pub streak_days: u32,
    pub best_streak: u32,
    pub last_daily_date: Option<String>,
    pub total_runs: u32,
    pub best_wpm: u32,
    pub created_at: i64,
    #[serde(default)]
    pub auth_epoch: u32,
    pub cats: Vec<BackupCatRow>,
    #[serde(default)]
    pub owned_accessories: Vec<String>,
    #[serde(default)]
    pub story_progress: Vec<BackupStoryRow>,
    #[serde(default)]
    pub decor_items: HashMap<String, u32>,
    #[serde(default)]
    pub placements: Vec<Placement>,
    #[serde(default)]
    pub runs: Vec<BackupRunRow>,
    #[serde(default)]
    pub special_event_claims: Vec<String>,
    #[serde(default)]
    pub mastery_pairs: PairStatsMap,
    #[serde(default)]
    pub onboarding_seen: Vec<String>,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum RestoreMode {
    Relinked,
    Restored,
}

type EventClaimsMap = HashMap<String, (String, String, Option<String>, i64)>;
type LeaderboardCacheKey = (&'static str, &'static str, i64);

#[derive(Clone, Copy)]
enum CachedRankSecondary {
    Wpm { acc_tenths: u16, run_id: i64 },
    Tests { avg_wpm_tenths: u32 },
    Spent { tx_cnt: u64 },
    SoulsLike { net_wpm: u32 },
}

#[derive(Clone, Copy)]
struct CachedRank {
    rank: u32,
    value: u64,
    secondary: CachedRankSecondary,
}

struct CachedLeaderboard {
    fetched_at: Instant,
    top: Vec<(String, LeaderboardEntry)>,
    ranks: HashMap<String, CachedRank>,
}

// ponytail: single writer Mutex<Connection> + single read-only Connection over WAL SQLite;
// swap `read_conn` to a small pool only if read contention appears on multi-core hosts.
pub struct Db {
    conn: Mutex<Connection>,
    read_conn: Option<Mutex<Connection>>,
    event_claims_cache: Mutex<(u64, Option<EventClaimsMap>)>,
    leaderboard_cache: Mutex<HashMap<LeaderboardCacheKey, CachedLeaderboard>>,
}

pub fn default_guest_profile() -> ProfilePayload {
    let cats = vec![OwnedCat {
        cat_id: "mochi".to_string(),
        count: 1,
        in_house: true,
        hat_id: None,
        necklace_id: None,
        aura_mode: None,
        runs: 0,
        friendship_bonus_pct: 0,
    }];
    let house_bonus_pct = compute_house_bonus_pct(&cats, 0);
    let mut owned_decor = HashMap::new();
    owned_decor.insert("cushion".to_string(), 1);
    owned_decor.insert("bowl".to_string(), 1);
    let owned_walls = vec!["cream".to_string()];
    let owned_floors = vec!["oak".to_string()];
    let badges = compute_badges(
        0,
        cats.iter().map(|c| c.cat_id.as_str()),
        std::iter::empty(),
        owned_walls.iter().map(String::as_str),
        owned_floors.iter().map(String::as_str),
        owned_decor.iter().filter(|&(_, &cnt)| cnt >= 1).map(|(k, _)| k.as_str()),
        0,
    );
    ProfilePayload {
        player_id: String::new(),
        nickname: "Guest-Neko".to_string(),
        active_cat_id: "mochi".to_string(),
        active_badge_id: None,
        badges,
        points: 150,
        house_tier: 0,
        wall_theme: "cream".to_string(),
        floor_theme: "oak".to_string(),
        streak_days: 0,
        best_streak: 0,
        daily_claimed_today: false,
        house_bonus_pct,
        total_runs: 0,
        best_wpm: 0,
        is_synced: false,
        cats,
        owned_accessories: Vec::new(),
        story_progress: Vec::new(),
        owned_decor,
        owned_walls,
        owned_floors,
        placements: vec![
            Placement {
                item_id: "cushion".to_string(),
                zone: "floor".to_string(),
                gx: 1,
                gy: 1,
            },
            Placement {
                item_id: "bowl".to_string(),
                zone: "floor".to_string(),
                gx: 4,
                gy: 2,
            },
        ],
        social_unread: 0,
        pending_special_events: catalog::active_special_events(&special_event_today())
            .into_iter()
            .filter(|e| !e.synced_only)
            .collect(),
        onboarding_seen: Vec::new(),
    }
}

pub fn empty_stats_payload(today_days: i64) -> StatsPayload {
    StatsPayload {
        summary: StatsSummary {
            total_runs: 0,
            best_wpm: 0,
            avg_wpm: 0.0,
            avg_accuracy: 0.0,
            recent_10_avg_wpm: 0.0,
        },
        runs: Vec::new(),
        daily_activity: HashMap::new(),
        today_utc: format_utc_date(today_days),
    }
}

const SCHEMA_SQL: &str = r#"
CREATE TABLE IF NOT EXISTS players (
    id              TEXT PRIMARY KEY,
    sync_hash       TEXT UNIQUE,
    sync_code       TEXT,
    nickname        TEXT NOT NULL,
    active_cat_id   TEXT NOT NULL DEFAULT 'mochi',
    active_badge_id TEXT,
    points          INTEGER NOT NULL DEFAULT 150,
    house_tier      INTEGER NOT NULL DEFAULT 0,
    wall_theme      TEXT NOT NULL DEFAULT 'cream',
    floor_theme     TEXT NOT NULL DEFAULT 'oak',
    streak_days     INTEGER NOT NULL DEFAULT 0,
    best_streak     INTEGER NOT NULL DEFAULT 0,
    last_daily_date TEXT,
    total_runs      INTEGER NOT NULL DEFAULT 0,
    best_wpm        INTEGER NOT NULL DEFAULT 0,
    created_at      INTEGER NOT NULL,
    auth_epoch      INTEGER NOT NULL DEFAULT 0,
    onboarding_seen TEXT NOT NULL DEFAULT '[]'
);

CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    player_id  TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
    created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_sessions_created_at
    ON sessions (created_at);

CREATE INDEX IF NOT EXISTS idx_sessions_player
    ON sessions (player_id);

CREATE TABLE IF NOT EXISTS player_cats (
    player_id     TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
    cat_id        TEXT NOT NULL,
    count         INTEGER NOT NULL DEFAULT 1,
    in_house      INTEGER NOT NULL DEFAULT 0,
    discovered_at INTEGER NOT NULL,
    hat_id        TEXT,
    necklace_id   TEXT,
    aura_mode     TEXT,
    PRIMARY KEY (player_id, cat_id)
);

CREATE TABLE IF NOT EXISTS player_accessories (
    player_id    TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
    accessory_id TEXT NOT NULL,
    purchased_at INTEGER NOT NULL,
    PRIMARY KEY (player_id, accessory_id)
);

CREATE TABLE IF NOT EXISTS player_story (
    player_id    TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
    chapter_id   INTEGER NOT NULL,
    best_stars   INTEGER NOT NULL DEFAULT 1,
    best_wpm     INTEGER NOT NULL DEFAULT 0,
    completed_at INTEGER NOT NULL,
    PRIMARY KEY (player_id, chapter_id)
);

CREATE TABLE IF NOT EXISTS player_decor (
    player_id   TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
    item_id     TEXT NOT NULL,
    owned_count INTEGER NOT NULL DEFAULT 1,
    PRIMARY KEY (player_id, item_id)
);

CREATE TABLE IF NOT EXISTS house_placements (
    id        INTEGER PRIMARY KEY AUTOINCREMENT,
    player_id TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
    item_id   TEXT NOT NULL,
    zone      TEXT NOT NULL CHECK (zone IN ('floor', 'wall')),
    gx        INTEGER NOT NULL,
    gy        INTEGER NOT NULL,
    UNIQUE (player_id, zone, gx, gy)
);

CREATE TABLE IF NOT EXISTS run_history (
    id             INTEGER PRIMARY KEY AUTOINCREMENT,
    player_id      TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
    source         TEXT NOT NULL CHECK (source IN ('solo', 'battle')),
    mode           TEXT,
    duration_secs  INTEGER NOT NULL,
    net_wpm        INTEGER NOT NULL,
    raw_wpm        INTEGER NOT NULL,
    accuracy       REAL NOT NULL,
    laps           REAL NOT NULL,
    cat_id         TEXT NOT NULL,
    points_awarded INTEGER NOT NULL,
    created_at     INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_run_history_player_time
    ON run_history (player_id, created_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS idx_run_history_time
    ON run_history (created_at DESC, player_id, net_wpm DESC)
    WHERE net_wpm > 0 AND accuracy >= 50.0;

CREATE INDEX IF NOT EXISTS idx_run_history_wpm
    ON run_history (player_id, net_wpm DESC, accuracy DESC, created_at ASC, id ASC)
    WHERE net_wpm > 0 AND accuracy >= 50.0;

CREATE INDEX IF NOT EXISTS idx_run_history_player_cat
    ON run_history (player_id, cat_id)
    WHERE net_wpm > 0 AND accuracy >= 50.0;

CREATE INDEX IF NOT EXISTS idx_run_history_souls_like
    ON run_history (player_id, duration_secs DESC, net_wpm DESC, created_at ASC, id ASC)
    WHERE mode = 'souls_like' AND duration_secs >= 15;

CREATE TABLE IF NOT EXISTS point_spends (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    player_id  TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
    amount     INTEGER NOT NULL,
    reason     TEXT NOT NULL,
    created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_point_spends_time
    ON point_spends (created_at DESC, player_id, amount);

CREATE INDEX IF NOT EXISTS idx_point_spends_player_amt
    ON point_spends (player_id, amount);

CREATE TABLE IF NOT EXISTS event_claims (
    event_id   TEXT PRIMARY KEY,
    cat_id     TEXT NOT NULL UNIQUE,
    player_id  TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
    claimed_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS special_event_claims (
    player_id  TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
    event_id   TEXT NOT NULL,
    claimed_at INTEGER NOT NULL,
    PRIMARY KEY (player_id, event_id)
);

CREATE TABLE IF NOT EXISTS friendships (
    player_a     TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
    player_b     TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
    requester_id TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
    status       TEXT NOT NULL CHECK (status IN ('pending', 'accepted')),
    created_at   INTEGER NOT NULL,
    updated_at   INTEGER NOT NULL,
    PRIMARY KEY (player_a, player_b),
    CHECK (player_a < player_b),
    CHECK (requester_id IN (player_a, player_b))
);

CREATE INDEX IF NOT EXISTS idx_friendships_b
    ON friendships (player_b, status);

CREATE INDEX IF NOT EXISTS idx_friendships_requester
    ON friendships (requester_id);

CREATE TABLE IF NOT EXISTS paw_mail (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    sender_id    TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
    recipient_id TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
    gift_kind    TEXT CHECK (gift_kind IN ('item', 'wall', 'floor', 'accessory', 'points')),
    gift_id      TEXT,
    gift_points  INTEGER NOT NULL DEFAULT 0 CHECK (gift_points >= 0),
    message      TEXT NOT NULL DEFAULT '',
    read_at              INTEGER,
    deleted_by_sender    INTEGER NOT NULL DEFAULT 0,
    deleted_by_recipient INTEGER NOT NULL DEFAULT 0,
    created_at           INTEGER NOT NULL,
    expires_at           INTEGER NOT NULL,
    CHECK (gift_kind IS NOT NULL OR length(message) > 0)
);

CREATE TABLE IF NOT EXISTS point_gift_ledger (
    sender_id    TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
    recipient_id TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
    utc_day      INTEGER NOT NULL,
    amount       INTEGER NOT NULL CHECK (amount >= 0),
    PRIMARY KEY (sender_id, recipient_id, utc_day)
);

CREATE INDEX IF NOT EXISTS idx_paw_mail_recipient
    ON paw_mail (recipient_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_paw_mail_sender
    ON paw_mail (sender_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_paw_mail_expires
    ON paw_mail (expires_at);

CREATE INDEX IF NOT EXISTS idx_point_gift_ledger_day
    ON point_gift_ledger (utc_day);

CREATE INDEX IF NOT EXISTS idx_point_gift_ledger_recipient
    ON point_gift_ledger (recipient_id, utc_day);

CREATE INDEX IF NOT EXISTS idx_players_synced_active
    ON players (last_daily_date DESC, created_at DESC)
    WHERE sync_hash IS NOT NULL;
"#;

impl Db {
    pub fn open(path: &Path) -> Result<Self, String> {
        if let Some(parent) = path.parent() {
            if !parent.as_os_str().is_empty() {
                fs::create_dir_all(parent).map_err(|e| format!("create db dir: {e}"))?;
            }
        }
        let conn = Connection::open(path).map_err(|e| format!("open sqlite: {e}"))?;
        Self::init_schema(&conn)?;
        let read_conn = Connection::open_with_flags(
            path,
            OpenFlags::SQLITE_OPEN_READ_ONLY | OpenFlags::SQLITE_OPEN_NO_MUTEX,
        )
        .map_err(|e| format!("open sqlite reader: {e}"))?;
        read_conn
            .execute_batch(
                "PRAGMA query_only = ON;
                 PRAGMA temp_store = MEMORY;
                 PRAGMA busy_timeout = 5000;",
            )
            .map_err(|e| format!("sqlite reader pragmas: {e}"))?;
        Ok(Self::from_conns(conn, Some(read_conn)))
    }

    #[cfg(test)]
    pub fn open_in_memory() -> Result<Self, String> {
        let conn = Connection::open_in_memory().map_err(|e| format!("open mem sqlite: {e}"))?;
        Self::init_schema(&conn)?;
        Ok(Self::from_conns(conn, None))
    }

    fn from_conns(conn: Connection, read_conn: Option<Connection>) -> Self {
        Self {
            conn: Mutex::new(conn),
            read_conn: read_conn.map(Mutex::new),
            event_claims_cache: Mutex::new((0, None)),
            leaderboard_cache: Mutex::new(HashMap::new()),
        }
    }

    pub(crate) fn lock_read(&self) -> MutexGuard<'_, Connection> {
        self.read_conn
            .as_ref()
            .unwrap_or(&self.conn)
            .lock()
            .unwrap_or_else(|e| e.into_inner())
    }

    pub(crate) fn lock_write(&self) -> MutexGuard<'_, Connection> {
        self.conn.lock().unwrap_or_else(|e| e.into_inner())
    }

    pub async fn run<T, F>(self: &Arc<Self>, f: F) -> T
    where
        T: Send + 'static,
        F: FnOnce(&Db) -> T + Send + 'static,
    {
        let db = Arc::clone(self);
        tokio::task::spawn_blocking(move || f(&db))
            .await
            .expect("blocking db task panicked")
    }

    fn invalidate_event_claims_cache(&self) {
        let mut g = self
            .event_claims_cache
            .lock()
            .unwrap_or_else(|e| e.into_inner());
        g.0 = g.0.wrapping_add(1);
        g.1 = None;
    }

    fn invalidate_leaderboard_cache_for_player(&self, player_id: &str) {
        self.leaderboard_cache
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .retain(|_, c| !c.top.iter().any(|(pid, _)| pid == player_id));
    }

    fn init_schema(conn: &Connection) -> Result<(), String> {
        conn.execute_batch(
            "PRAGMA journal_mode = WAL;
             PRAGMA synchronous = NORMAL;
             PRAGMA temp_store = MEMORY;
             PRAGMA foreign_keys = ON;
             PRAGMA busy_timeout = 5000;",
        )
        .map_err(|e| format!("sqlite pragmas: {e}"))?;
        conn.execute_batch(SCHEMA_SQL)
            .map_err(|e| format!("sqlite schema: {e}"))?;
        let user_version: i64 = conn
            .pragma_query_value(None, "user_version", |r| r.get(0))
            .unwrap_or(0);
        if user_version < 1 {
            // Idempotent migrations for pre-existing DBs
            let _ = conn.execute("ALTER TABLE players ADD COLUMN sync_code TEXT", []);
            let _ = conn.execute("ALTER TABLE player_cats ADD COLUMN hat_id TEXT", []);
            let _ = conn.execute("ALTER TABLE player_cats ADD COLUMN necklace_id TEXT", []);
            let _ = conn.execute("ALTER TABLE run_history ADD COLUMN mode TEXT", []);
            // Migrate renamed sky-blue legendary cat id 'capu' -> 'sora' cleanly for existing DBs
            let _ = conn.execute("UPDATE players SET active_cat_id = 'sora' WHERE active_cat_id = 'capu'", []);
            let _ = conn.execute("UPDATE player_cats SET cat_id = 'sora' WHERE cat_id = 'capu'", []);
            let _ = conn.execute("UPDATE run_history SET cat_id = 'sora' WHERE cat_id = 'capu'", []);
            backfill_legacy_point_spends(conn);
            conn.pragma_update(None, "user_version", 1)
                .map_err(|e| format!("sqlite user_version: {e}"))?;
        }
        if user_version < 2 {
            let _ = conn.execute("ALTER TABLE players ADD COLUMN active_badge_id TEXT", []);
            conn.pragma_update(None, "user_version", 2)
                .map_err(|e| format!("sqlite user_version: {e}"))?;
        }
        if user_version < 3 {
            let _ = conn.execute("ALTER TABLE paw_mail ADD COLUMN deleted_by_sender INTEGER NOT NULL DEFAULT 0", []);
            let _ = conn.execute("ALTER TABLE paw_mail ADD COLUMN deleted_by_recipient INTEGER NOT NULL DEFAULT 0", []);
            let _ = conn.execute("ALTER TABLE players ADD COLUMN auth_epoch INTEGER NOT NULL DEFAULT 0", []);
            let _ = conn.execute("DROP INDEX IF EXISTS idx_point_spends_player", []);
            let _ = conn.execute("CREATE INDEX IF NOT EXISTS idx_point_spends_player_amt ON point_spends (player_id, amount)", []);
            let _ = conn.execute("CREATE INDEX IF NOT EXISTS idx_run_history_player_cat ON run_history (player_id, cat_id)", []);
            let _ = conn.execute("CREATE INDEX IF NOT EXISTS idx_sessions_created_at ON sessions (created_at)", []);
            let _ = conn.execute(
                "CREATE INDEX IF NOT EXISTS idx_paw_mail_unread ON paw_mail (recipient_id, expires_at) WHERE read_at IS NULL AND deleted_by_recipient = 0",
                [],
            );
            let _ = conn.execute("CREATE INDEX IF NOT EXISTS idx_point_gift_ledger_day ON point_gift_ledger (utc_day)", []);
            conn.pragma_update(None, "user_version", 3)
                .map_err(|e| format!("sqlite user_version: {e}"))?;
        }
        if user_version < 4 {
            // Purge plaintext sync codes (only sync_hash is retained) and add FK + covering leaderboard indexes.
            let _ = conn.execute("UPDATE players SET sync_code = NULL WHERE sync_code IS NOT NULL", []);
            let _ = conn.execute("CREATE INDEX IF NOT EXISTS idx_sessions_player ON sessions (player_id)", []);
            let _ = conn.execute("CREATE INDEX IF NOT EXISTS idx_friendships_requester ON friendships (requester_id)", []);
            let _ = conn.execute(
                "CREATE INDEX IF NOT EXISTS idx_point_gift_ledger_recipient ON point_gift_ledger (recipient_id, utc_day)",
                [],
            );
            let _ = conn.execute("DROP INDEX IF EXISTS idx_run_history_time", []);
            let _ = conn.execute(
                "CREATE INDEX IF NOT EXISTS idx_run_history_time ON run_history (created_at DESC, player_id, net_wpm DESC) WHERE net_wpm > 0 AND accuracy >= 50.0",
                [],
            );
            let _ = conn.execute(
                "CREATE INDEX IF NOT EXISTS idx_run_history_wpm ON run_history (player_id, net_wpm DESC, accuracy DESC, created_at ASC, id ASC) WHERE net_wpm > 0 AND accuracy >= 50.0",
                [],
            );
            let _ = conn.execute("DROP INDEX IF EXISTS idx_run_history_player_cat", []);
            let _ = conn.execute(
                "CREATE INDEX IF NOT EXISTS idx_run_history_player_cat ON run_history (player_id, cat_id) WHERE net_wpm > 0 AND accuracy >= 50.0",
                [],
            );
            let _ = conn.execute("DROP INDEX IF EXISTS idx_point_spends_time", []);
            let _ = conn.execute(
                "CREATE INDEX IF NOT EXISTS idx_point_spends_time ON point_spends (created_at DESC, player_id, amount)",
                [],
            );
            conn.pragma_update(None, "user_version", 4)
                .map_err(|e| format!("sqlite user_version: {e}"))?;
        }
        if user_version < 5 {
            let _ = conn.execute(
                "CREATE INDEX IF NOT EXISTS idx_run_history_souls_like ON run_history (player_id, duration_secs DESC, net_wpm DESC, created_at ASC, id ASC) WHERE mode = 'souls_like' AND duration_secs >= 15",
                [],
            );
            conn.pragma_update(None, "user_version", 5)
                .map_err(|e| format!("sqlite user_version: {e}"))?;
        }
        if user_version < 6 {
            let _ = conn.execute("ALTER TABLE player_cats ADD COLUMN aura_mode TEXT", []);
            conn.pragma_update(None, "user_version", 6)
                .map_err(|e| format!("sqlite user_version: {e}"))?;
        }
        if user_version < 7 {
            conn.execute(
                "CREATE TABLE IF NOT EXISTS player_mastery (
                    player_id  TEXT PRIMARY KEY REFERENCES players(id) ON DELETE CASCADE,
                    pairs_json TEXT NOT NULL DEFAULT '{}',
                    updated_at INTEGER NOT NULL
                )",
                [],
            )
            .map_err(|e| format!("sqlite player_mastery: {e}"))?;
            conn.pragma_update(None, "user_version", 7)
                .map_err(|e| format!("sqlite user_version: {e}"))?;
        }
        if user_version < 8 {
            let _ = conn.execute(
                "ALTER TABLE players ADD COLUMN onboarding_seen TEXT NOT NULL DEFAULT '[]'",
                [],
            );
            conn.pragma_update(None, "user_version", 8)
                .map_err(|e| format!("sqlite user_version: {e}"))?;
        }
        Ok(())
    }

    pub fn merge_pair_stats(&self, player_id: &str, delta: &PairStatsMap) -> Result<(), &'static str> {
        let clean = sanitize_pair_stats(delta, MAX_PAIR_RUN_ATTEMPTS);
        if clean.is_empty() {
            return Ok(());
        }
        let now = unix_secs_now();
        let mut conn = self.lock_write();
        let tx = conn
            .transaction_with_behavior(TransactionBehavior::Immediate)
            .map_err(|_| "db transaction failed")?;

        let existing_json: Option<String> = tx
            .query_row(
                "SELECT pairs_json FROM player_mastery WHERE player_id = ?1",
                params![player_id],
                |r| r.get(0),
            )
            .optional()
            .map_err(|_| "db query failed")?;
        let mut map: PairStatsMap = existing_json
            .as_deref()
            .and_then(|s| serde_json::from_str::<PairStatsMap>(s).ok())
            .unwrap_or_default();

        for (pair, [dh, dm, dms]) in clean {
            let entry = map.entry(pair).or_insert([0, 0, 0]);
            let hits = entry[0].saturating_add(dh);
            let misses = entry[1].saturating_add(dm);
            let total_ms = entry[2].saturating_add(dms);
            *entry = decay_pair_entry(hits, misses, total_ms);
        }
        prune_pair_map(&mut map);

        let serialized = serde_json::to_string(&map).map_err(|_| "mastery serialize failed")?;
        tx.execute(
            "INSERT INTO player_mastery (player_id, pairs_json, updated_at)
             VALUES (?1, ?2, ?3)
             ON CONFLICT(player_id) DO UPDATE SET pairs_json = excluded.pairs_json, updated_at = excluded.updated_at",
            params![player_id, serialized, now],
        )
        .map_err(|_| "failed to save mastery")?;
        tx.commit().map_err(|_| "db commit failed")?;
        Ok(())
    }

    pub fn get_mastery(&self, player_id: &str) -> Result<MasteryPayload, &'static str> {
        let conn = self.lock_read();
        let raw_json: Option<String> = conn
            .query_row(
                "SELECT pairs_json FROM player_mastery WHERE player_id = ?1",
                params![player_id],
                |r| r.get(0),
            )
            .optional()
            .map_err(|_| "db query failed")?;
        let Some(raw) = raw_json else {
            return Ok(empty_mastery_payload());
        };
        let map: PairStatsMap = serde_json::from_str(&raw).unwrap_or_default();
        if map.is_empty() {
            return Ok(empty_mastery_payload());
        }

        let mut eligible_avgs: Vec<u32> = map
            .values()
            .filter_map(|&[hits, misses, total_ms]| {
                if hits.saturating_add(misses) >= PAIR_MIN_ATTEMPTS && hits > 0 {
                    Some((f64::from(total_ms) / f64::from(hits)).round() as u32)
                } else {
                    None
                }
            })
            .collect();
        eligible_avgs.sort_unstable();
        let median_ms = if eligible_avgs.is_empty() {
            0
        } else {
            eligible_avgs[eligible_avgs.len() / 2]
        };

        let mut total_attempts: u64 = 0;
        let mut rows: Vec<MasteryPairRow> = Vec::with_capacity(map.len());
        for (pair, [hits, misses, total_ms]) in map {
            let attempts = hits.saturating_add(misses);
            if attempts == 0 || !crate::words::is_valid_pair(&pair) {
                continue;
            }
            total_attempts += u64::from(attempts);
            let accuracy = ((f64::from(hits) / f64::from(attempts)) * 1000.0).round() / 10.0;
            let avg_ms = if hits > 0 {
                (f64::from(total_ms) / f64::from(hits)).round() as u32
            } else {
                0
            };
            let error_rate = f64::from(misses) / f64::from(attempts);
            let slow_ratio = if median_ms > 0 && avg_ms > 0 {
                ((f64::from(avg_ms) / f64::from(median_ms)) - 1.0).clamp(0.0, 1.5)
            } else {
                0.0
            };
            let weakness = ((error_rate * 2.5 + slow_ratio * 0.6) * 1000.0).round() / 1000.0;
            let band = if attempts < PAIR_MIN_ATTEMPTS {
                "untested"
            } else if error_rate >= 0.10 || weakness >= 0.45 {
                "weak"
            } else if error_rate >= 0.04 || weakness >= 0.22 {
                "watch"
            } else {
                "strong"
            };
            rows.push(MasteryPairRow {
                pair,
                hits,
                misses,
                accuracy,
                avg_ms,
                weakness,
                band,
            });
        }

        rows.sort_by(|a, b| {
            let ea = a.band != "untested";
            let eb = b.band != "untested";
            eb.cmp(&ea)
                .then_with(|| {
                    if ea {
                        b.weakness.total_cmp(&a.weakness)
                    } else {
                        std::cmp::Ordering::Equal
                    }
                })
                .then_with(|| (b.hits + b.misses).cmp(&(a.hits + a.misses)))
                .then_with(|| a.pair.cmp(&b.pair))
        });

        let tracked_pairs = rows.iter().filter(|r| r.band != "untested").count();
        let top_weak = rows
            .iter()
            .filter(|r| r.band != "untested")
            .take(8)
            .cloned()
            .collect();

        Ok(MasteryPayload {
            total_attempts,
            tracked_pairs,
            median_ms,
            pairs: rows,
            top_weak,
        })
    }

    pub fn reset_mastery(&self, player_id: &str) -> Result<(), &'static str> {
        let conn = self.lock_write();
        conn.execute(
            "DELETE FROM player_mastery WHERE player_id = ?1",
            params![player_id],
        )
        .map_err(|_| "failed to reset mastery")?;
        Ok(())
    }

    pub fn pick_auto_train_pairs(&self, player_id: &str, limit: usize) -> (Vec<String>, bool) {
        if let Ok(m) = self.get_mastery(player_id) {
            if m.tracked_pairs >= 5 && !m.top_weak.is_empty() {
                let pairs = m
                    .top_weak
                    .into_iter()
                    .take(limit.max(1))
                    .map(|r| r.pair)
                    .collect();
                return (pairs, false);
            }
        }
        (
            crate::words::CALIBRATION_PAIRS
                .iter()
                .map(|s| (*s).to_string())
                .collect(),
            true,
        )
    }

    pub fn checkpoint_wal(&self) {
        let conn = self.lock_write();
        let _ = conn.execute_batch("PRAGMA wal_checkpoint(TRUNCATE);");
    }

    pub fn resolve_session(&self, raw_token: &str) -> Option<String> {
        self.resolve_session_at(raw_token, unix_secs_now())
    }

    pub(crate) fn resolve_session_at(&self, raw_token: &str, now: i64) -> Option<String> {
        let hash = sha256_hex(raw_token);
        let min_created = now.saturating_sub(SESSION_TTL_SECS);
        let conn = self.lock_read();
        conn.query_row(
            "SELECT player_id FROM sessions WHERE token_hash = ?1 AND created_at >= ?2",
            params![hash, min_created],
            |row| row.get(0),
        )
        .optional()
        .ok()
        .flatten()
    }

    pub fn purge_expired_sessions_and_guests(&self, now: i64) -> (usize, usize) {
        let session_cutoff = now.saturating_sub(SESSION_TTL_SECS);
        let guest_cutoff = now.saturating_sub(GUEST_GC_AGE_SECS);
        let conn = self.lock_write();
        let expired_sessions = conn
            .execute(
                "DELETE FROM sessions WHERE created_at < ?1",
                params![session_cutoff],
            )
            .unwrap_or(0);
        let abandoned_guests = conn
            .execute(
                "DELETE FROM players
                 WHERE sync_hash IS NULL
                   AND total_runs = 0
                   AND created_at < ?1
                   AND NOT EXISTS (SELECT 1 FROM sessions s WHERE s.player_id = players.id)",
                params![guest_cutoff],
            )
            .unwrap_or(0);
        (expired_sessions, abandoned_guests)
    }

    pub fn delete_session(&self, raw_token: &str) {
        let hash = sha256_hex(raw_token);
        let conn = self.lock_write();
        let _ = conn.execute("DELETE FROM sessions WHERE token_hash = ?1", params![hash]);
    }

    #[cfg(test)]
    pub fn session_count(&self, player_id: &str) -> u32 {
        let conn = self.lock_read();
        conn.query_row(
            "SELECT COUNT(*) FROM sessions WHERE player_id = ?1",
            params![player_id],
            |r| r.get(0),
        )
        .unwrap_or(0)
    }

    #[cfg(test)]
    pub fn player_count(&self) -> u32 {
        let conn = self.lock_read();
        conn.query_row("SELECT COUNT(*) FROM players", [], |r| r.get(0))
            .unwrap_or(0)
    }

    pub fn create_guest(&self) -> Result<(String, String), &'static str> {
        let player_id = gen_hex_token(16);
        let raw_token = gen_hex_token(32);
        let token_hash = sha256_hex(&raw_token);
        let now = unix_secs_now();
        let nick = format!("Guest-Neko-{}", rand::thread_rng().gen_range(1000..10000));

        let mut conn = self.lock_write();
        let tx = conn
            .transaction_with_behavior(TransactionBehavior::Immediate)
            .map_err(|_| "db transaction failed")?;

        tx.execute(
            "INSERT INTO players (id, nickname, active_cat_id, points, house_tier, wall_theme, floor_theme, created_at)
             VALUES (?1, ?2, 'mochi', 150, 0, 'cream', 'oak', ?3)",
            params![player_id, nick, now],
        )
        .map_err(|_| "failed to create player")?;

        tx.execute(
            "INSERT INTO sessions (token_hash, player_id, created_at) VALUES (?1, ?2, ?3)",
            params![token_hash, player_id, now],
        )
        .map_err(|_| "failed to create session")?;

        tx.execute(
            "INSERT INTO player_cats (player_id, cat_id, count, in_house, discovered_at)
             VALUES (?1, 'mochi', 1, 1, ?2)",
            params![player_id, now],
        )
        .map_err(|_| "failed to seed starter cat")?;

        for item in ["wall:cream", "floor:oak", "cushion", "bowl"] {
            tx.execute(
                "INSERT INTO player_decor (player_id, item_id, owned_count) VALUES (?1, ?2, 1)",
                params![player_id, item],
            )
            .map_err(|_| "failed to seed starter decor")?;
        }

        tx.execute(
            "INSERT INTO house_placements (player_id, item_id, zone, gx, gy) VALUES (?1, 'cushion', 'floor', 1, 1)",
            params![player_id],
        )
        .map_err(|_| "failed to seed placement")?;
        tx.execute(
            "INSERT INTO house_placements (player_id, item_id, zone, gx, gy) VALUES (?1, 'bowl', 'floor', 4, 2)",
            params![player_id],
        )
        .map_err(|_| "failed to seed placement")?;

        tx.commit().map_err(|_| "db commit failed")?;
        Ok((player_id, raw_token))
    }

    pub fn owns_cat(&self, player_id: &str, cat_id: &str) -> bool {
        let conn = self.lock_read();
        conn.query_row(
            "SELECT 1 FROM player_cats WHERE player_id = ?1 AND cat_id = ?2",
            params![player_id, cat_id],
            |_| Ok(true),
        )
        .optional()
        .ok()
        .flatten()
        .unwrap_or(false)
    }

    pub fn get_cat_outfit(&self, player_id: &str, cat_id: &str) -> (Option<String>, Option<String>) {
        let conn = self.lock_read();
        conn.query_row(
            "SELECT hat_id, necklace_id FROM player_cats WHERE player_id = ?1 AND cat_id = ?2",
            params![player_id, cat_id],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .optional()
        .ok()
        .flatten()
        .unwrap_or((None, None))
    }

    pub fn get_active_badge(&self, player_id: &str) -> Option<String> {
        let conn = self.lock_read();
        conn.query_row(
            "SELECT active_badge_id FROM players WHERE id = ?1",
            params![player_id],
            |r| r.get::<_, Option<String>>(0),
        )
        .optional()
        .ok()
        .flatten()
        .flatten()
    }

    pub fn get_profile(&self, player_id: &str, today_days: i64) -> Result<ProfilePayload, &'static str> {
        let conn = self.lock_read();
        let today = format_utc_date(today_days);
        let yesterday = format_utc_date(today_days - 1);

        struct PlayerRow {
            nickname: String,
            active_cat_id: String,
            active_badge_id: Option<String>,
            points: u32,
            house_tier: u8,
            wall_theme: String,
            floor_theme: String,
            stored_streak: u32,
            best_streak: u32,
            last_daily_date: Option<String>,
            total_runs: u32,
            best_wpm: u32,
            has_sync: bool,
            onboarding_seen_raw: String,
        }

        let row = conn
            .query_row(
                "SELECT nickname, active_cat_id, active_badge_id, points, house_tier, wall_theme, floor_theme,
                        streak_days, best_streak, last_daily_date, total_runs, best_wpm,
                        sync_hash IS NOT NULL, onboarding_seen
                 FROM players WHERE id = ?1",
                params![player_id],
                |r| {
                    Ok(PlayerRow {
                        nickname: r.get(0)?,
                        active_cat_id: r.get(1)?,
                        active_badge_id: r.get(2)?,
                        points: r.get(3)?,
                        house_tier: r.get(4)?,
                        wall_theme: r.get(5)?,
                        floor_theme: r.get(6)?,
                        stored_streak: r.get(7)?,
                        best_streak: r.get(8)?,
                        last_daily_date: r.get(9)?,
                        total_runs: r.get(10)?,
                        best_wpm: r.get(11)?,
                        has_sync: r.get::<_, i64>(12)? != 0,
                        onboarding_seen_raw: r.get(13)?,
                    })
                },
            )
            .map_err(|_| "player not found")?;

        let daily_claimed_today = row.last_daily_date.as_deref() == Some(today.as_str());
        let streak_days = match row.last_daily_date.as_deref() {
            Some(d) if d == today || d == yesterday => row.stored_streak,
            _ => 0,
        };

        let mut cats_stmt = conn
            .prepare("SELECT cat_id, count, in_house, hat_id, necklace_id, aura_mode FROM player_cats WHERE player_id = ?1 ORDER BY discovered_at ASC")
            .map_err(|_| "db query failed")?;
        let run_counts = cat_run_counts(&conn, player_id);
        let cats: Vec<OwnedCat> = cats_stmt
            .query_map(params![player_id], |r| {
                let cat_id: String = r.get(0)?;
                let runs = run_counts.get(&cat_id).copied().unwrap_or(0);
                Ok(OwnedCat {
                    cat_id,
                    count: r.get(1)?,
                    in_house: r.get::<_, i64>(2)? != 0,
                    hat_id: r.get(3)?,
                    necklace_id: r.get(4)?,
                    aura_mode: r.get(5)?,
                    runs,
                    friendship_bonus_pct: runs / FRIENDSHIP_RUNS_PER_PCT,
                })
            })
            .map_err(|_| "db query failed")?
            .filter_map(Result::ok)
            .collect();

        let mut acc_stmt = conn
            .prepare("SELECT accessory_id FROM player_accessories WHERE player_id = ?1 ORDER BY purchased_at ASC")
            .map_err(|_| "db query failed")?;
        let owned_accessories: Vec<String> = acc_stmt
            .query_map(params![player_id], |r| r.get(0))
            .map_err(|_| "db query failed")?
            .filter_map(Result::ok)
            .collect();

        let mut story_stmt = conn
            .prepare("SELECT chapter_id, best_stars, best_wpm FROM player_story WHERE player_id = ?1 ORDER BY chapter_id ASC")
            .map_err(|_| "db query failed")?;
        let story_progress: Vec<StoryProgressRow> = story_stmt
            .query_map(params![player_id], |r| {
                Ok(StoryProgressRow {
                    chapter_id: r.get(0)?,
                    best_stars: r.get(1)?,
                    best_wpm: r.get(2)?,
                })
            })
            .map_err(|_| "db query failed")?
            .filter_map(Result::ok)
            .collect();

        let house_bonus_pct = compute_house_bonus_pct(&cats, row.house_tier);

        let mut decor_stmt = conn
            .prepare("SELECT item_id, owned_count FROM player_decor WHERE player_id = ?1")
            .map_err(|_| "db query failed")?;
        let mut owned_decor = HashMap::new();
        let mut owned_walls = Vec::new();
        let mut owned_floors = Vec::new();
        let rows = decor_stmt
            .query_map(params![player_id], |r| {
                Ok((r.get::<_, String>(0)?, r.get::<_, u32>(1)?))
            })
            .map_err(|_| "db query failed")?;
        for row in rows.flatten() {
            if let Some(wall) = row.0.strip_prefix("wall:") {
                owned_walls.push(wall.to_string());
            } else if let Some(floor) = row.0.strip_prefix("floor:") {
                owned_floors.push(floor.to_string());
            } else {
                owned_decor.insert(row.0, row.1);
            }
        }

        let mut place_stmt = conn
            .prepare("SELECT item_id, zone, gx, gy FROM house_placements WHERE player_id = ?1 ORDER BY id ASC")
            .map_err(|_| "db query failed")?;
        let placements: Vec<Placement> = place_stmt
            .query_map(params![player_id], |r| {
                Ok(Placement {
                    item_id: r.get(0)?,
                    zone: r.get(1)?,
                    gx: r.get(2)?,
                    gy: r.get(3)?,
                })
            })
            .map_err(|_| "db query failed")?
            .filter_map(Result::ok)
            .collect();

        let total_spent: u64 = conn
            .query_row(
                "SELECT COALESCE(SUM(amount), 0) FROM point_spends WHERE player_id = ?1",
                params![player_id],
                |r| r.get(0),
            )
            .map_err(|_| "db query failed")?;
        let badges = compute_badges(
            row.house_tier,
            cats.iter().map(|c| c.cat_id.as_str()),
            owned_accessories.iter().map(String::as_str),
            owned_walls.iter().map(String::as_str),
            owned_floors.iter().map(String::as_str),
            owned_decor.iter().filter(|&(_, &cnt)| cnt >= 1).map(|(k, _)| k.as_str()),
            total_spent,
        );
        let social_unread = if row.has_sync {
            crate::social::count_social_unread_on_conn(&conn, player_id, unix_secs_now())
        } else {
            0
        };
        let pending_special_events =
            pending_special_events_on_conn(&conn, player_id, row.has_sync, &special_event_today());

        Ok(ProfilePayload {
            player_id: player_id.to_string(),
            nickname: row.nickname,
            active_cat_id: row.active_cat_id,
            active_badge_id: row.active_badge_id,
            badges,
            points: row.points,
            house_tier: row.house_tier,
            wall_theme: row.wall_theme,
            floor_theme: row.floor_theme,
            streak_days,
            best_streak: row.best_streak,
            daily_claimed_today,
            house_bonus_pct,
            total_runs: row.total_runs,
            best_wpm: row.best_wpm,
            is_synced: row.has_sync,
            cats,
            owned_accessories,
            story_progress,
            owned_decor,
            owned_walls,
            owned_floors,
            placements,
            social_unread,
            pending_special_events,
            onboarding_seen: parse_onboarding_seen_json(&row.onboarding_seen_raw),
        })
    }

    pub fn claim_special_event(
        &self,
        player_id: &str,
        event_id: &str,
    ) -> Result<&'static catalog::SpecialEventDef, SpecialClaimErr> {
        self.claim_special_event_on_date(player_id, event_id, &special_event_today())
    }

    pub fn claim_special_event_on_date(
        &self,
        player_id: &str,
        event_id: &str,
        today_sgt: &str,
    ) -> Result<&'static catalog::SpecialEventDef, SpecialClaimErr> {
        let ev = catalog::find_special_event(event_id).ok_or(SpecialClaimErr::NotFound)?;
        if !catalog::is_special_event_active(ev, today_sgt) {
            return Err(SpecialClaimErr::NotActive);
        }

        let mut conn = self.lock_write();
        let tx = conn
            .transaction_with_behavior(TransactionBehavior::Immediate)
            .map_err(|_| SpecialClaimErr::Db)?;

        let (is_synced, points): (bool, u32) = tx
            .query_row(
                "SELECT sync_hash IS NOT NULL, points FROM players WHERE id = ?1",
                params![player_id],
                |r| Ok((r.get::<_, i64>(0)? != 0, r.get(1)?)),
            )
            .optional()
            .map_err(|_| SpecialClaimErr::Db)?
            .ok_or(SpecialClaimErr::NotFound)?;

        if ev.synced_only && !is_synced {
            return Err(SpecialClaimErr::SyncRequired);
        }

        let inserted = tx
            .execute(
                "INSERT OR IGNORE INTO special_event_claims (player_id, event_id, claimed_at) VALUES (?1, ?2, ?3)",
                params![player_id, ev.id, unix_secs_now()],
            )
            .map_err(|_| SpecialClaimErr::Db)?;
        if inserted == 0 {
            return Err(SpecialClaimErr::AlreadyClaimed);
        }

        match ev.reward {
            catalog::SpecialReward::Decor { item_id, count } => {
                tx.execute(
                    "INSERT INTO player_decor (player_id, item_id, owned_count) VALUES (?1, ?2, ?3)
                     ON CONFLICT(player_id, item_id) DO UPDATE SET owned_count = owned_count + excluded.owned_count",
                    params![player_id, item_id, count.max(1)],
                )
                .map_err(|_| SpecialClaimErr::Db)?;
            }
            catalog::SpecialReward::Points { amount } => {
                tx.execute(
                    "UPDATE players SET points = ?1 WHERE id = ?2",
                    params![points.saturating_add(amount), player_id],
                )
                .map_err(|_| SpecialClaimErr::Db)?;
            }
        }

        tx.commit().map_err(|_| SpecialClaimErr::Db)?;
        Ok(ev)
    }

    #[cfg(test)]
    pub fn update_profile(
        &self,
        player_id: &str,
        nickname: Option<&str>,
        active_cat_id: Option<&str>,
    ) -> Result<(), &'static str> {
        self.update_profile_with_badge(player_id, nickname, active_cat_id, None)
    }

    #[cfg(test)]
    pub fn update_profile_with_badge(
        &self,
        player_id: &str,
        nickname: Option<&str>,
        active_cat_id: Option<&str>,
        active_badge_id: Option<Option<&str>>,
    ) -> Result<(), &'static str> {
        self.update_profile_full(player_id, nickname, active_cat_id, active_badge_id, None, false)
    }

    pub fn update_profile_full(
        &self,
        player_id: &str,
        nickname: Option<&str>,
        active_cat_id: Option<&str>,
        active_badge_id: Option<Option<&str>>,
        onboarding_seen_add: Option<&[String]>,
        onboarding_reset: bool,
    ) -> Result<(), &'static str> {
        let mut conn = self.lock_write();
        let tx = conn
            .transaction_with_behavior(TransactionBehavior::Immediate)
            .map_err(|_| "db transaction failed")?;

        if let Some(cat_id) = active_cat_id {
            let owned: Option<i64> = tx
                .query_row(
                    "SELECT 1 FROM player_cats WHERE player_id = ?1 AND cat_id = ?2",
                    params![player_id, cat_id],
                    |r| r.get(0),
                )
                .optional()
                .map_err(|_| "db query failed")?;
            if owned.is_none() {
                return Err("cat not owned");
            }
            tx.execute(
                "UPDATE players SET active_cat_id = ?1 WHERE id = ?2",
                params![cat_id, player_id],
            )
            .map_err(|_| "db update failed")?;
        }

        if let Some(raw_nick) = nickname {
            let clean = sanitize_nickname(raw_nick);
            tx.execute(
                "UPDATE players SET nickname = ?1 WHERE id = ?2",
                params![clean, player_id],
            )
            .map_err(|_| "db update failed")?;
        }

        if let Some(badge_opt) = active_badge_id {
            if let Some(badge_id) = badge_opt {
                if catalog::find_badge(badge_id).is_none() {
                    return Err("unknown badge");
                }
                let unlocked = compute_badges_in_conn(&tx, player_id)?
                    .iter()
                    .any(|b| b.id == badge_id && b.unlocked);
                if !unlocked {
                    return Err("badge not unlocked");
                }
            }
            tx.execute(
                "UPDATE players SET active_badge_id = ?1 WHERE id = ?2",
                params![badge_opt, player_id],
            )
            .map_err(|_| "db update failed")?;
        }

        if onboarding_reset || onboarding_seen_add.is_some() {
            let mut merged: Vec<String> = if onboarding_reset {
                Vec::new()
            } else {
                let raw: String = tx
                    .query_row(
                        "SELECT onboarding_seen FROM players WHERE id = ?1",
                        params![player_id],
                        |r| r.get(0),
                    )
                    .map_err(|_| "player not found")?;
                parse_onboarding_seen_json(&raw)
            };
            if let Some(add_ids) = onboarding_seen_add {
                merged.extend(add_ids.iter().cloned());
                merged = sanitize_onboarding_seen(&merged);
            }
            let encoded = serde_json::to_string(&merged).unwrap_or_else(|_| "[]".to_string());
            tx.execute(
                "UPDATE players SET onboarding_seen = ?1 WHERE id = ?2",
                params![encoded, player_id],
            )
            .map_err(|_| "db update failed")?;
        }

        tx.commit().map_err(|_| "db commit failed")?;
        if nickname.is_some() || active_badge_id.is_some() {
            self.invalidate_event_claims_cache();
        }
        if nickname.is_some() || active_cat_id.is_some() || active_badge_id.is_some() {
            self.invalidate_leaderboard_cache_for_player(player_id);
        }
        Ok(())
    }

    pub fn generate_sync_code(
        &self,
        player_id: &str,
        keep_token: Option<&str>,
    ) -> Result<String, &'static str> {
        let code = gen_sync_code();
        let hash = sha256_hex(&code);
        let mut conn = self.lock_write();
        let tx = conn
            .transaction_with_behavior(TransactionBehavior::Immediate)
            .map_err(|_| "db transaction failed")?;
        tx.execute(
            "UPDATE players SET sync_hash = ?1, sync_code = NULL, auth_epoch = auth_epoch + 1 WHERE id = ?2",
            params![hash, player_id],
        )
        .map_err(|_| "failed to save sync code")?;
        if let Some(tok) = keep_token {
            let keep_hash = sha256_hex(tok);
            tx.execute(
                "DELETE FROM sessions WHERE player_id = ?1 AND token_hash != ?2",
                params![player_id, keep_hash],
            )
            .map_err(|_| "failed to revoke other sessions")?;
        } else {
            tx.execute(
                "DELETE FROM sessions WHERE player_id = ?1",
                params![player_id],
            )
            .map_err(|_| "failed to revoke sessions")?;
        }
        tx.commit().map_err(|_| "db commit failed")?;
        Ok(code)
    }

    pub fn link_sync_code(
        &self,
        raw_code: &str,
        replace_token: Option<&str>,
    ) -> Result<(String, String), &'static str> {
        let norm = raw_code.trim().to_ascii_uppercase();
        if norm.len() < 8 {
            return Err("invalid sync code");
        }
        let hash = sha256_hex(&norm);
        let new_token = gen_hex_token(32);
        let token_hash = sha256_hex(&new_token);
        let now = unix_secs_now();

        let mut conn = self.lock_write();
        let tx = conn
            .transaction_with_behavior(TransactionBehavior::Immediate)
            .map_err(|_| "db transaction failed")?;

        let player_id: String = tx
            .query_row(
                "SELECT id FROM players WHERE sync_hash = ?1",
                params![hash],
                |r| r.get(0),
            )
            .optional()
            .map_err(|_| "db query failed")?
            .ok_or("invalid sync code")?;

        if let Some(old_tok) = replace_token {
            let old_hash = sha256_hex(old_tok);
            let _ = tx.execute("DELETE FROM sessions WHERE token_hash = ?1", params![old_hash]);
        }

        tx.execute(
            "INSERT INTO sessions (token_hash, player_id, created_at) VALUES (?1, ?2, ?3)",
            params![token_hash, player_id, now],
        )
        .map_err(|_| "failed to create linked session")?;

        tx.commit().map_err(|_| "db commit failed")?;
        Ok((player_id, new_token))
    }

    pub fn credit_run_reward(
        &self,
        player_id: &str,
        base_points: u32,
        log: RunLogInput<'_>,
        today_days: i64,
    ) -> Result<RewardOutcome, &'static str> {
        self.credit_run_reward_ex(player_id, base_points, log, today_days, true)
    }

    pub fn credit_run_reward_ex(
        &self,
        player_id: &str,
        base_points: u32,
        log: RunLogInput<'_>,
        today_days: i64,
        record_in_history: bool,
    ) -> Result<RewardOutcome, &'static str> {
        let today = format_utc_date(today_days);
        let yesterday = format_utc_date(today_days - 1);
        let now_secs = unix_secs_now();

        let mut conn = self.lock_write();
        let tx = conn
            .transaction_with_behavior(TransactionBehavior::Immediate)
            .map_err(|_| "db transaction failed")?;
        let outcome = credit_run_reward_in_tx(
            &tx,
            player_id,
            base_points,
            log,
            &today,
            &yesterday,
            now_secs,
            record_in_history,
        )?;
        tx.commit().map_err(|_| "db commit failed")?;
        Ok(outcome)
    }

    pub fn credit_battle_rewards(
        &self,
        batch: &[BattleRewardInput],
        today_days: i64,
    ) -> Vec<Option<RewardOutcome>> {
        if batch.is_empty() {
            return Vec::new();
        }
        let today = format_utc_date(today_days);
        let yesterday = format_utc_date(today_days - 1);
        let now_secs = unix_secs_now();

        let mut conn = self.lock_write();
        let Ok(tx) = conn.transaction_with_behavior(TransactionBehavior::Immediate) else {
            return vec![None; batch.len()];
        };
        let mut outcomes = Vec::with_capacity(batch.len());
        for item in batch {
            let log = RunLogInput {
                source: item.source,
                mode: item.mode,
                duration_secs: item.duration_secs,
                net_wpm: item.net_wpm,
                raw_wpm: item.raw_wpm,
                accuracy: item.accuracy,
                laps: item.laps,
                cat_id: item.cat_id.as_deref(),
            };
            outcomes.push(
                credit_run_reward_in_tx(
                    &tx,
                    &item.player_id,
                    item.base_points,
                    log,
                    &today,
                    &yesterday,
                    now_secs,
                    true,
                )
                .ok(),
            );
        }
        if tx.commit().is_err() {
            return vec![None; batch.len()];
        }
        outcomes
    }

    pub fn get_stats(
        &self,
        player_id: &str,
        duration_filter: Option<u16>,
        source_filter: Option<&str>,
    ) -> Result<StatsPayload, &'static str> {
        let conn = self.lock_read();
        let dur_param: i64 = duration_filter.map(i64::from).unwrap_or(0);
        let src_param: &str = source_filter.unwrap_or("");

        let (total_runs, best_wpm, avg_wpm, avg_accuracy): (u32, u32, f64, f64) = conn
            .query_row(
                "SELECT COUNT(*), COALESCE(MAX(net_wpm), 0), COALESCE(AVG(net_wpm), 0.0), COALESCE(AVG(accuracy), 0.0)
                 FROM run_history
                 WHERE player_id = ?1
                   AND (?2 = 0 OR (duration_secs = ?2 AND COALESCE(mode, '') != 'souls_like'))
                   AND (?3 = '' OR source = ?3)",
                params![player_id, dur_param, src_param],
                |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)),
            )
            .map_err(|_| "stats query failed")?;

        let mut stmt = conn
            .prepare(
                "SELECT id, source, mode, duration_secs, net_wpm, raw_wpm, accuracy, laps, cat_id, points_awarded, created_at
                 FROM run_history
                 WHERE player_id = ?1
                   AND (?2 = 0 OR (duration_secs = ?2 AND COALESCE(mode, '') != 'souls_like'))
                   AND (?3 = '' OR source = ?3)
                 ORDER BY created_at DESC, id DESC
                 LIMIT 100",
            )
            .map_err(|_| "stats query failed")?;

        let runs: Vec<RunHistoryRow> = stmt
            .query_map(params![player_id, dur_param, src_param], |r| {
                Ok(RunHistoryRow {
                    id: r.get(0)?,
                    source: r.get(1)?,
                    mode: r.get(2)?,
                    duration_secs: r.get(3)?,
                    net_wpm: r.get(4)?,
                    raw_wpm: r.get(5)?,
                    accuracy: r.get(6)?,
                    laps: r.get(7)?,
                    cat_id: r.get(8)?,
                    points_awarded: r.get(9)?,
                    created_at: r.get(10)?,
                })
            })
            .map_err(|_| "stats query failed")?
            .filter_map(Result::ok)
            .collect();

        let recent_count = runs.len().min(10);
        let recent_10_avg_wpm = if recent_count == 0 {
            0.0
        } else {
            let sum: u32 = runs.iter().take(recent_count).map(|r| r.net_wpm).sum();
            ((f64::from(sum) / recent_count as f64) * 10.0).round() / 10.0
        };

        let today_days = utc_days_now();
        let since_secs = (today_days - 371).max(0) * 86_400;
        let mut day_stmt = conn
            .prepare(
                "SELECT (created_at / 86400) AS day_num, COUNT(*)
                 FROM run_history
                 WHERE player_id = ?1 AND created_at >= ?2
                 GROUP BY day_num",
            )
            .map_err(|_| "heatmap query failed")?;
        let mut daily_activity = HashMap::new();
        let day_rows = day_stmt
            .query_map(params![player_id, since_secs], |r| {
                Ok((r.get::<_, i64>(0)?, r.get::<_, u32>(1)?))
            })
            .map_err(|_| "heatmap query failed")?;
        for row in day_rows.flatten() {
            daily_activity.insert(format_utc_date(row.0), row.1);
        }

        Ok(StatsPayload {
            summary: StatsSummary {
                total_runs,
                best_wpm,
                avg_wpm: (avg_wpm * 10.0).round() / 10.0,
                avg_accuracy: (avg_accuracy * 10.0).round() / 10.0,
                recent_10_avg_wpm,
            },
            runs,
            daily_activity,
            today_utc: format_utc_date(today_days),
        })
    }

    pub fn list_events(&self, viewer_id: Option<&str>, include_is_you: bool) -> Vec<EventStatus> {
        let (gen, cached) = {
            let g = self
                .event_claims_cache
                .lock()
                .unwrap_or_else(|e| e.into_inner());
            (g.0, g.1.clone())
        };
        let claims = match cached {
            Some(c) => c,
            None => {
                let loaded = {
                    let conn = self.lock_read();
                    load_event_claims(&conn)
                };
                let mut g = self
                    .event_claims_cache
                    .lock()
                    .unwrap_or_else(|e| e.into_inner());
                if g.0 == gen {
                    g.1 = Some(loaded.clone());
                }
                loaded
            }
        };
        build_event_statuses(&claims, viewer_id, include_is_you)
    }

    #[cfg(test)]
    pub fn pull_gacha(&self, player_id: &str, count: u8) -> Result<GachaPullResponse, &'static str> {
        self.pull_gacha_with_event(player_id, count, None)
    }

    pub fn pull_gacha_with_event(
        &self,
        player_id: &str,
        count: u8,
        expected_event_id: Option<&str>,
    ) -> Result<GachaPullResponse, &'static str> {
        let mut rng = rand::thread_rng();
        self.pull_gacha_inner(player_id, count, expected_event_id, unix_secs_now(), None, &mut rng, || {})
    }

    #[allow(clippy::too_many_arguments)]
    pub(crate) fn pull_gacha_inner<R: Rng + ?Sized, F: FnOnce()>(
        &self,
        player_id: &str,
        count: u8,
        expected_event_id: Option<&str>,
        now: i64,
        rate_bps_override: Option<u32>,
        rng: &mut R,
        before_claim: F,
    ) -> Result<GachaPullResponse, &'static str> {
        let cost = match count {
            1 => GACHA_COST_SINGLE,
            5 => GACHA_COST_FIVE,
            100 => GACHA_COST_HUNDRED,
            _ => return Err("count must be 1, 5, or 100"),
        };

        // 1. Briefly read active event claim status without holding a write transaction.
        let eligible_event = if let Some(ev) = catalog::active_event() {
            let claim: Option<(String, i64)> = {
                let conn = self.lock_read();
                conn.query_row(
                    "SELECT player_id, claimed_at FROM event_claims WHERE event_id = ?1",
                    params![ev.id],
                    |r| Ok((r.get(0)?, r.get(1)?)),
                )
                .optional()
                .map_err(|_| "db query failed")?
            };
            let is_eligible = match claim {
                None => true,
                Some((winner_id, claimed_at)) => {
                    winner_id != player_id
                        && now.saturating_sub(claimed_at) <= EVENT_RACE_WINDOW_SECS
                        && expected_event_id == Some(ev.id)
                }
            };
            if is_eligible {
                let bps = rate_bps_override
                    .map(|b| b.min(10_000))
                    .unwrap_or_else(|| catalog::effective_event_rate_bps(ev));
                Some((ev, bps))
            } else {
                None
            }
        } else {
            None
        };

        // 2. Roll outside the mutex so concurrent claims can overlap naturally (and barrier-sync in tests).
        let rolled = catalog::roll_gacha_batch_with_event(count, eligible_event, rng);
        before_claim();

        // 3. Re-acquire mutex and atomically deduct points & claim event_claims via UNIQUE constraint.
        let mut conn = self.lock_write();
        let tx = conn
            .transaction_with_behavior(TransactionBehavior::Immediate)
            .map_err(|_| "db transaction failed")?;

        let points: u32 = tx
            .query_row("SELECT points FROM players WHERE id = ?1", params![player_id], |r| r.get(0))
            .map_err(|_| "player not found")?;
        if points < cost {
            return Err("not enough Neko Points");
        }

        let mut pulls = Vec::with_capacity(rolled.len());
        let mut total_refund: u32 = 0;
        let mut event_race_loss: Option<EventRaceLoss> = None;

        // Preload player's current cat counts once so a 100x pull batches non-event upserts.
        let mut owned_counts: HashMap<String, u32> = HashMap::new();
        {
            let mut stmt = tx
                .prepare("SELECT cat_id, count FROM player_cats WHERE player_id = ?1")
                .map_err(|_| "db query failed")?;
            for row in stmt
                .query_map(params![player_id], |r| {
                    Ok((r.get::<_, String>(0)?, r.get::<_, u32>(1)?))
                })
                .map_err(|_| "db query failed")?
                .flatten()
            {
                owned_counts.insert(row.0, row.1);
            }
        }
        let mut std_writes: HashMap<&'static str, (u32, bool)> = HashMap::new();

        for cat in rolled {
            if cat.rarity == Rarity::Event {
                let ev = eligible_event.expect("event rolled without eligible event").0;
                let changed = tx
                    .execute(
                        "INSERT OR IGNORE INTO event_claims (event_id, cat_id, player_id, claimed_at)
                         VALUES (?1, ?2, ?3, ?4)",
                        params![ev.id, cat.id, player_id, now],
                    )
                    .map_err(|_| "db insert failed")?;
                if changed == 1 {
                    tx.execute(
                        "INSERT INTO player_cats (player_id, cat_id, count, in_house, discovered_at)
                         VALUES (?1, ?2, 1, 0, ?3)",
                        params![player_id, cat.id, now],
                    )
                    .map_err(|_| "db insert failed")?;
                    pulls.push(GachaPullItem {
                        cat_id: cat.id,
                        name: cat.name,
                        rarity: cat.rarity,
                        is_new: true,
                        refund_points: 0,
                        event_race_lost: false,
                    });
                } else {
                    let (winner_id, winner_nickname): (String, String) = tx
                        .query_row(
                            "SELECT c.player_id, p.nickname
                             FROM event_claims c
                             JOIN players p ON p.id = c.player_id
                             WHERE c.event_id = ?1",
                            params![ev.id],
                            |r| Ok((r.get(0)?, r.get(1)?)),
                        )
                        .map_err(|_| "db query failed")?;
                    if winner_id == player_id {
                        let r = cat.rarity.dupe_refund();
                        tx.execute(
                            "UPDATE player_cats SET count = MIN(count + 1, ?3) WHERE player_id = ?1 AND cat_id = ?2",
                            params![player_id, cat.id, i64::from(u32::MAX)],
                        )
                        .map_err(|_| "db update failed")?;
                        total_refund = total_refund.saturating_add(r);
                        pulls.push(GachaPullItem {
                            cat_id: cat.id,
                            name: cat.name,
                            rarity: cat.rarity,
                            is_new: false,
                            refund_points: r,
                            event_race_lost: false,
                        });
                    } else {
                        total_refund = total_refund.saturating_add(EVENT_RACE_COMPENSATION_POINTS);
                        pulls.push(GachaPullItem {
                            cat_id: cat.id,
                            name: cat.name,
                            rarity: cat.rarity,
                            is_new: false,
                            refund_points: EVENT_RACE_COMPENSATION_POINTS,
                            event_race_lost: true,
                        });
                        event_race_loss = Some(EventRaceLoss {
                            event_id: ev.id,
                            cat_id: cat.id,
                            cat_name: cat.name,
                            winner_nickname,
                            compensation_points: EVENT_RACE_COMPENSATION_POINTS,
                        });
                    }
                }
                continue;
            }

            let (is_new, refund) = if let Some(prev) = owned_counts.get_mut(cat.id) {
                *prev = prev.saturating_add(1);
                let next = *prev;
                std_writes
                    .entry(cat.id)
                    .and_modify(|e| e.0 = next)
                    .or_insert((next, false));
                let r = cat.rarity.dupe_refund();
                total_refund = total_refund.saturating_add(r);
                (false, r)
            } else {
                owned_counts.insert(cat.id.to_string(), 1);
                std_writes.insert(cat.id, (1, true));
                (true, 0)
            };

            pulls.push(GachaPullItem {
                cat_id: cat.id,
                name: cat.name,
                rarity: cat.rarity,
                is_new,
                refund_points: refund,
                event_race_lost: false,
            });
        }

        for (cat_id, (final_count, is_insert)) in std_writes {
            if is_insert {
                tx.execute(
                    "INSERT INTO player_cats (player_id, cat_id, count, in_house, discovered_at)
                     VALUES (?1, ?2, ?3, 0, ?4)",
                    params![player_id, cat_id, final_count, now],
                )
                .map_err(|_| "db insert failed")?;
            } else {
                tx.execute(
                    "UPDATE player_cats SET count = ?1 WHERE player_id = ?2 AND cat_id = ?3",
                    params![final_count, player_id, cat_id],
                )
                .map_err(|_| "db update failed")?;
            }
        }

        let new_points = (points - cost).saturating_add(total_refund);
        tx.execute(
            "UPDATE players SET points = ?1 WHERE id = ?2",
            params![new_points, player_id],
        )
        .map_err(|_| "db update failed")?;
        tx.execute(
            "INSERT INTO point_spends (player_id, amount, reason, created_at) VALUES (?1, ?2, 'gacha', ?3)",
            params![player_id, cost, now],
        )
        .map_err(|_| "db insert spend failed")?;
        tx.commit().map_err(|_| "db commit failed")?;
        if pulls.iter().any(|p| p.rarity == Rarity::Event && p.is_new) {
            self.invalidate_event_claims_cache();
        }

        Ok(GachaPullResponse {
            pulls,
            total_points: new_points,
            total_refund,
            event_race_loss,
        })
    }

    pub fn upgrade_house(&self, player_id: &str) -> Result<(u8, u32), &'static str> {
        let mut conn = self.lock_write();
        let tx = conn
            .transaction_with_behavior(TransactionBehavior::Immediate)
            .map_err(|_| "db transaction failed")?;

        let (tier, points): (u8, u32) = tx
            .query_row(
                "SELECT house_tier, points FROM players WHERE id = ?1",
                params![player_id],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .map_err(|_| "player not found")?;

        let next = catalog::find_house_tier(tier.saturating_add(1))
            .ok_or("already at maximum house tier")?;
        if points < next.cost {
            return Err("not enough Neko Points");
        }

        let new_points = points - next.cost;
        tx.execute(
            "UPDATE players SET house_tier = ?1, points = ?2 WHERE id = ?3",
            params![next.tier, new_points, player_id],
        )
        .map_err(|_| "db update failed")?;
        if next.cost > 0 {
            tx.execute(
                "INSERT INTO point_spends (player_id, amount, reason, created_at) VALUES (?1, ?2, 'house', ?3)",
                params![player_id, next.cost, unix_secs_now()],
            )
            .map_err(|_| "db insert spend failed")?;
        }
        tx.commit().map_err(|_| "db commit failed")?;
        Ok((next.tier, new_points))
    }

    pub fn set_house_cats(&self, player_id: &str, cat_ids: &[String]) -> Result<u32, &'static str> {
        let max_capacity = catalog::HOUSE_TIERS
            .iter()
            .map(|t| t.capacity)
            .max()
            .unwrap_or(10);
        if cat_ids.len() > max_capacity {
            return Err("exceeds house cat capacity");
        }
        let mut unique = HashSet::with_capacity(cat_ids.len());
        for id in cat_ids {
            if !unique.insert(id.as_str()) {
                return Err("duplicate cat_id in request");
            }
        }

        let house_tier: u8 = {
            let mut conn = self.lock_write();
            let tx = conn
                .transaction_with_behavior(TransactionBehavior::Immediate)
                .map_err(|_| "db transaction failed")?;

            let house_tier: u8 = tx
                .query_row(
                    "SELECT house_tier FROM players WHERE id = ?1",
                    params![player_id],
                    |r| r.get(0),
                )
                .map_err(|_| "player not found")?;
            let tier_def = catalog::find_house_tier(house_tier).ok_or("invalid house tier")?;
            if cat_ids.len() > tier_def.capacity {
                return Err("exceeds house cat capacity");
            }

            let mut owned_set = HashSet::new();
            {
                let mut stmt = tx
                    .prepare("SELECT cat_id FROM player_cats WHERE player_id = ?1")
                    .map_err(|_| "db query failed")?;
                for id in stmt
                    .query_map(params![player_id], |r| r.get::<_, String>(0))
                    .map_err(|_| "db query failed")?
                    .flatten()
                {
                    owned_set.insert(id);
                }
            }
            for id in cat_ids {
                if !owned_set.contains(id) {
                    return Err("cat not owned");
                }
            }

            tx.execute(
                "UPDATE player_cats SET in_house = 0 WHERE player_id = ?1",
                params![player_id],
            )
            .map_err(|_| "db update failed")?;
            for id in cat_ids {
                tx.execute(
                    "UPDATE player_cats SET in_house = 1 WHERE player_id = ?1 AND cat_id = ?2",
                    params![player_id, id],
                )
                .map_err(|_| "db update failed")?;
            }
            tx.commit().map_err(|_| "db commit failed")?;
            house_tier
        };

        let run_counts = {
            let rconn = self.lock_read();
            cat_run_counts(&rconn, player_id)
        };
        let dummy: Vec<OwnedCat> = cat_ids
            .iter()
            .map(|id| {
                let runs = run_counts.get(id).copied().unwrap_or(0);
                OwnedCat {
                    cat_id: id.clone(),
                    count: 1,
                    in_house: true,
                    hat_id: None,
                    necklace_id: None,
                    aura_mode: None,
                    runs,
                    friendship_bonus_pct: runs / FRIENDSHIP_RUNS_PER_PCT,
                }
            })
            .collect();
        Ok(compute_house_bonus_pct(&dummy, house_tier))
    }

    pub fn buy_decor(&self, player_id: &str, kind: &str, id: &str) -> Result<u32, &'static str> {
        let (db_key, cost, is_theme) = match kind {
            "wall" => {
                let t = catalog::find_wall_theme(id).ok_or("unknown wall theme")?;
                if !catalog::is_theme_available(t) {
                    return Err("event theme is no longer available");
                }
                (format!("wall:{}", t.id), t.cost, true)
            }
            "floor" => {
                let t = catalog::find_floor_theme(id).ok_or("unknown floor theme")?;
                if !catalog::is_theme_available(t) {
                    return Err("event theme is no longer available");
                }
                (format!("floor:{}", t.id), t.cost, true)
            }
            "item" => {
                let d = catalog::find_decor(id).ok_or("unknown decor item")?;
                if !catalog::is_decor_available(d) {
                    return Err("event decor is no longer available");
                }
                (d.id.to_string(), d.cost, false)
            }
            _ => return Err("kind must be item, wall, or floor"),
        };

        let mut conn = self.lock_write();
        let tx = conn
            .transaction_with_behavior(TransactionBehavior::Immediate)
            .map_err(|_| "db transaction failed")?;

        let points: u32 = tx
            .query_row("SELECT points FROM players WHERE id = ?1", params![player_id], |r| r.get(0))
            .map_err(|_| "player not found")?;

        let existing: Option<u32> = tx
            .query_row(
                "SELECT owned_count FROM player_decor WHERE player_id = ?1 AND item_id = ?2",
                params![player_id, db_key],
                |r| r.get(0),
            )
            .optional()
            .map_err(|_| "db query failed")?;

        if is_theme && existing.is_some() {
            return Err("theme already owned");
        }
        if points < cost {
            return Err("not enough Neko Points");
        }

        if let Some(prev) = existing {
            tx.execute(
                "UPDATE player_decor SET owned_count = ?1 WHERE player_id = ?2 AND item_id = ?3",
                params![prev.saturating_add(1), player_id, db_key],
            )
            .map_err(|_| "db update failed")?;
        } else {
            tx.execute(
                "INSERT INTO player_decor (player_id, item_id, owned_count) VALUES (?1, ?2, 1)",
                params![player_id, db_key],
            )
            .map_err(|_| "db insert failed")?;
        }

        let new_points = points - cost;
        tx.execute(
            "UPDATE players SET points = ?1 WHERE id = ?2",
            params![new_points, player_id],
        )
        .map_err(|_| "db update failed")?;
        if cost > 0 {
            tx.execute(
                "INSERT INTO point_spends (player_id, amount, reason, created_at) VALUES (?1, ?2, 'decor', ?3)",
                params![player_id, cost, unix_secs_now()],
            )
            .map_err(|_| "db insert spend failed")?;
        }
        tx.commit().map_err(|_| "db commit failed")?;
        Ok(new_points)
    }

    pub fn save_house_layout(
        &self,
        player_id: &str,
        wall_theme: &str,
        floor_theme: &str,
        placements: &[Placement],
    ) -> Result<(), &'static str> {
        let mut conn = self.lock_write();
        let tx = conn
            .transaction_with_behavior(TransactionBehavior::Immediate)
            .map_err(|_| "db transaction failed")?;

        let house_tier: u8 = tx
            .query_row(
                "SELECT house_tier FROM players WHERE id = ?1",
                params![player_id],
                |r| r.get(0),
            )
            .map_err(|_| "player not found")?;
        let tier_def = catalog::find_house_tier(house_tier).ok_or("invalid house tier")?;

        let mut owned: HashMap<String, u32> = HashMap::new();
        {
            let mut stmt = tx
                .prepare("SELECT item_id, owned_count FROM player_decor WHERE player_id = ?1")
                .map_err(|_| "db query failed")?;
            for row in stmt
                .query_map(params![player_id], |r| {
                    Ok((r.get::<_, String>(0)?, r.get::<_, u32>(1)?))
                })
                .map_err(|_| "db query failed")?
                .flatten()
            {
                owned.insert(row.0, row.1);
            }
        }

        if !owned.contains_key(&format!("wall:{wall_theme}")) {
            return Err("wall theme not owned");
        }
        if !owned.contains_key(&format!("floor:{floor_theme}")) {
            return Err("floor theme not owned");
        }

        let mut used_cells: HashSet<(&str, u8, u8)> = HashSet::new();
        let mut used_counts: HashMap<&str, u32> = HashMap::new();

        for p in placements {
            let def = catalog::find_decor(&p.item_id).ok_or("unknown decor item")?;
            if p.zone != def.zone {
                return Err("item placed in wrong zone");
            }
            let span_x = def.span_x.max(1);
            match p.zone.as_str() {
                "floor" => {
                    if p.gx.saturating_add(span_x) > tier_def.floor_cols || p.gy >= tier_def.floor_rows {
                        return Err("floor placement out of bounds");
                    }
                }
                "wall" => {
                    if p.gx.saturating_add(span_x) > tier_def.wall_slots || p.gy != 0 {
                        return Err("wall placement out of bounds");
                    }
                }
                _ => return Err("invalid zone"),
            }
            for dx in 0..span_x {
                if !used_cells.insert((p.zone.as_str(), p.gx + dx, p.gy)) {
                    return Err("duplicate grid cell placement");
                }
            }
            let cnt = used_counts.entry(p.item_id.as_str()).or_insert(0);
            *cnt += 1;
            if *cnt > owned.get(&p.item_id).copied().unwrap_or(0) {
                return Err("placed more items than owned");
            }
        }

        tx.execute(
            "UPDATE players SET wall_theme = ?1, floor_theme = ?2 WHERE id = ?3",
            params![wall_theme, floor_theme, player_id],
        )
        .map_err(|_| "db update failed")?;
        tx.execute(
            "DELETE FROM house_placements WHERE player_id = ?1",
            params![player_id],
        )
        .map_err(|_| "db delete failed")?;

        for p in placements {
            tx.execute(
                "INSERT INTO house_placements (player_id, item_id, zone, gx, gy) VALUES (?1, ?2, ?3, ?4, ?5)",
                params![player_id, p.item_id, p.zone, p.gx, p.gy],
            )
            .map_err(|_| "db insert failed")?;
        }
        tx.commit().map_err(|_| "db commit failed")?;
        Ok(())
    }

    pub fn buy_accessory(&self, player_id: &str, accessory_id: &str) -> Result<u32, &'static str> {
        let def = catalog::find_accessory(accessory_id).ok_or("unknown accessory")?;
        if def.exclusive {
            return Err("unlock this item by completing Solo Journey");
        }
        if !catalog::is_accessory_available(def) {
            return Err("event accessory is no longer available");
        }
        let now = unix_secs_now();

        let mut conn = self.lock_write();
        let tx = conn
            .transaction_with_behavior(TransactionBehavior::Immediate)
            .map_err(|_| "db transaction failed")?;

        let already: Option<i64> = tx
            .query_row(
                "SELECT 1 FROM player_accessories WHERE player_id = ?1 AND accessory_id = ?2",
                params![player_id, def.id],
                |r| r.get(0),
            )
            .optional()
            .map_err(|_| "db query failed")?;
        if already.is_some() {
            return Err("accessory already owned");
        }

        let points: u32 = tx
            .query_row(
                "SELECT points FROM players WHERE id = ?1",
                params![player_id],
                |r| r.get(0),
            )
            .map_err(|_| "player not found")?;
        if points < def.cost {
            return Err("not enough Neko Points");
        }
        let new_points = points - def.cost;

        tx.execute(
            "UPDATE players SET points = ?1 WHERE id = ?2",
            params![new_points, player_id],
        )
        .map_err(|_| "db update failed")?;

        tx.execute(
            "INSERT INTO player_accessories (player_id, accessory_id, purchased_at) VALUES (?1, ?2, ?3)",
            params![player_id, def.id, now],
        )
        .map_err(|_| "db insert failed")?;

        if def.cost > 0 {
            tx.execute(
                "INSERT INTO point_spends (player_id, amount, reason, created_at) VALUES (?1, ?2, 'accessory', ?3)",
                params![player_id, def.cost, now],
            )
            .map_err(|_| "db insert spend failed")?;
        }

        tx.commit().map_err(|_| "db commit failed")?;
        Ok(new_points)
    }

    pub fn set_cat_outfit(
        &self,
        player_id: &str,
        cat_id: &str,
        hat_id: Option<&str>,
        necklace_id: Option<&str>,
    ) -> Result<(), &'static str> {
        self.set_cat_outfit_ex(player_id, cat_id, hat_id, necklace_id, None)
    }

    pub fn set_cat_outfit_ex(
        &self,
        player_id: &str,
        cat_id: &str,
        hat_id: Option<&str>,
        necklace_id: Option<&str>,
        aura_mode: Option<&str>,
    ) -> Result<(), &'static str> {
        let mut conn = self.lock_write();
        let tx = conn
            .transaction_with_behavior(TransactionBehavior::Immediate)
            .map_err(|_| "db transaction failed")?;

        let owns_cat: Option<i64> = tx
            .query_row(
                "SELECT 1 FROM player_cats WHERE player_id = ?1 AND cat_id = ?2",
                params![player_id, cat_id],
                |r| r.get(0),
            )
            .optional()
            .map_err(|_| "db query failed")?;
        if owns_cat.is_none() {
            return Err("cat not owned");
        }

        for (slot, maybe_id) in [("hat", hat_id), ("necklace", necklace_id)] {
            if let Some(acc_id) = maybe_id {
                let def = catalog::find_accessory(acc_id).ok_or("unknown accessory")?;
                if def.slot != slot {
                    return Err("accessory slot mismatch");
                }
                let owned: Option<i64> = tx
                    .query_row(
                        "SELECT 1 FROM player_accessories WHERE player_id = ?1 AND accessory_id = ?2",
                        params![player_id, acc_id],
                        |r| r.get(0),
                    )
                    .optional()
                    .map_err(|_| "db query failed")?;
                if owned.is_none() {
                    return Err("accessory not owned");
                }
            }
        }

        if let Some(mode) = aura_mode {
            if !matches!(mode, "default" | "friendship" | "mixed") {
                return Err("invalid aura mode");
            }
            if mode != "default" {
                let runs = cat_run_counts(&tx, player_id).get(cat_id).copied().unwrap_or(0);
                if runs < FRIENDSHIP_RUNS_PER_PCT {
                    return Err("friendship aura requires 100+ tests with this cat");
                }
            }
            tx.execute(
                "UPDATE player_cats SET hat_id = ?1, necklace_id = ?2, aura_mode = ?3 WHERE player_id = ?4 AND cat_id = ?5",
                params![hat_id, necklace_id, mode, player_id, cat_id],
            )
            .map_err(|_| "db update failed")?;
        } else {
            tx.execute(
                "UPDATE player_cats SET hat_id = ?1, necklace_id = ?2 WHERE player_id = ?3 AND cat_id = ?4",
                params![hat_id, necklace_id, player_id, cat_id],
            )
            .map_err(|_| "db update failed")?;
        }

        tx.commit().map_err(|_| "db commit failed")?;
        self.invalidate_leaderboard_cache_for_player(player_id);
        Ok(())
    }

    pub fn get_cat_stats(&self, player_id: &str) -> Result<HashMap<String, CatStatsRow>, &'static str> {
        let conn = self.lock_read();
        let mut stmt = conn
            .prepare(
                "SELECT cat_id, COUNT(*), COALESCE(AVG(net_wpm), 0.0), COALESCE(MAX(net_wpm), 0), COALESCE(AVG(accuracy), 0.0)
                 FROM run_history
                 WHERE player_id = ?1
                 GROUP BY cat_id",
            )
            .map_err(|_| "cat stats query failed")?;
        let mut out = HashMap::new();
        let rows = stmt
            .query_map(params![player_id], |r| {
                let avg_wpm: f64 = r.get(2)?;
                let avg_acc: f64 = r.get(4)?;
                Ok((
                    r.get::<_, String>(0)?,
                    CatStatsRow {
                        runs: r.get(1)?,
                        avg_wpm: (avg_wpm * 10.0).round() / 10.0,
                        best_wpm: r.get(3)?,
                        avg_accuracy: (avg_acc * 10.0).round() / 10.0,
                    },
                ))
            })
            .map_err(|_| "cat stats query failed")?;
        for row in rows.flatten() {
            out.insert(row.0, row.1);
        }
        Ok(out)
    }

    pub fn is_chapter_unlocked(&self, player_id: &str, chapter_id: u8) -> bool {
        if chapter_id <= 1 {
            return chapter_id == 1;
        }
        let conn = self.lock_read();
        conn.query_row(
            "SELECT 1 FROM player_story WHERE player_id = ?1 AND chapter_id = ?2",
            params![player_id, chapter_id - 1],
            |_| Ok(true),
        )
        .optional()
        .ok()
        .flatten()
        .unwrap_or(false)
    }

    pub fn record_story_clear(
        &self,
        player_id: &str,
        chapter_id: u8,
        stars: u8,
        net_wpm: u32,
        first_clear_bonus: u32,
        reward_accessory: Option<&'static str>,
    ) -> Result<StoryClearOutcome, &'static str> {
        let now = unix_secs_now();
        let mut conn = self.lock_write();
        let tx = conn
            .transaction_with_behavior(TransactionBehavior::Immediate)
            .map_err(|_| "db transaction failed")?;

        let existing: Option<(u8, u32)> = tx
            .query_row(
                "SELECT best_stars, best_wpm FROM player_story WHERE player_id = ?1 AND chapter_id = ?2",
                params![player_id, chapter_id],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .optional()
            .map_err(|_| "db query failed")?;

        let first_clear = existing.is_none();
        let bonus_points = if first_clear { first_clear_bonus } else { 0 };
        let mut unlocked_accessory = None;

        if let Some((old_stars, old_wpm)) = existing {
            tx.execute(
                "UPDATE player_story SET best_stars = ?1, best_wpm = ?2 WHERE player_id = ?3 AND chapter_id = ?4",
                params![old_stars.max(stars), old_wpm.max(net_wpm), player_id, chapter_id],
            )
            .map_err(|_| "db update failed")?;
        } else {
            tx.execute(
                "INSERT INTO player_story (player_id, chapter_id, best_stars, best_wpm, completed_at)
                 VALUES (?1, ?2, ?3, ?4, ?5)",
                params![player_id, chapter_id, stars, net_wpm, now],
            )
            .map_err(|_| "db insert failed")?;
        }

        if bonus_points > 0 {
            tx.execute(
                "UPDATE players SET points = MIN(points + ?1, ?2) WHERE id = ?3",
                params![bonus_points, i64::from(u32::MAX), player_id],
            )
            .map_err(|_| "db update failed")?;
        }

        if let Some(acc_id) = reward_accessory {
            let changed = tx
                .execute(
                    "INSERT OR IGNORE INTO player_accessories (player_id, accessory_id, purchased_at) VALUES (?1, ?2, ?3)",
                    params![player_id, acc_id, now],
                )
                .map_err(|_| "db insert failed")?;
            if changed > 0 {
                unlocked_accessory = Some(acc_id);
            }
        }

        let total_points: u32 = tx
            .query_row(
                "SELECT points FROM players WHERE id = ?1",
                params![player_id],
                |r| r.get(0),
            )
            .map_err(|_| "player not found")?;

        tx.commit().map_err(|_| "db commit failed")?;
        Ok(StoryClearOutcome {
            first_clear,
            bonus_points,
            unlocked_accessory,
            total_points,
        })
    }

    pub fn export_signed_backup(
        &self,
        player_id: &str,
        secret: &BackupSecret,
    ) -> Result<(SignedBackupEnvelope, String), &'static str> {
        let conn = self.lock_read();
        let mut data: PlayerBackupData = conn
            .query_row(
                "SELECT nickname, active_cat_id, active_badge_id, points, house_tier, wall_theme, floor_theme,
                        streak_days, best_streak, last_daily_date, total_runs, best_wpm, created_at, auth_epoch,
                        onboarding_seen
                 FROM players WHERE id = ?1",
                params![player_id],
                |r| {
                    let onboarding_raw: String = r.get(14)?;
                    Ok(PlayerBackupData {
                        player_id: player_id.to_string(),
                        exported_at: unix_secs_now(),
                        nickname: r.get(0)?,
                        active_cat_id: r.get(1)?,
                        active_badge_id: r.get(2)?,
                        points: r.get(3)?,
                        house_tier: r.get(4)?,
                        wall_theme: r.get(5)?,
                        floor_theme: r.get(6)?,
                        streak_days: r.get(7)?,
                        best_streak: r.get(8)?,
                        last_daily_date: r.get(9)?,
                        total_runs: r.get(10)?,
                        best_wpm: r.get(11)?,
                        created_at: r.get(12)?,
                        auth_epoch: r.get(13)?,
                        cats: Vec::new(),
                        owned_accessories: Vec::new(),
                        story_progress: Vec::new(),
                        decor_items: HashMap::new(),
                        placements: Vec::new(),
                        runs: Vec::new(),
                        special_event_claims: Vec::new(),
                        mastery_pairs: HashMap::new(),
                        onboarding_seen: parse_onboarding_seen_json(&onboarding_raw),
                    })
                },
            )
            .map_err(|_| "player not found")?;

        {
            let mut stmt = conn
                .prepare("SELECT cat_id, count, in_house, discovered_at, hat_id, necklace_id, aura_mode FROM player_cats WHERE player_id = ?1 ORDER BY discovered_at ASC")
                .map_err(|_| "db query failed")?;
            data.cats = stmt
                .query_map(params![player_id], |r| {
                    Ok(BackupCatRow {
                        cat_id: r.get(0)?,
                        count: r.get(1)?,
                        in_house: r.get::<_, i64>(2)? != 0,
                        discovered_at: r.get(3)?,
                        hat_id: r.get(4)?,
                        necklace_id: r.get(5)?,
                        aura_mode: r.get(6)?,
                    })
                })
                .map_err(|_| "db query failed")?
                .filter_map(Result::ok)
                .collect();
        }
        {
            let mut stmt = conn
                .prepare("SELECT accessory_id FROM player_accessories WHERE player_id = ?1 ORDER BY purchased_at ASC")
                .map_err(|_| "db query failed")?;
            data.owned_accessories = stmt
                .query_map(params![player_id], |r| r.get(0))
                .map_err(|_| "db query failed")?
                .filter_map(Result::ok)
                .collect();
        }
        {
            let mut stmt = conn
                .prepare("SELECT chapter_id, best_stars, best_wpm, completed_at FROM player_story WHERE player_id = ?1 ORDER BY chapter_id ASC")
                .map_err(|_| "db query failed")?;
            data.story_progress = stmt
                .query_map(params![player_id], |r| {
                    Ok(BackupStoryRow {
                        chapter_id: r.get(0)?,
                        best_stars: r.get(1)?,
                        best_wpm: r.get(2)?,
                        completed_at: r.get(3)?,
                    })
                })
                .map_err(|_| "db query failed")?
                .filter_map(Result::ok)
                .collect();
        }
        {
            let mut stmt = conn
                .prepare("SELECT item_id, owned_count FROM player_decor WHERE player_id = ?1")
                .map_err(|_| "db query failed")?;
            let rows = stmt
                .query_map(params![player_id], |r| {
                    Ok((r.get::<_, String>(0)?, r.get::<_, u32>(1)?))
                })
                .map_err(|_| "db query failed")?;
            for row in rows.flatten() {
                data.decor_items.insert(row.0, row.1);
            }
        }
        {
            let mut stmt = conn
                .prepare("SELECT item_id, zone, gx, gy FROM house_placements WHERE player_id = ?1 ORDER BY id ASC")
                .map_err(|_| "db query failed")?;
            data.placements = stmt
                .query_map(params![player_id], |r| {
                    Ok(Placement {
                        item_id: r.get(0)?,
                        zone: r.get(1)?,
                        gx: r.get(2)?,
                        gy: r.get(3)?,
                    })
                })
                .map_err(|_| "db query failed")?
                .filter_map(Result::ok)
                .collect();
        }
        {
            let mut stmt = conn
                .prepare(
                    "SELECT source, mode, duration_secs, net_wpm, raw_wpm, accuracy, laps, cat_id, points_awarded, created_at
                     FROM run_history
                     WHERE player_id = ?1
                     ORDER BY created_at DESC, id DESC
                     LIMIT ?2",
                )
                .map_err(|_| "db query failed")?;
            let mut runs: Vec<BackupRunRow> = stmt
                .query_map(params![player_id, MAX_BACKUP_RUNS as i64], |r| {
                    Ok(BackupRunRow {
                        source: r.get(0)?,
                        mode: r.get(1)?,
                        duration_secs: r.get(2)?,
                        net_wpm: r.get(3)?,
                        raw_wpm: r.get(4)?,
                        accuracy: r.get(5)?,
                        laps: r.get(6)?,
                        cat_id: r.get(7)?,
                        points_awarded: r.get(8)?,
                        created_at: r.get(9)?,
                    })
                })
                .map_err(|_| "db query failed")?
                .filter_map(Result::ok)
                .collect();
            runs.reverse();
            data.runs = runs;
        }
        {
            let mut stmt = conn
                .prepare("SELECT event_id FROM special_event_claims WHERE player_id = ?1 ORDER BY claimed_at ASC")
                .map_err(|_| "db query failed")?;
            data.special_event_claims = stmt
                .query_map(params![player_id], |r| r.get::<_, String>(0))
                .map_err(|_| "db query failed")?
                .filter_map(Result::ok)
                .collect();
        }
        {
            let raw: Option<String> = conn
                .query_row(
                    "SELECT pairs_json FROM player_mastery WHERE player_id = ?1",
                    params![player_id],
                    |r| r.get(0),
                )
                .optional()
                .map_err(|_| "db query failed")?;
            if let Some(json_str) = raw {
                if let Ok(parsed) = serde_json::from_str::<PairStatsMap>(&json_str) {
                    data.mastery_pairs = sanitize_backup_pair_stats(&parsed);
                }
            }
        }
        drop(conn);

        let nickname = data.nickname.clone();
        let payload = serde_json::to_string(&data).map_err(|_| "backup serialization failed")?;
        let sig = secret.sign_hex(payload.as_bytes());
        Ok((SignedBackupEnvelope { v: 1, payload, sig }, nickname))
    }

    // Option C restore:
    // - Always verifies HMAC-SHA256 + strict catalog allow-lists.
    // - If `player_id` still exists in SQLite -> relinks session to live server account (blocks save-scumming).
    // - If `player_id` does not exist (DB reset/migration) -> atomically restores the signed snapshot.
    pub fn restore_signed_backup(
        &self,
        envelope: &SignedBackupEnvelope,
        secret: &BackupSecret,
        replace_token: Option<&str>,
    ) -> Result<(String, String, RestoreMode), &'static str> {
        if envelope.v != 1 {
            return Err("unsupported backup version");
        }
        if envelope.payload.len() > MAX_BACKUP_PAYLOAD_BYTES {
            return Err("backup file is too large");
        }
        if !secret.verify_hex(envelope.payload.as_bytes(), &envelope.sig) {
            return Err("invalid or tampered backup file");
        }

        let data: PlayerBackupData =
            serde_json::from_str(&envelope.payload).map_err(|_| "corrupted backup payload")?;
        validate_backup_data(&data)?;

        let new_token = gen_hex_token(32);
        let token_hash = sha256_hex(&new_token);
        let now = unix_secs_now();

        let mut conn = self.lock_write();
        let tx = conn
            .transaction_with_behavior(TransactionBehavior::Immediate)
            .map_err(|_| "db transaction failed")?;

        let live_epoch: Option<u32> = tx
            .query_row(
                "SELECT auth_epoch FROM players WHERE id = ?1",
                params![data.player_id],
                |r| r.get(0),
            )
            .optional()
            .map_err(|_| "db query failed")?;

        let mode = if let Some(current_epoch) = live_epoch {
            if data.auth_epoch < current_epoch {
                return Err("backup has been revoked; export a fresh backup or use your latest sync code");
            }
            RestoreMode::Relinked
        } else {
            let clean_nick = sanitize_nickname(&data.nickname);
            let clean_onboarding = serde_json::to_string(&sanitize_onboarding_seen(&data.onboarding_seen))
                .unwrap_or_else(|_| "[]".to_string());
            tx.execute(
                "INSERT INTO players (
                    id, nickname, active_cat_id, points, house_tier, wall_theme, floor_theme,
                    streak_days, best_streak, last_daily_date, total_runs, best_wpm, created_at, auth_epoch,
                    onboarding_seen
                 ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15)",
                params![
                    data.player_id,
                    clean_nick,
                    data.active_cat_id,
                    data.points,
                    data.house_tier,
                    data.wall_theme,
                    data.floor_theme,
                    data.streak_days,
                    data.best_streak,
                    data.last_daily_date,
                    data.total_runs,
                    data.best_wpm,
                    data.created_at,
                    data.auth_epoch,
                    clean_onboarding,
                ],
            )
            .map_err(|_| "failed to restore player")?;

            let mut inserted_active = false;
            let mut active_event_blocked = false;
            for cat in &data.cats {
                if matches!(catalog::find_cat(&cat.cat_id), Some(def) if def.rarity == Rarity::Event) {
                    if let Some(ev) = catalog::find_event_by_cat(&cat.cat_id) {
                        tx.execute(
                            "INSERT OR IGNORE INTO event_claims (event_id, cat_id, player_id, claimed_at)
                             VALUES (?1, ?2, ?3, ?4)",
                            params![ev.id, cat.cat_id, data.player_id, cat.discovered_at],
                        )
                        .map_err(|_| "failed to restore event claim")?;
                    }
                    let owner: Option<String> = tx
                        .query_row(
                            "SELECT player_id FROM event_claims WHERE cat_id = ?1",
                            params![cat.cat_id],
                            |r| r.get(0),
                        )
                        .optional()
                        .map_err(|_| "db query failed")?;
                    if owner.as_deref() != Some(data.player_id.as_str()) {
                        if cat.cat_id == data.active_cat_id {
                            active_event_blocked = true;
                        }
                        continue;
                    }
                }
                if cat.cat_id == data.active_cat_id {
                    inserted_active = true;
                }
                tx.execute(
                    "INSERT OR IGNORE INTO player_cats (player_id, cat_id, count, in_house, discovered_at, hat_id, necklace_id, aura_mode)
                     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
                    params![
                        data.player_id,
                        cat.cat_id,
                        cat.count.max(1),
                        if cat.in_house { 1 } else { 0 },
                        cat.discovered_at,
                        cat.hat_id,
                        cat.necklace_id,
                        cat.aura_mode,
                    ],
                )
                .map_err(|_| "failed to restore cats")?;
            }
            if !inserted_active
                && matches!(catalog::find_cat(&data.active_cat_id), Some(def) if def.rarity == Rarity::Event)
            {
                let owner: Option<String> = tx
                    .query_row(
                        "SELECT player_id FROM event_claims WHERE cat_id = ?1",
                        params![data.active_cat_id],
                        |r| r.get(0),
                    )
                    .optional()
                    .map_err(|_| "db query failed")?;
                if owner.as_deref() != Some(data.player_id.as_str()) {
                    active_event_blocked = true;
                }
            }
            if active_event_blocked {
                tx.execute(
                    "UPDATE players SET active_cat_id = 'mochi' WHERE id = ?1",
                    params![data.player_id],
                )
                .map_err(|_| "failed to reset active cat")?;
                tx.execute(
                    "INSERT OR IGNORE INTO player_cats (player_id, cat_id, count, in_house, discovered_at)
                     VALUES (?1, 'mochi', 1, 1, ?2)",
                    params![data.player_id, data.created_at],
                )
                .map_err(|_| "failed to restore fallback cat")?;
            } else if !inserted_active {
                tx.execute(
                    "INSERT OR IGNORE INTO player_cats (player_id, cat_id, count, in_house, discovered_at)
                     VALUES (?1, ?2, 1, 1, ?3)",
                    params![data.player_id, data.active_cat_id, data.created_at],
                )
                .map_err(|_| "failed to restore active cat")?;
            }

            for acc_id in &data.owned_accessories {
                tx.execute(
                    "INSERT OR IGNORE INTO player_accessories (player_id, accessory_id, purchased_at)
                     VALUES (?1, ?2, ?3)",
                    params![data.player_id, acc_id, data.exported_at],
                )
                .map_err(|_| "failed to restore accessories")?;
            }

            for story in &data.story_progress {
                tx.execute(
                    "INSERT OR IGNORE INTO player_story (player_id, chapter_id, best_stars, best_wpm, completed_at)
                     VALUES (?1, ?2, ?3, ?4, ?5)",
                    params![
                        data.player_id,
                        story.chapter_id,
                        story.best_stars,
                        story.best_wpm,
                        story.completed_at,
                    ],
                )
                .map_err(|_| "failed to restore story progress")?;
            }

            for (item_id, count) in &data.decor_items {
                tx.execute(
                    "INSERT OR IGNORE INTO player_decor (player_id, item_id, owned_count)
                     VALUES (?1, ?2, ?3)",
                    params![data.player_id, item_id, (*count).max(1)],
                )
                .map_err(|_| "failed to restore decor")?;
            }

            for p in &data.placements {
                tx.execute(
                    "INSERT OR IGNORE INTO house_placements (player_id, item_id, zone, gx, gy)
                     VALUES (?1, ?2, ?3, ?4, ?5)",
                    params![data.player_id, p.item_id, p.zone, p.gx, p.gy],
                )
                .map_err(|_| "failed to restore house layout")?;
            }

            for run in &data.runs {
                tx.execute(
                    "INSERT INTO run_history (
                        player_id, source, mode, duration_secs, net_wpm, raw_wpm, accuracy, laps, cat_id, points_awarded, created_at
                     ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11)",
                    params![
                        data.player_id,
                        run.source,
                        run.mode,
                        run.duration_secs,
                        run.net_wpm,
                        run.raw_wpm,
                        run.accuracy,
                        run.laps,
                        run.cat_id,
                        run.points_awarded,
                        run.created_at,
                    ],
                )
                .map_err(|_| "failed to restore run history")?;
            }

            for event_id in &data.special_event_claims {
                tx.execute(
                    "INSERT OR IGNORE INTO special_event_claims (player_id, event_id, claimed_at) VALUES (?1, ?2, ?3)",
                    params![data.player_id, event_id, now],
                )
                .map_err(|_| "failed to restore special event claims")?;
            }

            if !data.mastery_pairs.is_empty() {
                let mut clean_mastery = sanitize_backup_pair_stats(&data.mastery_pairs);
                prune_pair_map(&mut clean_mastery);
                if !clean_mastery.is_empty() {
                    let serialized = serde_json::to_string(&clean_mastery)
                        .map_err(|_| "failed to serialize mastery")?;
                    tx.execute(
                        "INSERT OR REPLACE INTO player_mastery (player_id, pairs_json, updated_at) VALUES (?1, ?2, ?3)",
                        params![data.player_id, serialized, now],
                    )
                    .map_err(|_| "failed to restore mastery")?;
                }
            }

            if let Some(badge_id) = data.active_badge_id.as_deref() {
                let unlocked = compute_badges_in_conn(&tx, &data.player_id)?
                    .iter()
                    .any(|b| b.id == badge_id && b.unlocked);
                if unlocked {
                    tx.execute(
                        "UPDATE players SET active_badge_id = ?1 WHERE id = ?2",
                        params![badge_id, data.player_id],
                    )
                    .map_err(|_| "failed to restore active badge")?;
                }
            }

            RestoreMode::Restored
        };

        if let Some(old_tok) = replace_token {
            let old_hash = sha256_hex(old_tok);
            let _ = tx.execute("DELETE FROM sessions WHERE token_hash = ?1", params![old_hash]);
        }

        tx.execute(
            "INSERT INTO sessions (token_hash, player_id, created_at) VALUES (?1, ?2, ?3)",
            params![token_hash, data.player_id, now],
        )
        .map_err(|_| "failed to create restored session")?;

        tx.commit().map_err(|_| "db commit failed")?;
        if mode == RestoreMode::Restored {
            self.invalidate_event_claims_cache();
            self.leaderboard_cache
                .lock()
                .unwrap_or_else(|e| e.into_inner())
                .clear();
        }
        Ok((data.player_id, new_token, mode))
    }

    #[cfg(test)]
    pub fn get_leaderboard(
        &self,
        metric: &str,
        period: &str,
        viewer_id: Option<&str>,
        today_days: i64,
    ) -> Result<LeaderboardPayload, &'static str> {
        self.get_leaderboard_cached(metric, period, viewer_id, today_days, Duration::ZERO)
    }

    pub fn get_leaderboard_cached(
        &self,
        metric: &str,
        period: &str,
        viewer_id: Option<&str>,
        today_days: i64,
        ttl: Duration,
    ) -> Result<LeaderboardPayload, &'static str> {
        let norm_metric = match metric {
            "tests" => "tests",
            "spent" => "spent",
            "souls_like" => "souls_like",
            _ => "wpm",
        };
        let norm_period = match period {
            "week" => "week",
            "day" => "day",
            _ => "all",
        };
        let cutoff: i64 = match norm_period {
            "day" => today_days * 86_400,
            "week" => (today_days - 6).max(0) * 86_400,
            _ => 0,
        };
        let cache_key = (norm_metric, norm_period, today_days);
        let now = Instant::now();

        let cached_hit = if !ttl.is_zero() {
            let cache = self.leaderboard_cache.lock().unwrap_or_else(|e| e.into_inner());
            cache
                .get(&cache_key)
                .filter(|c| now.saturating_duration_since(c.fetched_at) < ttl)
                .map(|c| {
                    let viewer_rank = viewer_id.and_then(|vid| c.ranks.get(vid).copied());
                    (c.top.clone(), viewer_rank)
                })
        } else {
            None
        };

        let (top_rows, mut me) = if let Some((top, viewer_rank)) = cached_hit {
            let in_top = viewer_id.and_then(|vid| {
                top.iter().find(|(pid, _)| pid == vid).map(|(_, e)| {
                    let mut entry = e.clone();
                    entry.is_you = true;
                    entry
                })
            });
            let viewer_row = match (viewer_id, in_top, viewer_rank) {
                (_, Some(found), _) => Some(found),
                (Some(vid), None, Some(rank_data)) => {
                    let conn = self.lock_read();
                    hydrate_leaderboard_entry(&conn, vid, rank_data, true)?
                }
                _ => None,
            };
            (top, viewer_row)
        } else {
            let (top, ranks, found_me) = {
                let conn = self.lock_read();
                let (top, ranks) = query_leaderboard_snapshot(&conn, norm_metric, cutoff)?;
                let found_me = match viewer_id {
                    Some(vid) => {
                        if let Some((_, entry)) = top.iter().find(|(pid, _)| pid == vid) {
                            let mut e = entry.clone();
                            e.is_you = true;
                            Some(e)
                        } else if let Some(&rank_data) = ranks.get(vid) {
                            hydrate_leaderboard_entry(&conn, vid, rank_data, true)?
                        } else {
                            None
                        }
                    }
                    None => None,
                };
                (top, ranks, found_me)
            };
            if !ttl.is_zero() {
                let mut cache = self.leaderboard_cache.lock().unwrap_or_else(|e| e.into_inner());
                if cache.len() >= 16 {
                    cache.retain(|_, v| now.saturating_duration_since(v.fetched_at) < ttl);
                }
                cache.insert(
                    cache_key,
                    CachedLeaderboard {
                        fetched_at: now,
                        top: top.clone(),
                        ranks,
                    },
                );
            }
            (top, found_me)
        };

        let entries: Vec<LeaderboardEntry> = top_rows
            .into_iter()
            .map(|(pid, mut entry)| {
                if viewer_id == Some(pid.as_str()) {
                    entry.is_you = true;
                    if me.is_none() {
                        me = Some(entry.clone());
                    }
                }
                entry
            })
            .collect();

        let active_event = self
            .list_events(viewer_id, true)
            .into_iter()
            .find(|e| e.active);

        Ok(LeaderboardPayload {
            metric: norm_metric.to_string(),
            period: norm_period.to_string(),
            entries,
            me,
            active_event,
        })
    }
}

fn wpm_mode_tag(dur: u16, mode: Option<&str>) -> &'static str {
    match (dur, mode) {
        (_, Some("souls_like")) => "souls",
        (0, Some("infinite")) => "∞",
        (0, Some("quote_infinite")) => "chat ∞",
        (0, Some("quote")) => "quote",
        (0, Some("duel")) => "duel",
        (0, Some("train")) => "train",
        (0, _) => "story",
        (60, _) => "1m",
        _ => "30s",
    }
}

fn spent_secondary(tx_cnt: u64) -> String {
    if tx_cnt == 1 {
        "1 purchase".to_string()
    } else {
        format!("{tx_cnt} purchases")
    }
}

fn hydrate_leaderboard_entry(
    conn: &Connection,
    player_id: &str,
    rank_data: CachedRank,
    is_you: bool,
) -> Result<Option<LeaderboardEntry>, &'static str> {
    let player = conn
        .query_row(
            "SELECT p.nickname, p.active_cat_id, pc.hat_id, pc.necklace_id, p.active_badge_id
             FROM players p
             LEFT JOIN player_cats pc ON pc.player_id = p.id AND pc.cat_id = p.active_cat_id
             WHERE p.id = ?1",
            params![player_id],
            |r| {
                Ok((
                    r.get::<_, String>(0)?,
                    r.get::<_, String>(1)?,
                    r.get::<_, Option<String>>(2)?,
                    r.get::<_, Option<String>>(3)?,
                    r.get::<_, Option<String>>(4)?,
                ))
            },
        )
        .optional()
        .map_err(|_| "leaderboard query failed")?;
    let Some((nickname, active_cat_id, hat_id, necklace_id, active_badge_id)) = player else {
        return Ok(None);
    };
    let secondary = match rank_data.secondary {
        CachedRankSecondary::Wpm { acc_tenths, run_id } => {
            let (dur, mode) = conn
                .query_row(
                    "SELECT duration_secs, mode FROM run_history WHERE id = ?1",
                    params![run_id],
                    |r| Ok((r.get::<_, u16>(0)?, r.get::<_, Option<String>>(1)?)),
                )
                .optional()
                .map_err(|_| "leaderboard query failed")?
                .unwrap_or((30, None));
            let acc = f64::from(acc_tenths) / 10.0;
            let tag = wpm_mode_tag(dur, mode.as_deref());
            format!("{acc:.1}% acc · {tag}")
        }
        CachedRankSecondary::Tests { avg_wpm_tenths } => {
            let avg = f64::from(avg_wpm_tenths) / 10.0;
            format!("avg {avg:.1} wpm")
        }
        CachedRankSecondary::Spent { tx_cnt } => spent_secondary(tx_cnt),
        CachedRankSecondary::SoulsLike { net_wpm } => format!("{net_wpm} wpm · 100% acc"),
    };
    Ok(Some(LeaderboardEntry {
        rank: rank_data.rank,
        nickname,
        active_cat_id,
        active_badge_id,
        hat_id,
        necklace_id,
        value: rank_data.value,
        secondary,
        is_you,
    }))
}

type LeaderboardSnapshot = (Vec<(String, LeaderboardEntry)>, HashMap<String, CachedRank>);

fn query_leaderboard_snapshot(
    conn: &Connection,
    norm_metric: &str,
    cutoff: i64,
) -> Result<LeaderboardSnapshot, &'static str> {
    let mut ranks: HashMap<String, CachedRank> = HashMap::new();
    let mut top_ids: Vec<(String, CachedRank)> = Vec::with_capacity(50);

    match norm_metric {
        "wpm" => {
            let mut stmt = conn
                .prepare(
                    "WITH best_runs AS (
                         SELECT player_id, id, net_wpm, accuracy, created_at,
                                ROW_NUMBER() OVER (
                                    PARTITION BY player_id
                                    ORDER BY net_wpm DESC, accuracy DESC, created_at ASC, id ASC
                                ) AS rn
                         FROM run_history
                         WHERE net_wpm > 0 AND accuracy >= 50.0 AND created_at >= ?1
                     )
                     SELECT ROW_NUMBER() OVER (
                                ORDER BY net_wpm DESC, accuracy DESC, created_at ASC, player_id ASC
                            ) AS pos,
                            player_id, id, net_wpm, accuracy
                     FROM best_runs
                     WHERE rn = 1
                     ORDER BY pos ASC",
                )
                .map_err(|_| "leaderboard query failed")?;
            let rows = stmt
                .query_map(params![cutoff], |r| {
                    let rank: u32 = r.get(0)?;
                    let pid: String = r.get(1)?;
                    let run_id: i64 = r.get(2)?;
                    let wpm: u64 = r.get(3)?;
                    let acc: f64 = r.get(4)?;
                    let acc_tenths = (acc * 10.0).round().clamp(0.0, 1000.0) as u16;
                    Ok((
                        pid,
                        CachedRank {
                            rank,
                            value: wpm,
                            secondary: CachedRankSecondary::Wpm { acc_tenths, run_id },
                        },
                    ))
                })
                .map_err(|_| "leaderboard query failed")?;
            for item in rows.flatten() {
                if item.1.rank <= 50 {
                    top_ids.push(item.clone());
                }
                ranks.insert(item.0, item.1);
            }
        }
        "tests" => {
            // When cutoff > 0, `GROUP BY +player_id` lets SQLite range-scan idx_run_history_time.
            let sql = if cutoff > 0 {
                "WITH agg AS (
                     SELECT player_id, COUNT(*) AS cnt, COALESCE(AVG(net_wpm), 0.0) AS avg_wpm,
                            MIN(created_at) AS first_at
                     FROM run_history
                     WHERE net_wpm > 0 AND accuracy >= 50.0 AND created_at >= ?1
                     GROUP BY +player_id
                 )
                 SELECT ROW_NUMBER() OVER (ORDER BY cnt DESC, avg_wpm DESC, first_at ASC, player_id ASC) AS pos,
                        player_id, cnt, avg_wpm
                 FROM agg
                 ORDER BY pos ASC"
            } else {
                "WITH agg AS (
                     SELECT player_id, COUNT(*) AS cnt, COALESCE(AVG(net_wpm), 0.0) AS avg_wpm,
                            MIN(created_at) AS first_at
                     FROM run_history
                     WHERE net_wpm > 0 AND accuracy >= 50.0 AND created_at >= ?1
                     GROUP BY player_id
                 )
                 SELECT ROW_NUMBER() OVER (ORDER BY cnt DESC, avg_wpm DESC, first_at ASC, player_id ASC) AS pos,
                        player_id, cnt, avg_wpm
                 FROM agg
                 ORDER BY pos ASC"
            };
            let mut stmt = conn
                .prepare(sql)
                .map_err(|_| "leaderboard query failed")?;
            let rows = stmt
                .query_map(params![cutoff], |r| {
                    let rank: u32 = r.get(0)?;
                    let pid: String = r.get(1)?;
                    let cnt: u64 = r.get(2)?;
                    let avg_wpm: f64 = r.get(3)?;
                    let avg_wpm_tenths = (avg_wpm * 10.0).round().max(0.0) as u32;
                    Ok((
                        pid,
                        CachedRank {
                            rank,
                            value: cnt,
                            secondary: CachedRankSecondary::Tests { avg_wpm_tenths },
                        },
                    ))
                })
                .map_err(|_| "leaderboard query failed")?;
            for item in rows.flatten() {
                if item.1.rank <= 50 {
                    top_ids.push(item.clone());
                }
                ranks.insert(item.0, item.1);
            }
        }
        "souls_like" => {
            let mut stmt = conn
                .prepare(
                    "WITH best_runs AS (
                         SELECT player_id, duration_secs, net_wpm, created_at, id,
                                ROW_NUMBER() OVER (
                                    PARTITION BY player_id
                                    ORDER BY duration_secs DESC, net_wpm DESC, created_at ASC, id ASC
                                ) AS rn
                         FROM run_history
                         WHERE mode = 'souls_like' AND duration_secs >= 15 AND net_wpm >= 20 AND accuracy >= 100.0 AND created_at >= ?1
                     )
                     SELECT ROW_NUMBER() OVER (
                                ORDER BY duration_secs DESC, net_wpm DESC, created_at ASC, player_id ASC
                            ) AS pos,
                            player_id, duration_secs, net_wpm
                     FROM best_runs
                     WHERE rn = 1
                     ORDER BY pos ASC",
                )
                .map_err(|_| "leaderboard query failed")?;
            let rows = stmt
                .query_map(params![cutoff], |r| {
                    let rank: u32 = r.get(0)?;
                    let pid: String = r.get(1)?;
                    let dur: u64 = r.get(2)?;
                    let net_wpm: u32 = r.get(3)?;
                    Ok((
                        pid,
                        CachedRank {
                            rank,
                            value: dur,
                            secondary: CachedRankSecondary::SoulsLike { net_wpm },
                        },
                    ))
                })
                .map_err(|_| "leaderboard query failed")?;
            for item in rows.flatten() {
                if item.1.rank <= 50 {
                    top_ids.push(item.clone());
                }
                ranks.insert(item.0, item.1);
            }
        }
        _ => {
            // When cutoff > 0, `GROUP BY +player_id` lets SQLite range-scan idx_point_spends_time.
            let sql = if cutoff > 0 {
                "WITH agg AS (
                     SELECT player_id, SUM(amount) AS total_spent, COUNT(*) AS tx_cnt,
                            MIN(created_at) AS first_at
                     FROM point_spends
                     WHERE created_at >= ?1
                     GROUP BY +player_id
                 )
                 SELECT ROW_NUMBER() OVER (ORDER BY total_spent DESC, tx_cnt DESC, first_at ASC, player_id ASC) AS pos,
                        player_id, total_spent, tx_cnt
                 FROM agg
                 ORDER BY pos ASC"
            } else {
                "WITH agg AS (
                     SELECT player_id, SUM(amount) AS total_spent, COUNT(*) AS tx_cnt,
                            MIN(created_at) AS first_at
                     FROM point_spends
                     WHERE created_at >= ?1
                     GROUP BY player_id
                 )
                 SELECT ROW_NUMBER() OVER (ORDER BY total_spent DESC, tx_cnt DESC, first_at ASC, player_id ASC) AS pos,
                        player_id, total_spent, tx_cnt
                 FROM agg
                 ORDER BY pos ASC"
            };
            let mut stmt = conn
                .prepare(sql)
                .map_err(|_| "leaderboard query failed")?;
            let rows = stmt
                .query_map(params![cutoff], |r| {
                    let rank: u32 = r.get(0)?;
                    let pid: String = r.get(1)?;
                    let spent: u64 = r.get(2)?;
                    let tx_cnt: u64 = r.get(3)?;
                    Ok((
                        pid,
                        CachedRank {
                            rank,
                            value: spent,
                            secondary: CachedRankSecondary::Spent { tx_cnt },
                        },
                    ))
                })
                .map_err(|_| "leaderboard query failed")?;
            for item in rows.flatten() {
                if item.1.rank <= 50 {
                    top_ids.push(item.clone());
                }
                ranks.insert(item.0, item.1);
            }
        }
    }

    let mut top = Vec::with_capacity(top_ids.len());
    for (pid, rank_data) in top_ids {
        if let Some(entry) = hydrate_leaderboard_entry(conn, &pid, rank_data, false)? {
            top.push((pid, entry));
        }
    }
    Ok((top, ranks))
}

#[allow(clippy::too_many_arguments)]
fn credit_run_reward_in_tx(
    tx: &rusqlite::Transaction<'_>,
    player_id: &str,
    base_points: u32,
    log: RunLogInput<'_>,
    today: &str,
    yesterday: &str,
    now_secs: i64,
    record_in_history: bool,
) -> Result<RewardOutcome, &'static str> {
    struct RewardRow {
        points: u32,
        house_tier: u8,
        active_cat_id: String,
        stored_streak: u32,
        best_streak: u32,
        last_daily_date: Option<String>,
        total_runs: u32,
        best_wpm: u32,
    }

    let p = tx
        .query_row(
            "SELECT points, house_tier, active_cat_id, streak_days, best_streak, last_daily_date, total_runs, best_wpm
             FROM players WHERE id = ?1",
            params![player_id],
            |r| {
                Ok(RewardRow {
                    points: r.get(0)?,
                    house_tier: r.get(1)?,
                    active_cat_id: r.get(2)?,
                    stored_streak: r.get(3)?,
                    best_streak: r.get(4)?,
                    last_daily_date: r.get(5)?,
                    total_runs: r.get(6)?,
                    best_wpm: r.get(7)?,
                })
            },
        )
        .map_err(|_| "player not found")?;

    let logged_cat = log.cat_id.unwrap_or(&p.active_cat_id);
    let eligible = base_points > 0 && log.net_wpm > 0 && log.accuracy >= 50.0;
    if !eligible {
        let eff_streak = match p.last_daily_date.as_deref() {
            Some(d) if d == today || d == yesterday => p.stored_streak,
            _ => 0,
        };
        // Only record non-zero typing attempts in personal history; never bump total_runs
        // (which gates social gifting) for zero-typing or sub-50%-accuracy runs.
        if record_in_history && log.net_wpm > 0 {
            tx.execute(
                "INSERT INTO run_history (player_id, source, mode, duration_secs, net_wpm, raw_wpm, accuracy, laps, cat_id, points_awarded, created_at)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, 0, ?10)",
                params![
                    player_id,
                    log.source,
                    log.mode,
                    log.duration_secs,
                    log.net_wpm,
                    log.raw_wpm,
                    log.accuracy,
                    log.laps,
                    logged_cat,
                    now_secs
                ],
            )
            .map_err(|_| "db insert history failed")?;
        }
        return Ok(RewardOutcome {
            points_awarded: 0,
            house_bonus_pct: 0,
            house_bonus_points: 0,
            daily_bonus_points: 0,
            streak_days: eff_streak,
            total_points: p.points,
        });
    }

    let in_house_cats: Vec<OwnedCat> = {
        let run_counts = cat_run_counts(tx, player_id);
        let mut stmt = tx
            .prepare("SELECT cat_id, count, in_house FROM player_cats WHERE player_id = ?1 AND in_house = 1 ORDER BY discovered_at ASC")
            .map_err(|_| "db query failed")?;
        let list = stmt
            .query_map(params![player_id], |r| {
                let cat_id: String = r.get(0)?;
                let runs = run_counts.get(&cat_id).copied().unwrap_or(0);
                Ok(OwnedCat {
                    cat_id,
                    count: r.get(1)?,
                    in_house: true,
                    hat_id: None,
                    necklace_id: None,
                    aura_mode: None,
                    runs,
                    friendship_bonus_pct: runs / FRIENDSHIP_RUNS_PER_PCT,
                })
            })
            .map_err(|_| "db query failed")?
            .filter_map(Result::ok)
            .collect();
        list
    };

    let house_bonus_pct = compute_house_bonus_pct(&in_house_cats, p.house_tier);
    let house_bonus_points =
        (f64::from(base_points) * (f64::from(house_bonus_pct) / 100.0)).round() as u32;

    if !record_in_history {
        let eff_streak = match p.last_daily_date.as_deref() {
            Some(d) if d == today || d == yesterday => p.stored_streak,
            _ => 0,
        };
        let points_awarded = base_points.saturating_add(house_bonus_points);
        let new_points = p.points.saturating_add(points_awarded);
        tx.execute(
            "UPDATE players SET points = ?1 WHERE id = ?2",
            params![new_points, player_id],
        )
        .map_err(|_| "db update failed")?;
        return Ok(RewardOutcome {
            points_awarded,
            house_bonus_pct,
            house_bonus_points,
            daily_bonus_points: 0,
            streak_days: eff_streak,
            total_points: new_points,
        });
    }

    let (new_streak, new_best_streak, daily_bonus_points, new_daily_date) =
        if p.last_daily_date.as_deref() == Some(today) {
            (p.stored_streak, p.best_streak, 0, today)
        } else {
            let s = if p.last_daily_date.as_deref() == Some(yesterday) {
                p.stored_streak.saturating_add(1)
            } else {
                1
            };
            let bonus = (30u32.saturating_add(s.saturating_sub(1).saturating_mul(15))).min(150);
            (s, p.best_streak.max(s), bonus, today)
        };

    let points_awarded = base_points
        .saturating_add(house_bonus_points)
        .saturating_add(daily_bonus_points);
    let new_points = p.points.saturating_add(points_awarded);

    tx.execute(
        "UPDATE players
         SET points = ?1, streak_days = ?2, best_streak = ?3, last_daily_date = ?4,
             total_runs = ?5, best_wpm = ?6
         WHERE id = ?7",
        params![
            new_points,
            new_streak,
            new_best_streak,
            new_daily_date,
            p.total_runs.saturating_add(1),
            p.best_wpm.max(log.net_wpm),
            player_id
        ],
    )
    .map_err(|_| "db update failed")?;

    tx.execute(
        "INSERT INTO run_history (player_id, source, mode, duration_secs, net_wpm, raw_wpm, accuracy, laps, cat_id, points_awarded, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11)",
        params![
            player_id,
            log.source,
            log.mode,
            log.duration_secs,
            log.net_wpm,
            log.raw_wpm,
            log.accuracy,
            log.laps,
            logged_cat,
            points_awarded,
            now_secs
        ],
    )
    .map_err(|_| "db insert history failed")?;

    Ok(RewardOutcome {
        points_awarded,
        house_bonus_pct,
        house_bonus_points,
        daily_bonus_points,
        streak_days: new_streak,
        total_points: new_points,
    })
}

fn load_event_claims(conn: &Connection) -> EventClaimsMap {
    let mut claims: EventClaimsMap = HashMap::new();
    if let Ok(mut stmt) = conn.prepare(
        "SELECT c.event_id, c.player_id, p.nickname, p.active_badge_id, c.claimed_at
         FROM event_claims c
         JOIN players p ON p.id = c.player_id",
    ) {
        if let Ok(rows) = stmt.query_map([], |r| {
            Ok((
                r.get::<_, String>(0)?,
                r.get::<_, String>(1)?,
                r.get::<_, String>(2)?,
                r.get::<_, Option<String>>(3)?,
                r.get::<_, i64>(4)?,
            ))
        }) {
            for row in rows.flatten() {
                claims.insert(row.0, (row.1, row.2, row.3, row.4));
            }
        }
    }
    claims
}

fn build_event_statuses(
    claims: &EventClaimsMap,
    viewer_id: Option<&str>,
    include_is_you: bool,
) -> Vec<EventStatus> {
    catalog::EVENTS
        .iter()
        .map(|ev| {
            let claimed_by = claims.get(ev.id).map(|(pid, nick, badge_id, claimed_at)| EventClaimant {
                nickname: nick.clone(),
                claimed_at: *claimed_at,
                active_badge_id: badge_id.clone(),
                is_you: if include_is_you {
                    Some(viewer_id == Some(pid.as_str()))
                } else {
                    None
                },
            });
            EventStatus {
                id: ev.id,
                season_label: ev.season_label,
                title: ev.title,
                theme: ev.theme,
                cat_id: ev.cat_id,
                rate_pct: catalog::effective_event_rate_bps(ev) as f32 / 100.0,
                active: ev.active,
                claimed_by,
            }
        })
        .collect()
}

// One-time idempotent backfill for pre-Phase-6 DBs so All-Time "points spent" reflects past house/wardrobe/decor purchases without polluting weekly/daily rankings.
fn backfill_legacy_point_spends(conn: &Connection) {
    let existing: i64 = conn
        .query_row("SELECT COUNT(*) FROM point_spends", [], |r| r.get(0))
        .unwrap_or(1);
    if existing > 0 {
        return;
    }
    let players: Vec<(String, u8)> = conn
        .prepare("SELECT id, house_tier FROM players")
        .ok()
        .and_then(|mut st| {
            st.query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, u8>(1)?)))
                .ok()
                .map(|rows| rows.filter_map(Result::ok).collect())
        })
        .unwrap_or_default();

    for (pid, house_tier) in players {
        let mut total: u32 = 0;
        for t in 1..=house_tier {
            if let Some(def) = catalog::find_house_tier(t) {
                total = total.saturating_add(def.cost);
            }
        }
        if let Ok(mut st) = conn.prepare("SELECT accessory_id FROM player_accessories WHERE player_id = ?1") {
            if let Ok(rows) = st.query_map(params![&pid], |r| r.get::<_, String>(0)) {
                for id in rows.flatten() {
                    if let Some(def) = catalog::find_accessory(&id) {
                        if !def.exclusive {
                            total = total.saturating_add(def.cost);
                        }
                    }
                }
            }
        }
        if let Ok(mut st) = conn.prepare("SELECT item_id, owned_count FROM player_decor WHERE player_id = ?1") {
            if let Ok(rows) = st.query_map(params![&pid], |r| Ok((r.get::<_, String>(0)?, r.get::<_, u32>(1)?))) {
                for (item_id, cnt) in rows.flatten() {
                    let unit = if let Some(w) = item_id.strip_prefix("wall:") {
                        catalog::find_wall_theme(w).map(|d| d.cost).unwrap_or(0)
                    } else if let Some(f) = item_id.strip_prefix("floor:") {
                        catalog::find_floor_theme(f).map(|d| d.cost).unwrap_or(0)
                    } else {
                        catalog::find_decor(&item_id).map(|d| d.cost).unwrap_or(0)
                    };
                    total = total.saturating_add(unit.saturating_mul(cnt));
                }
            }
        }
        if total > 0 {
            let _ = conn.execute(
                "INSERT INTO point_spends (player_id, amount, reason, created_at) VALUES (?1, ?2, 'legacy', 0)",
                params![pid, total],
            );
        }
    }
}

fn compute_badges<'a>(
    house_tier: u8,
    cat_ids: impl IntoIterator<Item = &'a str>,
    acc_ids: impl IntoIterator<Item = &'a str>,
    wall_ids: impl IntoIterator<Item = &'a str>,
    floor_ids: impl IntoIterator<Item = &'a str>,
    decor_ids: impl IntoIterator<Item = &'a str>,
    total_spent: u64,
) -> Vec<BadgeProgress> {
    let cats: HashSet<&str> = cat_ids.into_iter().collect();
    let accs: HashSet<&str> = acc_ids.into_iter().collect();
    let walls: HashSet<&str> = wall_ids.into_iter().collect();
    let floors: HashSet<&str> = floor_ids.into_iter().collect();
    let decor: HashSet<&str> = decor_ids.into_iter().collect();

    let non_event_total = catalog::CATS.iter().filter(|c| c.rarity != Rarity::Event).count() as u64;
    let non_event_owned = catalog::CATS
        .iter()
        .filter(|c| c.rarity != Rarity::Event && cats.contains(c.id))
        .count() as u64;

    let max_tier = catalog::HOUSE_TIERS.iter().map(|t| t.tier).max().unwrap_or(0);
    let non_event_walls_total = catalog::WALL_THEMES.iter().filter(|w| w.event_id.is_none()).count();
    let non_event_floors_total = catalog::FLOOR_THEMES.iter().filter(|f| f.event_id.is_none()).count();
    let non_event_decor_total = catalog::DECOR_ITEMS.iter().filter(|d| d.event_id.is_none()).count();
    let house_total = 1 + (non_event_walls_total + non_event_floors_total + non_event_decor_total) as u64;
    let house_owned = u64::from(house_tier >= max_tier)
        + catalog::WALL_THEMES.iter().filter(|w| w.event_id.is_none() && walls.contains(w.id)).count() as u64
        + catalog::FLOOR_THEMES.iter().filter(|f| f.event_id.is_none() && floors.contains(f.id)).count() as u64
        + catalog::DECOR_ITEMS.iter().filter(|d| d.event_id.is_none() && decor.contains(d.id)).count() as u64;

    let shop_acc_total = catalog::ACCESSORIES
        .iter()
        .filter(|a| !a.exclusive && a.event_id.is_none())
        .count() as u64;
    let shop_acc_owned = catalog::ACCESSORIES
        .iter()
        .filter(|a| !a.exclusive && a.event_id.is_none() && accs.contains(a.id))
        .count() as u64;

    let cat_master = non_event_owned == non_event_total;
    let architect = house_owned == house_total;
    let completionist = cat_master && architect && shop_acc_owned == shop_acc_total;
    let spent_clamped = total_spent.min(catalog::BIG_SPENDER_THRESHOLD);

    vec![
        BadgeProgress {
            id: "cat_master",
            unlocked: cat_master,
            current: non_event_owned,
            target: non_event_total,
        },
        BadgeProgress {
            id: "architect",
            unlocked: architect,
            current: house_owned,
            target: house_total,
        },
        BadgeProgress {
            id: "completionist",
            unlocked: completionist,
            current: non_event_owned + house_owned + shop_acc_owned,
            target: non_event_total + house_total + shop_acc_total,
        },
        BadgeProgress {
            id: "big_spender",
            unlocked: total_spent >= catalog::BIG_SPENDER_THRESHOLD,
            current: spent_clamped,
            target: catalog::BIG_SPENDER_THRESHOLD,
        },
    ]
}

fn compute_badges_in_conn(conn: &Connection, player_id: &str) -> Result<Vec<BadgeProgress>, &'static str> {
    let house_tier: u8 = conn
        .query_row("SELECT house_tier FROM players WHERE id = ?1", params![player_id], |r| r.get(0))
        .map_err(|_| "player not found")?;
    let mut cats_stmt = conn
        .prepare("SELECT cat_id FROM player_cats WHERE player_id = ?1")
        .map_err(|_| "db query failed")?;
    let cats: Vec<String> = cats_stmt
        .query_map(params![player_id], |r| r.get(0))
        .map_err(|_| "db query failed")?
        .filter_map(Result::ok)
        .collect();
    let mut acc_stmt = conn
        .prepare("SELECT accessory_id FROM player_accessories WHERE player_id = ?1")
        .map_err(|_| "db query failed")?;
    let accs: Vec<String> = acc_stmt
        .query_map(params![player_id], |r| r.get(0))
        .map_err(|_| "db query failed")?
        .filter_map(Result::ok)
        .collect();
    let mut dec_stmt = conn
        .prepare("SELECT item_id FROM player_decor WHERE player_id = ?1 AND owned_count >= 1")
        .map_err(|_| "db query failed")?;
    let mut walls = Vec::new();
    let mut floors = Vec::new();
    let mut decor = Vec::new();
    let rows = dec_stmt
        .query_map(params![player_id], |r| r.get::<_, String>(0))
        .map_err(|_| "db query failed")?;
    for id in rows.flatten() {
        if let Some(w) = id.strip_prefix("wall:") {
            walls.push(w.to_string());
        } else if let Some(f) = id.strip_prefix("floor:") {
            floors.push(f.to_string());
        } else {
            decor.push(id);
        }
    }
    let total_spent: u64 = conn
        .query_row(
            "SELECT COALESCE(SUM(amount), 0) FROM point_spends WHERE player_id = ?1",
            params![player_id],
            |r| r.get(0),
        )
        .map_err(|_| "db query failed")?;
    Ok(compute_badges(
        house_tier,
        cats.iter().map(String::as_str),
        accs.iter().map(String::as_str),
        walls.iter().map(String::as_str),
        floors.iter().map(String::as_str),
        decor.iter().map(String::as_str),
        total_spent,
    ))
}

fn validate_backup_data(data: &PlayerBackupData) -> Result<(), &'static str> {
    if data.player_id.is_empty()
        || data.player_id.len() > 64
        || !data
            .player_id
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_')
    {
        return Err("invalid player id in backup");
    }
    if catalog::find_house_tier(data.house_tier).is_none()
        || catalog::find_wall_theme(&data.wall_theme).is_none()
        || catalog::find_floor_theme(&data.floor_theme).is_none()
        || catalog::find_cat(&data.active_cat_id).is_none()
    {
        return Err("invalid profile fields in backup");
    }
    if let Some(badge_id) = data.active_badge_id.as_deref() {
        if catalog::find_badge(badge_id).is_none() {
            return Err("unknown badge in backup");
        }
    }
    if data.cats.len() > catalog::CATS.len() || data.runs.len() > MAX_BACKUP_RUNS {
        return Err("backup exceeds allowed limits");
    }
    for cat in &data.cats {
        if catalog::find_cat(&cat.cat_id).is_none() {
            return Err("unknown cat in backup");
        }
        if let Some(hat) = cat.hat_id.as_deref() {
            if !matches!(catalog::find_accessory(hat), Some(a) if a.slot == "hat") {
                return Err("unknown hat in backup");
            }
        }
        if let Some(neck) = cat.necklace_id.as_deref() {
            if !matches!(catalog::find_accessory(neck), Some(a) if a.slot == "necklace") {
                return Err("unknown necklace in backup");
            }
        }
        if let Some(mode) = cat.aura_mode.as_deref() {
            if !matches!(mode, "default" | "friendship" | "mixed") {
                return Err("unknown aura mode in backup");
            }
        }
    }
    for acc_id in &data.owned_accessories {
        if catalog::find_accessory(acc_id).is_none() {
            return Err("unknown accessory in backup");
        }
    }
    for story in &data.story_progress {
        if catalog::find_story_chapter(story.chapter_id).is_none() || story.best_stars > 3 {
            return Err("invalid story progress in backup");
        }
    }
    for key in data.decor_items.keys() {
        let valid = if let Some(w) = key.strip_prefix("wall:") {
            catalog::find_wall_theme(w).is_some()
        } else if let Some(f) = key.strip_prefix("floor:") {
            catalog::find_floor_theme(f).is_some()
        } else {
            catalog::find_decor(key).is_some()
        };
        if !valid {
            return Err("unknown decor item in backup");
        }
    }
    for p in &data.placements {
        if (p.zone != "floor" && p.zone != "wall") || catalog::find_decor(&p.item_id).is_none() {
            return Err("invalid placement in backup");
        }
    }
    for r in &data.runs {
        if (r.source != "solo" && r.source != "battle") || catalog::find_cat(&r.cat_id).is_none() {
            return Err("invalid run entry in backup");
        }
    }
    for eid in &data.special_event_claims {
        if eid.is_empty() || eid.len() > 64 {
            return Err("invalid special event claim in backup");
        }
    }
    Ok(())
}

fn pending_special_events_on_conn(
    conn: &Connection,
    player_id: &str,
    is_synced: bool,
    today_sgt: &str,
) -> Vec<&'static catalog::SpecialEventDef> {
    let eligible: Vec<&'static catalog::SpecialEventDef> = catalog::active_special_events(today_sgt)
        .into_iter()
        .filter(|e| !e.synced_only || is_synced)
        .collect();
    if eligible.is_empty() {
        return eligible;
    }
    let mut claimed: HashSet<String> = HashSet::new();
    if let Ok(mut stmt) =
        conn.prepare("SELECT event_id FROM special_event_claims WHERE player_id = ?1")
    {
        if let Ok(rows) = stmt.query_map(params![player_id], |r| r.get::<_, String>(0)) {
            for id in rows.flatten() {
                claimed.insert(id);
            }
        }
    }
    eligible
        .into_iter()
        .filter(|e| !claimed.contains(e.id))
        .collect()
}

// ponytail: derived from run_history (no schema migration, instant backfill); signed backup export caps run_history at MAX_BACKUP_RUNS (500) — persist a counter on player_cats if 500+ run backup restores matter.
pub(crate) fn cat_run_counts(conn: &Connection, player_id: &str) -> HashMap<String, u32> {
    let mut out = HashMap::new();
    if let Ok(mut stmt) = conn.prepare(
        "SELECT cat_id, COUNT(*) FROM run_history
         WHERE player_id = ?1 AND net_wpm > 0 AND accuracy >= 50.0
         GROUP BY cat_id",
    ) {
        if let Ok(rows) = stmt.query_map(params![player_id], |r| {
            Ok((r.get::<_, String>(0)?, r.get::<_, u32>(1)?))
        }) {
            for row in rows.flatten() {
                out.insert(row.0, row.1);
            }
        }
    }
    out
}

fn compute_house_bonus_pct(cats: &[OwnedCat], house_tier: u8) -> u32 {
    let cap = catalog::find_house_tier(house_tier)
        .map(|t| t.capacity)
        .unwrap_or(4);
    let sum: u32 = cats
        .iter()
        .filter(|c| c.in_house)
        .take(cap)
        .filter_map(|c| {
            catalog::find_cat(&c.cat_id)
                .map(|def| def.rarity.house_bonus_pct().saturating_add(c.friendship_bonus_pct))
        })
        .sum();
    sum.min(MAX_HOUSE_BONUS_PCT)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn utc_date_formatting_handles_epoch_and_leap_years() {
        assert_eq!(format_utc_date(0), "1970-01-01");
        assert_eq!(format_utc_date(19_782), "2024-02-29");
        assert_eq!(format_utc_date(20_803), "2026-12-16");
    }

    #[test]
    fn guest_seed_sync_code_and_multi_device_sessions_work() {
        let db = Db::open_in_memory().unwrap();
        let (pid, tok1) = db.create_guest().unwrap();
        assert_eq!(db.resolve_session(&tok1).as_deref(), Some(pid.as_str()));

        let prof = db.get_profile(&pid, 20_803).unwrap();
        assert!(prof.nickname.starts_with("Guest-Neko-"));
        assert!(prof.nickname.len() <= 16);
        assert_eq!(prof.points, 150);
        assert_eq!(prof.cats.len(), 1);
        assert_eq!(prof.cats[0].cat_id, "mochi");
        assert!(prof.cats[0].in_house);
        assert_eq!(prof.house_bonus_pct, 1);
        assert_eq!(prof.placements.len(), 2);

        // Generate 16-char sync code and link a second device without invalidating session 1
        let code = db.generate_sync_code(&pid, Some(&tok1)).unwrap();
        assert!(code.starts_with("NEKO-"));
        assert_eq!(code.len(), 24); // NEKO-XXXX-XXXX-XXXX-XXXX
        assert!(db.get_profile(&pid, 20_803).unwrap().is_synced);
        // Plaintext sync_code must never be stored in SQLite (only sync_hash)
        let stored_plain: Option<String> = db
            .lock_read()
            .query_row("SELECT sync_code FROM players WHERE id = ?1", params![pid], |r| r.get(0))
            .unwrap();
        assert!(stored_plain.is_none());
        let (pid2, tok2) = db.link_sync_code(&code.to_lowercase(), None).unwrap();
        assert_eq!(pid2, pid);
        let stored_after_link: Option<String> = db
            .lock_read()
            .query_row("SELECT sync_code FROM players WHERE id = ?1", params![pid], |r| r.get(0))
            .unwrap();
        assert!(stored_after_link.is_none());
        assert_eq!(db.resolve_session(&tok1).as_deref(), Some(pid.as_str()));
        assert_eq!(db.resolve_session(&tok2).as_deref(), Some(pid.as_str()));
        assert!(db.link_sync_code("NEKO-XXXX-XXXX-XXXX-XXXX", None).is_err());
    }

    fn log(source: &'static str, duration_secs: u16, net_wpm: u32, accuracy: f64) -> RunLogInput<'static> {
        RunLogInput {
            source,
            mode: None,
            duration_secs,
            net_wpm,
            raw_wpm: net_wpm + 3,
            accuracy,
            laps: 1.2,
            cat_id: None,
        }
    }

    #[test]
    fn rewards_apply_house_bonus_daily_streak_and_log_filtered_stats() {
        let db = Db::open_in_memory().unwrap();
        let (pid, _) = db.create_guest().unwrap();

        // Day 1: 100 base + 1% house (1) + 30 daily = 131
        let r1 = db.credit_run_reward(&pid, 100, log("solo", 30, 80, 96.0), 20_800).unwrap();
        assert_eq!(r1.streak_days, 1);
        assert_eq!(r1.daily_bonus_points, 30);
        assert_eq!(r1.house_bonus_points, 1);
        assert_eq!(r1.points_awarded, 131);

        // Same day repeat run (60s battle): no duplicate daily bonus
        let r1b = db.credit_run_reward(&pid, 100, log("battle", 60, 85, 98.0), 20_800).unwrap();
        assert_eq!(r1b.daily_bonus_points, 0);
        assert_eq!(r1b.streak_days, 1);

        // Day 2 consecutive: streak 2, +45 daily bonus
        let r2 = db.credit_run_reward(&pid, 100, log("solo", 30, 90, 99.0), 20_801).unwrap();
        assert_eq!(r2.streak_days, 2);
        assert_eq!(r2.daily_bonus_points, 45);

        // Low-accuracy run does not trigger daily or award points
        let bad = db.credit_run_reward(&pid, 0, log("solo", 30, 10, 35.0), 20_802).unwrap();
        assert_eq!(bad.points_awarded, 0);
        assert_eq!(bad.daily_bonus_points, 0);

        // Missed a day (jump to 20_804): profile reports 0 live streak, best_streak=2
        let stale = db.get_profile(&pid, 20_804).unwrap();
        assert_eq!(stale.streak_days, 0);
        assert_eq!(stale.best_streak, 2);
        assert!(!stale.daily_claimed_today);

        // Next valid run resets streak back to 1
        let r3 = db.credit_run_reward(&pid, 50, log("solo", 60, 70, 95.0), 20_804).unwrap();
        assert_eq!(r3.streak_days, 1);
        assert_eq!(r3.daily_bonus_points, 30);

        // Filtered stats & daily heatmap check
        let all = db.get_stats(&pid, None, None).unwrap();
        assert_eq!(all.summary.total_runs, 5);
        assert_eq!(all.summary.best_wpm, 90);
        assert_eq!(all.daily_activity.get(&all.today_utc).copied(), Some(5));
        let battle_only = db.get_stats(&pid, None, Some("battle")).unwrap();
        assert_eq!(battle_only.summary.total_runs, 1);
        assert_eq!(battle_only.runs[0].net_wpm, 85);
        let only_60 = db.get_stats(&pid, Some(60), None).unwrap();
        assert_eq!(only_60.summary.total_runs, 2);
    }

    #[test]
    fn gacha_house_upgrades_decor_and_layout_validation_work() {
        let db = Db::open_in_memory().unwrap();
        let (pid, _) = db.create_guest().unwrap();

        // Starter 150 pts affords 1x pull, not 5x pull
        assert!(db.pull_gacha(&pid, 5).is_err());
        let p1 = db.pull_gacha(&pid, 1).unwrap();
        assert_eq!(p1.pulls.len(), 1);

        // Fund player with enough points even when 0 gacha duplicates refund (675 + 120 + 60 + 100 + 400 = 1355)
        db.credit_run_reward(&pid, 1600, log("solo", 30, 90, 99.0), 20_800).unwrap();
        let p5 = db.pull_gacha(&pid, 5).unwrap();
        assert_eq!(p5.pulls.len(), 5);
        assert!(p5.pulls.iter().any(|c| c.rarity != Rarity::Common));

        // Buy wall theme once -> duplicate buy rejected
        db.buy_decor(&pid, "wall", "matcha").unwrap();
        assert!(db.buy_decor(&pid, "wall", "matcha").is_err());

        // Buy extra cushion -> multiples allowed
        db.buy_decor(&pid, "item", "cushion").unwrap();
        db.buy_decor(&pid, "item", "window").unwrap();

        // Reject out-of-bounds floor placement on Tier 0 (6x3)
        let bad_oob = vec![Placement {
            item_id: "cushion".into(),
            zone: "floor".into(),
            gx: 7,
            gy: 0,
        }];
        assert!(db.save_house_layout(&pid, "matcha", "oak", &bad_oob).is_err());

        // Upgrade Tier 0 -> Tier 1 (8x3, 7 cats) unlocks gx = 7!
        let (tier, _) = db.upgrade_house(&pid).unwrap();
        assert_eq!(tier, 1);
        let ok_layout = vec![
            Placement { item_id: "cushion".into(), zone: "floor".into(), gx: 7, gy: 0 },
            Placement { item_id: "cushion".into(), zone: "floor".into(), gx: 1, gy: 1 },
            Placement { item_id: "window".into(), zone: "wall".into(), gx: 2, gy: 0 },
        ];
        db.save_house_layout(&pid, "matcha", "oak", &ok_layout).unwrap();

        // Placing 3 cushions when only 2 owned fails
        let too_many = vec![
            Placement { item_id: "cushion".into(), zone: "floor".into(), gx: 0, gy: 0 },
            Placement { item_id: "cushion".into(), zone: "floor".into(), gx: 1, gy: 0 },
            Placement { item_id: "cushion".into(), zone: "floor".into(), gx: 2, gy: 0 },
        ];
        assert!(db.save_house_layout(&pid, "matcha", "oak", &too_many).is_err());
    }

    #[test]
    fn cat_accessories_outfits_and_per_cat_stats_work() {
        let db = Db::open_in_memory().unwrap();
        let (pid, _) = db.create_guest().unwrap();
        db.credit_run_reward(&pid, 500, log("solo", 30, 80, 96.0), 20_800).unwrap();
        db.credit_run_reward(&pid, 100, log("battle", 60, 100, 98.0), 20_800).unwrap();

        // Buying a hat & necklace succeeds; duplicate buy rejected
        let pts_after_hat = db.buy_accessory(&pid, "beanie").unwrap();
        assert!(db.buy_accessory(&pid, "beanie").is_err());
        let pts_after_neck = db.buy_accessory(&pid, "bell_collar").unwrap();
        assert_eq!(pts_after_hat - pts_after_neck, 100);

        // Slot mismatch & unowned accessories rejected
        assert!(db.set_cat_outfit(&pid, "mochi", Some("bell_collar"), None).is_err());
        assert!(db.set_cat_outfit(&pid, "mochi", None, Some("beanie")).is_err());
        assert!(db.set_cat_outfit(&pid, "mochi", Some("royal_crown"), None).is_err());
        assert!(db.set_cat_outfit(&pid, "sora", Some("beanie"), None).is_err());

        // Equipping owned hat + necklace persists on profile & get_cat_outfit
        db.set_cat_outfit(&pid, "mochi", Some("beanie"), Some("bell_collar")).unwrap();
        assert_eq!(
            db.get_cat_outfit(&pid, "mochi"),
            (Some("beanie".to_string()), Some("bell_collar".to_string()))
        );
        let prof = db.get_profile(&pid, 20_800).unwrap();
        assert_eq!(prof.owned_accessories, vec!["beanie", "bell_collar"]);
        assert_eq!(prof.cats[0].hat_id.as_deref(), Some("beanie"));
        assert_eq!(prof.cats[0].necklace_id.as_deref(), Some("bell_collar"));

        // Per-cat typing stats aggregate cleanly from run_history
        let stats = db.get_cat_stats(&pid).unwrap();
        let mochi = stats.get("mochi").unwrap();
        assert_eq!(mochi.runs, 2);
        assert_eq!(mochi.avg_wpm, 90.0);
        assert_eq!(mochi.best_wpm, 100);
        assert_eq!(mochi.avg_accuracy, 97.0);

        // Exclusive Journey reward cannot be purchased in shop
        assert!(db.buy_accessory(&pid, "traveler_cap").is_err());

        // Christmas event accessories can be bought and worn together (hat + necklace slots)
        db.credit_run_reward(&pid, 500, log("solo", 30, 80, 96.0), 20_800).unwrap();
        let pts_before_xmas = db.get_profile(&pid, 20_800).unwrap().points;
        let pts_after_sh = db.buy_accessory(&pid, "santa_hat").unwrap();
        assert_eq!(pts_before_xmas - pts_after_sh, 180);
        let pts_after_sb = db.buy_accessory(&pid, "santa_beard").unwrap();
        assert_eq!(pts_after_sh - pts_after_sb, 150);
        db.set_cat_outfit(&pid, "mochi", Some("santa_hat"), Some("santa_beard")).unwrap();
        assert_eq!(
            db.get_cat_outfit(&pid, "mochi"),
            (Some("santa_hat".to_string()), Some("santa_beard".to_string()))
        );
    }

    #[test]
    fn story_journey_progression_first_clear_bonus_and_exclusive_unlock_work() {
        let db = Db::open_in_memory().unwrap();
        let (pid, _) = db.create_guest().unwrap();
        assert!(db.is_chapter_unlocked(&pid, 1));
        assert!(!db.is_chapter_unlocked(&pid, 2));

        // First clear of Ch. 1 grants +80 bonus and unlocks Ch. 2
        let c1 = db.record_story_clear(&pid, 1, 2, 38, 80, None).unwrap();
        assert!(c1.first_clear);
        assert_eq!(c1.bonus_points, 80);
        assert_eq!(c1.total_points, 230);
        assert!(db.is_chapter_unlocked(&pid, 2));

        // Replaying Ch. 1 updates best stars/wpm without double-awarding first-clear bonus
        let c1b = db.record_story_clear(&pid, 1, 3, 52, 80, None).unwrap();
        assert!(!c1b.first_clear);
        assert_eq!(c1b.bonus_points, 0);
        assert_eq!(c1b.total_points, 230);

        // Clearing Ch. 8 unlocks exclusive traveler_cap into player_accessories
        let c8 = db
            .record_story_clear(&pid, 8, 3, 95, 300, Some("traveler_cap"))
            .unwrap();
        assert_eq!(c8.unlocked_accessory, Some("traveler_cap"));
        assert_eq!(c8.total_points, 530);

        // Player can now equip traveler_cap on mochi
        db.set_cat_outfit(&pid, "mochi", Some("traveler_cap"), None).unwrap();
        let prof = db.get_profile(&pid, 20_800).unwrap();
        assert_eq!(prof.story_progress.len(), 2);
        assert_eq!(prof.story_progress[0].best_stars, 3);
        assert_eq!(prof.story_progress[0].best_wpm, 52);
        assert!(prof.owned_accessories.contains(&"traveler_cap".to_string()));
    }

    #[test]
    fn hmac_sha256_matches_rfc4231_and_option_c_backup_blocks_tampering_and_savescum() {
        // RFC 4231 Test Case 1 verification
        let rfc_secret = BackupSecret::from_bytes(vec![0x0bu8; 20]);
        assert_eq!(
            rfc_secret.sign_hex(b"Hi There"),
            "b0344c61d8db38535ca8afceaf0bf12b881dc200c9833da726e9376c2e32cff7"
        );
        assert!(rfc_secret.verify_hex(
            b"Hi There",
            "b0344c61d8db38535ca8afceaf0bf12b881dc200c9833da726e9376c2e32cff7"
        ));
        assert!(!rfc_secret.verify_hex(
            b"Hi There!",
            "b0344c61d8db38535ca8afceaf0bf12b881dc200c9833da726e9376c2e32cff7"
        ));

        let secret = BackupSecret::from_bytes(b"test-super-secret-key".to_vec());
        let db1 = Db::open_in_memory().unwrap();
        let (pid, tok1) = db1.create_guest().unwrap();
        db1.update_profile(&pid, Some("SoraFan"), None).unwrap();
        db1.credit_run_reward(
            &pid,
            400,
            RunLogInput {
                source: "solo",
                mode: None,
                duration_secs: 30,
                net_wpm: 88,
                raw_wpm: 90,
                accuracy: 98.0,
                laps: 2.0,
                cat_id: None,
            },
            20_800,
        )
        .unwrap();
        db1.buy_accessory(&pid, "beanie").unwrap();
        db1.set_cat_outfit(&pid, "mochi", Some("beanie"), None).unwrap();
        db1.record_story_clear(&pid, 1, 3, 88, 80, None).unwrap();

        let (backup, nick) = db1.export_signed_backup(&pid, &secret).unwrap();
        assert_eq!(nick, "SoraFan");

        // Tampering even 1 digit in payload fails signature check
        let mut tampered = backup.clone();
        tampered.payload = tampered.payload.replacen("SoraFan", "Hacker99", 1);
        assert_eq!(
            db1.restore_signed_backup(&tampered, &secret, None).unwrap_err(),
            "invalid or tampered backup file"
        );

        // Wrong server secret fails signature check
        let wrong_secret = BackupSecret::from_bytes(b"different-secret".to_vec());
        assert_eq!(
            db1.restore_signed_backup(&backup, &wrong_secret, None).unwrap_err(),
            "invalid or tampered backup file"
        );

        // Anti-save-scum: player spends points after exporting, then tries re-importing old backup
        let pts_before_pull = db1.get_profile(&pid, 20_800).unwrap().points;
        db1.pull_gacha(&pid, 1).unwrap();
        let pts_after_pull = db1.get_profile(&pid, 20_800).unwrap().points;
        assert!(pts_after_pull < pts_before_pull);

        let (relinked_pid, tok2, mode) = db1
            .restore_signed_backup(&backup, &secret, Some(&tok1))
            .unwrap();
        assert_eq!(mode, RestoreMode::Relinked);
        assert_eq!(relinked_pid, pid);
        assert!(db1.resolve_session(&tok1).is_none());
        assert_eq!(db1.resolve_session(&tok2).as_deref(), Some(pid.as_str()));
        // Live post-pull points remain intact — NO rollback!
        assert_eq!(db1.get_profile(&pid, 20_800).unwrap().points, pts_after_pull);

        // Disaster recovery: restoring into a brand-new empty DB recreates everything intact!
        let db2 = Db::open_in_memory().unwrap();
        let (restored_pid, tok3, mode2) = db2.restore_signed_backup(&backup, &secret, None).unwrap();
        assert_eq!(mode2, RestoreMode::Restored);
        assert_eq!(restored_pid, pid);
        assert_eq!(db2.resolve_session(&tok3).as_deref(), Some(pid.as_str()));

        let prof2 = db2.get_profile(&pid, 20_800).unwrap();
        assert_eq!(prof2.nickname, "SoraFan");
        assert_eq!(prof2.points, pts_before_pull);
        assert!(prof2.owned_accessories.contains(&"beanie".to_string()));
        assert_eq!(prof2.cats[0].hat_id.as_deref(), Some("beanie"));
        assert_eq!(prof2.story_progress.len(), 1);
        assert_eq!(prof2.story_progress[0].best_stars, 3);
        let stats2 = db2.get_stats(&pid, None, None).unwrap();
        assert_eq!(stats2.runs.len(), 1);
        assert_eq!(stats2.runs[0].net_wpm, 88);
    }

    #[test]
    fn leaderboard_ranks_wpm_tests_and_points_spent_across_periods() {
        let db = Db::open_in_memory().unwrap();
        let today = utc_days_now();
        let (p1, _) = db.create_guest().unwrap();
        let (p2, _) = db.create_guest().unwrap();
        db.update_profile(&p1, Some("SpeedCat"), None).unwrap();
        db.update_profile(&p2, Some("ShopCat"), None).unwrap();

        // p1 gets higher WPM (110 vs 75) and 1 test
        db.credit_run_reward(&p1, 120, log("solo", 30, 110, 98.5), today).unwrap();
        // p2 runs 3 tests (wins test count) and spends 300+ pts on gacha + beanie
        db.credit_run_reward(&p2, 200, log("solo", 30, 75, 95.0), today).unwrap();
        db.credit_run_reward(&p2, 200, log("solo", 60, 72, 96.0), today).unwrap();
        db.credit_run_reward(&p2, 200, log("solo", 30, 70, 94.0), today).unwrap();
        db.pull_gacha(&p2, 1).unwrap(); // 150 spent
        db.buy_accessory(&p2, "beanie").unwrap(); // 80 spent -> 230 total spent
        db.set_cat_outfit(&p2, "mochi", Some("beanie"), None).unwrap();

        let wpm_board = db.get_leaderboard("wpm", "day", Some(&p2), today).unwrap();
        assert_eq!(wpm_board.entries.len(), 2);
        assert_eq!(wpm_board.entries[0].nickname, "SpeedCat");
        assert_eq!(wpm_board.entries[0].value, 110);
        assert_eq!(wpm_board.entries[1].nickname, "ShopCat");
        assert!(wpm_board.entries[1].is_you);
        assert_eq!(wpm_board.entries[1].hat_id.as_deref(), Some("beanie"));
        assert_eq!(wpm_board.me.as_ref().unwrap().rank, 2);

        let tests_board = db.get_leaderboard("tests", "week", Some(&p1), today).unwrap();
        assert_eq!(tests_board.entries[0].nickname, "ShopCat");
        assert_eq!(tests_board.entries[0].value, 3);
        assert_eq!(tests_board.entries[1].nickname, "SpeedCat");
        assert_eq!(tests_board.entries[1].value, 1);

        let spent_board = db.get_leaderboard("spent", "all", Some(&p2), today).unwrap();
        assert_eq!(spent_board.entries.len(), 1);
        assert_eq!(spent_board.entries[0].nickname, "ShopCat");
        assert_eq!(spent_board.entries[0].value, 230);
        assert_eq!(spent_board.entries[0].secondary, "2 purchases");

        // Solo train PB (duration_secs = 0, mode = Some("train")) labels as "train", not "story"
        let (p3, _) = db.create_guest().unwrap();
        db.update_profile(&p3, Some("TrainCat"), None).unwrap();
        db.credit_run_reward(
            &p3,
            90,
            RunLogInput {
                source: "solo",
                mode: Some("train"),
                duration_secs: 0,
                net_wpm: 125,
                raw_wpm: 125,
                accuracy: 99.0,
                laps: 0.0,
                cat_id: None,
            },
            today,
        )
        .unwrap();
        let wpm_after = db.get_leaderboard("wpm", "day", Some(&p3), today).unwrap();
        assert_eq!(wpm_after.entries[0].nickname, "TrainCat");
        assert_eq!(wpm_after.entries[0].secondary, "99.0% acc · train");
    }

    #[test]
    fn event_race_condition_grace_window_and_backup_guard() {
        use rand::rngs::StdRng;
        use rand::SeedableRng;
        use std::sync::Barrier;
        use std::thread;

        let db = Arc::new(Db::open_in_memory().unwrap());
        let (p1, _) = db.create_guest().unwrap();
        let (p2, _) = db.create_guest().unwrap();
        db.update_profile(&p1, Some("Alice"), None).unwrap();
        db.update_profile(&p2, Some("Bob"), None).unwrap();
        {
            let conn = db.conn.lock().unwrap();
            conn.execute("UPDATE players SET points = 500 WHERE id IN (?1, ?2)", params![p1, p2]).unwrap();
        }

        // Before claim: leaderboard reports active_event with claimed_by = None
        let lb_before = db.get_leaderboard("wpm", "all", Some(&p1), 20_800).unwrap();
        assert_eq!(lb_before.active_event.as_ref().unwrap().id, "xmas-2026");
        assert!(lb_before.active_event.as_ref().unwrap().claimed_by.is_none());

        // True concurrent 2-thread race synchronized between roll and claim lock
        let barrier = Arc::new(Barrier::new(2));
        let mut handles = Vec::new();
        for (pid, seed) in [(p1.clone(), 1u64), (p2.clone(), 2u64)] {
            let db_c = Arc::clone(&db);
            let b_c = Arc::clone(&barrier);
            handles.push(thread::spawn(move || {
                let mut rng = StdRng::seed_from_u64(seed);
                let res = db_c
                    .pull_gacha_inner(&pid, 1, None, 1_000, Some(10_000), &mut rng, || {
                        b_c.wait();
                    })
                    .unwrap();
                (pid, res)
            }));
        }
        let results: Vec<(String, GachaPullResponse)> =
            handles.into_iter().map(|h| h.join().unwrap()).collect();
        let (winner_id, winner_res) = results.iter().find(|(_, r)| r.event_race_loss.is_none()).unwrap();
        let (loser_id, loser_res) = results.iter().find(|(_, r)| r.event_race_loss.is_some()).unwrap();
        let winner_nick = if winner_id == &p1 { "Alice" } else { "Bob" };

        assert_eq!(winner_res.pulls[0].cat_id, "santa");
        assert!(winner_res.pulls[0].is_new);
        assert!(!winner_res.pulls[0].event_race_lost);
        assert_eq!(winner_res.total_points, 350);

        let loss = loser_res.event_race_loss.as_ref().unwrap();
        assert_eq!(loss.event_id, "xmas-2026");
        assert_eq!(loss.cat_id, "santa");
        assert_eq!(loss.winner_nickname, winner_nick);
        assert_eq!(loss.compensation_points, 2_000);
        assert!(loser_res.pulls[0].event_race_lost);
        assert_eq!(loser_res.total_points, 2_350);

        let winner_prof = db.get_profile(winner_id, 20_800).unwrap();
        let loser_prof = db.get_profile(loser_id, 20_800).unwrap();
        assert!(winner_prof.cats.iter().any(|c| c.cat_id == "santa"));
        assert!(!loser_prof.cats.iter().any(|c| c.cat_id == "santa"));
        let claim_count: i64 = db
            .conn
            .lock()
            .unwrap()
            .query_row("SELECT COUNT(*) FROM event_claims", [], |r| r.get(0))
            .unwrap();
        assert_eq!(claim_count, 1);

        // Leaderboard exposes winner + is_you
        let lb_w = db.get_leaderboard("wpm", "all", Some(winner_id), 20_800).unwrap();
        let cb_w = lb_w.active_event.unwrap().claimed_by.unwrap();
        assert_eq!(cb_w.nickname, winner_nick);
        assert_eq!(cb_w.is_you, Some(true));
        let lb_l = db.get_leaderboard("wpm", "all", Some(loser_id), 20_800).unwrap();
        assert_eq!(lb_l.active_event.unwrap().claimed_by.unwrap().is_you, Some(false));
        let lb_a = db.get_leaderboard("wpm", "all", None, 20_800).unwrap();
        assert_eq!(lb_a.active_event.unwrap().claimed_by.unwrap().is_you, Some(false));

        // 5-second grace window: within 5s with expected_event_id -> compensated
        let (p3, _) = db.create_guest().unwrap();
        let (p4, _) = db.create_guest().unwrap();
        db.conn.lock().unwrap().execute("UPDATE players SET points = 500 WHERE id IN (?1, ?2)", params![p3, p4]).unwrap();
        let mut rng = StdRng::seed_from_u64(3);
        let r3 = db.pull_gacha_inner(&p3, 1, Some("xmas-2026"), 1_004, Some(10_000), &mut rng, || {}).unwrap();
        assert!(r3.event_race_loss.is_some());
        assert_eq!(r3.total_points, 2_350);

        // Without expected_event_id -> normal roll
        let r4a = db.pull_gacha_inner(&p4, 1, None, 1_004, Some(10_000), &mut rng, || {}).unwrap();
        assert!(r4a.event_race_loss.is_none());
        assert_ne!(r4a.pulls[0].cat_id, "santa");

        // After 5s window -> normal roll
        let r4b = db.pull_gacha_inner(&p4, 1, Some("xmas-2026"), 1_006, Some(10_000), &mut rng, || {}).unwrap();
        assert!(r4b.event_race_loss.is_none());
        assert_ne!(r4b.pulls[0].cat_id, "santa");

        // Winner cannot trigger compensation within 5s
        let rw = db.pull_gacha_inner(winner_id, 1, Some("xmas-2026"), 1_002, Some(10_000), &mut rng, || {}).unwrap();
        assert!(rw.event_race_loss.is_none());
        assert_ne!(rw.pulls[0].cat_id, "santa");

        // Same-player double-click: 1 claim, 1 dupe refund, no event_race_loss
        let db_dc = Arc::new(Db::open_in_memory().unwrap());
        let (pd, _) = db_dc.create_guest().unwrap();
        db_dc.conn.lock().unwrap().execute("UPDATE players SET points = 1000 WHERE id = ?1", params![pd]).unwrap();
        let b2 = Arc::new(Barrier::new(2));
        let mut hs2 = Vec::new();
        for seed in [10u64, 11u64] {
            let db_c = Arc::clone(&db_dc);
            let b_c = Arc::clone(&b2);
            let pd_c = pd.clone();
            hs2.push(thread::spawn(move || {
                let mut rng = StdRng::seed_from_u64(seed);
                db_c.pull_gacha_inner(&pd_c, 1, None, 2_000, Some(10_000), &mut rng, || { b_c.wait(); }).unwrap()
            }));
        }
        let dc_res: Vec<GachaPullResponse> = hs2.into_iter().map(|h| h.join().unwrap()).collect();
        assert!(dc_res.iter().all(|r| r.event_race_loss.is_none()));
        assert_eq!(dc_res.iter().filter(|r| r.pulls[0].is_new).count(), 1);
        assert_eq!(dc_res.iter().filter(|r| !r.pulls[0].is_new && r.pulls[0].refund_points == 2_000).count(), 1);

        // Broke player cannot claim event_claims
        let db_br = Db::open_in_memory().unwrap();
        let (pb, _) = db_br.create_guest().unwrap();
        db_br.conn.lock().unwrap().execute("UPDATE players SET points = 100 WHERE id = ?1", params![pb]).unwrap();
        assert_eq!(
            db_br.pull_gacha_inner(&pb, 1, None, 3_000, Some(10_000), &mut rng, || {}).unwrap_err(),
            "not enough Neko Points"
        );
        let br_cnt: i64 = db_br.conn.lock().unwrap().query_row("SELECT COUNT(*) FROM event_claims", [], |r| r.get(0)).unwrap();
        assert_eq!(br_cnt, 0);

        // 100x pull deducts 13_500 pts, guarantees 2 rare+ & 1 epic+, and rejects invalid count
        assert_eq!(db_br.pull_gacha(&pb, 10).unwrap_err(), "count must be 1, 5, or 100");
        db_br.conn.lock().unwrap().execute("UPDATE players SET points = 20000 WHERE id = ?1", params![pb]).unwrap();
        let r100 = db_br.pull_gacha_inner(&pb, 100, None, 3_100, Some(0), &mut rng, || {}).unwrap();
        assert_eq!(r100.pulls.len(), 100);
        assert_eq!(r100.total_points, 20_000 - 13_500 + r100.total_refund);
        assert!(r100.pulls.iter().filter(|p| !matches!(p.rarity, Rarity::Common | Rarity::Rare)).count() >= 1);
        assert!(r100.pulls.iter().filter(|p| p.rarity != Rarity::Common).count() >= 3);

        // Backup restore guard: conflict skips santa & resets active_cat_id; empty DB re-populates event_claims
        let secret = BackupSecret::from_bytes(b"test-secret".to_vec());
        db.update_profile(winner_id, None, Some("santa")).unwrap();
        let (winner_backup, _) = db.export_signed_backup(winner_id, &secret).unwrap();

        let db_conflict = Db::open_in_memory().unwrap();
        let (other_id, _) = db_conflict.create_guest().unwrap();
        db_conflict.pull_gacha_inner(&other_id, 1, None, 4_000, Some(10_000), &mut rng, || {}).unwrap();
        db_conflict.restore_signed_backup(&winner_backup, &secret, None).unwrap();
        let restored_prof = db_conflict.get_profile(winner_id, 20_800).unwrap();
        assert_eq!(restored_prof.active_cat_id, "mochi");
        assert!(!restored_prof.cats.iter().any(|c| c.cat_id == "santa"));
        assert!(restored_prof.cats.iter().any(|c| c.cat_id == "mochi"));
        let claim_owner: String = db_conflict.conn.lock().unwrap().query_row(
            "SELECT player_id FROM event_claims WHERE cat_id = 'santa'", [], |r| r.get(0),
        ).unwrap();
        assert_eq!(claim_owner, other_id);

        let db_empty = Db::open_in_memory().unwrap();
        db_empty.restore_signed_backup(&winner_backup, &secret, None).unwrap();
        let restored_owner: String = db_empty.conn.lock().unwrap().query_row(
            "SELECT player_id FROM event_claims WHERE cat_id = 'santa'", [], |r| r.get(0),
        ).unwrap();
        assert_eq!(restored_owner, *winner_id);
        assert_eq!(db_empty.get_profile(winner_id, 20_800).unwrap().active_cat_id, "santa");
    }

    #[test]
    fn friendship_adds_one_pct_per_hundred_runs_in_house_up_to_cap() {
        let db = Db::open_in_memory().unwrap();
        let (pid, _) = db.create_guest().unwrap();
        let insert_runs = |cat_id: &str, n: usize| {
            let conn = db.conn.lock().unwrap();
            let mut stmt = conn
                .prepare(
                    "INSERT INTO run_history (player_id, source, mode, duration_secs, net_wpm, raw_wpm, accuracy, laps, cat_id, points_awarded, created_at)
                     VALUES (?1, 'solo', 'free', 30, 60, 60, 98.0, 1.0, ?2, 50, 1000)",
                )
                .unwrap();
            for _ in 0..n {
                stmt.execute(params![pid, cat_id]).unwrap();
            }
        };

        // 0 and 99 runs -> still base +1% for Mochi
        assert_eq!(db.get_profile(&pid, 20_800).unwrap().house_bonus_pct, 1);
        insert_runs("mochi", 99);
        let p99 = db.get_profile(&pid, 20_800).unwrap();
        assert_eq!(p99.house_bonus_pct, 1);
        assert_eq!(p99.cats[0].runs, 99);
        assert_eq!(p99.cats[0].friendship_bonus_pct, 0);

        // 100 runs -> +1% base + 1% friendship = +2% across profile, set_house_cats, and credit_run_reward
        insert_runs("mochi", 1);
        let p100 = db.get_profile(&pid, 20_800).unwrap();
        assert_eq!(p100.house_bonus_pct, 2);
        assert_eq!(p100.cats[0].friendship_bonus_pct, 1);
        assert_eq!(db.set_house_cats(&pid, &["mochi".to_string()]).unwrap(), 2);
        let outcome = db.credit_run_reward(&pid, 100, log("solo", 30, 60, 98.0), 20_800).unwrap();
        assert_eq!(outcome.house_bonus_pct, 2);
        assert_eq!(outcome.house_bonus_points, 2);

        // Unplaced cat does not contribute friendship bonus
        assert_eq!(db.set_house_cats(&pid, &[]).unwrap(), 0);
        assert_eq!(db.get_profile(&pid, 20_800).unwrap().house_bonus_pct, 0);

        // 250 total runs (101 so far + 149) -> +2% friendship (+3% total)
        insert_runs("mochi", 149);
        assert_eq!(db.set_house_cats(&pid, &["mochi".to_string()]).unwrap(), 3);

        // Global MAX_HOUSE_BONUS_PCT (50%) cap is respected
        let mut fake = db.get_profile(&pid, 20_800).unwrap().cats;
        fake[0].friendship_bonus_pct = 99;
        assert_eq!(compute_house_bonus_pct(&fake, 0), MAX_HOUSE_BONUS_PCT);
    }

    #[test]
    fn open_file_db_sets_wal_pragmas_user_version_and_reader_conn() {
        let mut path = env::temp_dir();
        path.push(format!("neko-type-scale-test-{}.db", gen_hex_token(8)));
        let cleanup = |p: &Path| {
            let _ = fs::remove_file(p);
            let _ = fs::remove_file(format!("{}-wal", p.display()));
            let _ = fs::remove_file(format!("{}-shm", p.display()));
        };
        cleanup(&path);

        let db = Db::open(&path).unwrap();
        assert!(db.read_conn.is_some());
        {
            let conn = db.conn.lock().unwrap();
            let mode: String = conn.pragma_query_value(None, "journal_mode", |r| r.get(0)).unwrap();
            let sync: i64 = conn.pragma_query_value(None, "synchronous", |r| r.get(0)).unwrap();
            let temp: i64 = conn.pragma_query_value(None, "temp_store", |r| r.get(0)).unwrap();
            let ver: i64 = conn.pragma_query_value(None, "user_version", |r| r.get(0)).unwrap();
            assert_eq!(mode.to_ascii_lowercase(), "wal");
            assert_eq!(sync, 1, "synchronous should be NORMAL (1)");
            assert_eq!(temp, 2, "temp_store should be MEMORY (2)");
            assert_eq!(ver, 8, "user_version should mark legacy migrations done");
        }

        // Writer commit is immediately visible through read_conn
        let (pid, tok) = db.create_guest().unwrap();
        assert_eq!(db.resolve_session(&tok).as_deref(), Some(pid.as_str()));
        assert_eq!(db.get_profile(&pid, utc_days_now()).unwrap().player_id, pid);

        // Re-opening at user_version = 1 skips the legacy 'capu' -> 'sora' full-table UPDATE scan
        {
            let conn = db.conn.lock().unwrap();
            conn.execute("UPDATE players SET active_cat_id = 'capu' WHERE id = ?1", params![pid])
                .unwrap();
        }
        drop(db);
        let db2 = Db::open(&path).unwrap();
        let active: String = db2
            .lock_read()
            .query_row("SELECT active_cat_id FROM players WHERE id = ?1", params![pid], |r| r.get(0))
            .unwrap();
        assert_eq!(active, "capu");
        drop(db2);
        cleanup(&path);
    }

    #[test]
    fn credit_battle_rewards_batches_multiple_players_in_one_call() {
        let db = Db::open_in_memory().unwrap();
        let today = utc_days_now();
        let (p1, _) = db.create_guest().unwrap();
        let (p2, _) = db.create_guest().unwrap();
        let batch = vec![
            BattleRewardInput {
                player_id: p1.clone(),
                base_points: 100,
                source: "battle",
                mode: None,
                duration_secs: 30,
                net_wpm: 90,
                raw_wpm: 95,
                accuracy: 98.0,
                laps: 1.5,
                cat_id: Some("mochi".to_string()),
            },
            BattleRewardInput {
                player_id: p2.clone(),
                base_points: 50,
                source: "battle",
                mode: None,
                duration_secs: 30,
                net_wpm: 0,
                raw_wpm: 0,
                accuracy: 0.0,
                laps: 0.0,
                cat_id: Some("mochi".to_string()),
            },
            BattleRewardInput {
                player_id: "missing-player".to_string(),
                base_points: 50,
                source: "battle",
                mode: None,
                duration_secs: 30,
                net_wpm: 80,
                raw_wpm: 80,
                accuracy: 100.0,
                laps: 1.0,
                cat_id: None,
            },
        ];
        let outcomes = db.credit_battle_rewards(&batch, today);
        assert_eq!(outcomes.len(), 3);
        assert!(outcomes[0].unwrap().points_awarded > 100);
        assert_eq!(outcomes[1].unwrap().points_awarded, 0);
        assert!(outcomes[2].is_none());
        assert_eq!(db.get_profile(&p1, today).unwrap().total_runs, 1);
        assert_eq!(db.get_profile(&p2, today).unwrap().total_runs, 0);
    }

    #[test]
    fn leaderboard_caps_at_50_finds_outside_viewer_and_caches_within_ttl() {
        let db = Db::open_in_memory().unwrap();
        let today = utc_days_now();
        let mut pids = Vec::new();
        for i in 0..55u32 {
            let (pid, _) = db.create_guest().unwrap();
            db.update_profile(&pid, Some(&format!("Cat{i:02}")), None).unwrap();
            db.credit_run_reward(&pid, 50, log("solo", 30, 155 - i, 99.0), today)
                .unwrap();
            pids.push(pid);
        }

        let board = db.get_leaderboard("wpm", "all", Some(&pids[54]), today).unwrap();
        assert_eq!(board.entries.len(), 50);
        assert_eq!(board.entries[0].rank, 1);
        assert_eq!(board.entries[0].value, 155);
        assert_eq!(board.entries[49].rank, 50);
        assert!(board.entries.iter().all(|e| !e.is_you));
        let me = board.me.unwrap();
        assert_eq!(me.rank, 55);
        assert_eq!(me.value, 101);
        assert!(me.is_you);

        // Cached board serves top 50 without picking up new #1 run within TTL, while keeping is_you per viewer
        let (fast, _) = db.create_guest().unwrap();
        db.update_profile(&fast, Some("Rocket"), None).unwrap();

        let ttl = std::time::Duration::from_secs(15);
        let c1 = db.get_leaderboard_cached("wpm", "all", Some(&pids[0]), today, ttl).unwrap();
        assert!(c1.entries[0].is_you);

        db.credit_run_reward(&fast, 50, log("solo", 30, 220, 100.0), today)
            .unwrap();

        let c2 = db.get_leaderboard_cached("wpm", "all", Some(&pids[1]), today, ttl).unwrap();
        assert_eq!(c2.entries[0].value, 155);
        assert!(!c2.entries[0].is_you);
        assert!(c2.entries[1].is_you);

        let fresh = db
            .get_leaderboard_cached("wpm", "all", Some(&fast), today, std::time::Duration::ZERO)
            .unwrap();
        assert_eq!(fresh.entries[0].nickname, "Rocket");
        assert_eq!(fresh.entries[0].value, 220);
    }

    #[test]
    fn event_claims_cache_invalidates_on_claim_and_nickname_update() {
        use rand::rngs::StdRng;
        use rand::SeedableRng;
        let db = Db::open_in_memory().unwrap();
        let (p1, _) = db.create_guest().unwrap();
        db.update_profile(&p1, Some("FirstName"), None).unwrap();

        // Populate cache while unclaimed
        assert!(db.list_events(None, false).iter().find(|e| e.id == "xmas-2026").unwrap().claimed_by.is_none());
        assert!(db.event_claims_cache.lock().unwrap().1.is_some());

        // Claim invalidates cache
        let mut rng = StdRng::seed_from_u64(42);
        db.pull_gacha_inner(&p1, 1, None, 1_000, Some(10_000), &mut rng, || {}).unwrap();
        let ev = db.list_events(Some(&p1), true).into_iter().find(|e| e.id == "xmas-2026").unwrap();
        assert_eq!(ev.claimed_by.as_ref().unwrap().nickname, "FirstName");

        // Nickname update invalidates cache
        db.update_profile(&p1, Some("Renamed"), None).unwrap();
        let ev2 = db.list_events(Some(&p1), true).into_iter().find(|e| e.id == "xmas-2026").unwrap();
        assert_eq!(ev2.claimed_by.as_ref().unwrap().nickname, "Renamed");
    }

    #[test]
    fn default_guest_profile_matches_starter_defaults_without_db_write() {
        let p = default_guest_profile();
        assert!(p.player_id.is_empty());
        assert_eq!(p.points, 150);
        assert_eq!(p.cats.len(), 1);
        assert_eq!(p.cats[0].cat_id, "mochi");
        assert_eq!(p.house_bonus_pct, compute_house_bonus_pct(&p.cats, 0));
        assert_eq!(p.active_badge_id, None);
        assert_eq!(p.badges.len(), 4);
        assert!(p.badges.iter().all(|b| !b.unlocked));
    }

    #[test]
    fn badges_migration_from_v1_adds_column_and_index() {
        let conn = Connection::open_in_memory().unwrap();
        conn.execute_batch(
            "CREATE TABLE players (
                id TEXT PRIMARY KEY,
                sync_hash TEXT UNIQUE,
                nickname TEXT NOT NULL,
                active_cat_id TEXT NOT NULL DEFAULT 'mochi',
                points INTEGER NOT NULL DEFAULT 150,
                house_tier INTEGER NOT NULL DEFAULT 0,
                wall_theme TEXT NOT NULL DEFAULT 'cream',
                floor_theme TEXT NOT NULL DEFAULT 'oak',
                streak_days INTEGER NOT NULL DEFAULT 0,
                best_streak INTEGER NOT NULL DEFAULT 0,
                last_daily_date TEXT,
                total_runs INTEGER NOT NULL DEFAULT 0,
                best_wpm INTEGER NOT NULL DEFAULT 0,
                created_at INTEGER NOT NULL
            );
            CREATE TABLE point_spends (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                player_id TEXT NOT NULL,
                amount INTEGER NOT NULL,
                reason TEXT NOT NULL,
                created_at INTEGER NOT NULL
            );
            PRAGMA user_version = 1;",
        )
        .unwrap();
        Db::init_schema(&conn).unwrap();
        let ver: i64 = conn.pragma_query_value(None, "user_version", |r| r.get(0)).unwrap();
        assert_eq!(ver, 8);
        let idxs: Vec<String> = conn
            .prepare("SELECT name FROM sqlite_master WHERE type = 'index'")
            .unwrap()
            .query_map([], |r| r.get::<_, String>(0))
            .unwrap()
            .flatten()
            .collect();
        for expected in [
            "idx_sessions_player",
            "idx_friendships_requester",
            "idx_point_gift_ledger_recipient",
            "idx_run_history_wpm",
            "idx_run_history_souls_like",
        ] {
            assert!(idxs.iter().any(|n| n == expected), "missing index {expected}");
        }
        let cols: Vec<String> = conn
            .prepare("PRAGMA table_info(players)")
            .unwrap()
            .query_map([], |r| r.get::<_, String>(1))
            .unwrap()
            .flatten()
            .collect();
        assert!(cols.iter().any(|c| c == "active_badge_id"));
        assert!(cols.iter().any(|c| c == "auth_epoch"));
        assert!(cols.iter().any(|c| c == "onboarding_seen"));
        let has_index = |name: &str| -> bool {
            conn.query_row(
                "SELECT 1 FROM sqlite_master WHERE type = 'index' AND name = ?1",
                params![name],
                |_| Ok(true),
            )
            .optional()
            .unwrap()
            .unwrap_or(false)
        };
        assert!(!has_index("idx_point_spends_player"));
        for idx in [
            "idx_point_spends_player_amt",
            "idx_run_history_player_cat",
            "idx_sessions_created_at",
            "idx_paw_mail_unread",
            "idx_point_gift_ledger_day",
        ] {
            assert!(has_index(idx), "missing v3 index {idx}");
        }
    }

    #[test]
    fn badges_unlock_rules_equip_and_cache_invalidation() {
        use rand::rngs::StdRng;
        use rand::SeedableRng;
        let db = Db::open_in_memory().unwrap();
        let today = utc_days_now();
        let (pid, _) = db.create_guest().unwrap();
        db.update_profile(&pid, Some("BadgeCat"), None).unwrap();

        let badge = |id: &str| -> BadgeProgress {
            db.get_profile(&pid, today)
                .unwrap()
                .badges
                .into_iter()
                .find(|b| b.id == id)
                .unwrap()
        };

        // Starter: 1 cat, 1 wall + 1 floor + 2 decor = 4 house parts, 0 shop accessories, 0 spent
        let non_event_total = catalog::CATS.iter().filter(|c| c.rarity != Rarity::Event).count() as u64;
        let non_event_walls_total = catalog::WALL_THEMES.iter().filter(|w| w.event_id.is_none()).count();
        let non_event_floors_total = catalog::FLOOR_THEMES.iter().filter(|f| f.event_id.is_none()).count();
        let non_event_decor_total = catalog::DECOR_ITEMS.iter().filter(|d| d.event_id.is_none()).count();
        let house_total = 1 + (non_event_walls_total + non_event_floors_total + non_event_decor_total) as u64;
        let shop_acc_total = catalog::ACCESSORIES.iter().filter(|a| !a.exclusive && a.event_id.is_none()).count() as u64;
        assert_eq!(badge("cat_master"), BadgeProgress { id: "cat_master", unlocked: false, current: 1, target: non_event_total });
        assert_eq!(badge("architect"), BadgeProgress { id: "architect", unlocked: false, current: 4, target: house_total });
        assert_eq!(badge("completionist"), BadgeProgress { id: "completionist", unlocked: false, current: 5, target: non_event_total + house_total + shop_acc_total });
        assert_eq!(badge("big_spender"), BadgeProgress { id: "big_spender", unlocked: false, current: 0, target: catalog::BIG_SPENDER_THRESHOLD });

        // Reject unknown and locked badges
        assert_eq!(db.update_profile_with_badge(&pid, None, None, Some(Some("nope"))).unwrap_err(), "unknown badge");
        assert_eq!(db.update_profile_with_badge(&pid, None, None, Some(Some("cat_master"))).unwrap_err(), "badge not unlocked");

        // Grant all non-event cats except Prismatic (God) -> still locked; add Prismatic -> unlocks without Santa (Event)
        {
            let conn = db.conn.lock().unwrap();
            for c in catalog::CATS.iter().filter(|c| c.rarity != Rarity::Event && c.rarity != Rarity::God) {
                conn.execute(
                    "INSERT OR IGNORE INTO player_cats (player_id, cat_id, count, in_house, discovered_at) VALUES (?1, ?2, 1, 0, 1)",
                    params![pid, c.id],
                ).unwrap();
            }
        }
        assert!(!badge("cat_master").unlocked);
        {
            let conn = db.conn.lock().unwrap();
            conn.execute(
                "INSERT OR IGNORE INTO player_cats (player_id, cat_id, count, in_house, discovered_at) VALUES (?1, 'prismatic', 1, 0, 1)",
                params![pid],
            ).unwrap();
        }
        assert!(badge("cat_master").unlocked);
        assert!(!badge("completionist").unlocked);

        // Architect: all walls/floors/decor at tier 2 -> still locked; bump to max tier 3 -> unlocks
        {
            let conn = db.conn.lock().unwrap();
            for w in catalog::WALL_THEMES.iter().filter(|w| w.event_id.is_none()) {
                conn.execute("INSERT OR IGNORE INTO player_decor (player_id, item_id, owned_count) VALUES (?1, ?2, 1)", params![pid, format!("wall:{}", w.id)]).unwrap();
            }
            for f in catalog::FLOOR_THEMES.iter().filter(|f| f.event_id.is_none()) {
                conn.execute("INSERT OR IGNORE INTO player_decor (player_id, item_id, owned_count) VALUES (?1, ?2, 1)", params![pid, format!("floor:{}", f.id)]).unwrap();
            }
            for d in catalog::DECOR_ITEMS.iter().filter(|d| d.event_id.is_none()) {
                conn.execute("INSERT OR IGNORE INTO player_decor (player_id, item_id, owned_count) VALUES (?1, ?2, 1)", params![pid, d.id]).unwrap();
            }
            conn.execute("UPDATE players SET house_tier = 2 WHERE id = ?1", params![pid]).unwrap();
        }
        assert!(!badge("architect").unlocked);
        {
            let conn = db.conn.lock().unwrap();
            conn.execute("UPDATE players SET house_tier = 3 WHERE id = ?1", params![pid]).unwrap();
        }
        assert!(badge("architect").unlocked);

        // Completionist: all 14 non-exclusive non-event accessories unlock it without exclusive traveler_cap or event santa_hat/santa_beard
        {
            let conn = db.conn.lock().unwrap();
            for a in catalog::ACCESSORIES.iter().filter(|a| !a.exclusive && a.event_id.is_none()) {
                conn.execute("INSERT OR IGNORE INTO player_accessories (player_id, accessory_id, purchased_at) VALUES (?1, ?2, 1)", params![pid, a.id]).unwrap();
            }
        }
        assert!(badge("completionist").unlocked);

        // Big Spender: 99_999 locked, +1 unlocks, clamps at 100_000
        let now = unix_secs_now();
        {
            let conn = db.conn.lock().unwrap();
            conn.execute("INSERT INTO point_spends (player_id, amount, reason, created_at) VALUES (?1, 99999, 'gacha', ?2)", params![pid, now]).unwrap();
        }
        assert_eq!(badge("big_spender"), BadgeProgress { id: "big_spender", unlocked: false, current: 99_999, target: 100_000 });
        {
            let conn = db.conn.lock().unwrap();
            conn.execute("INSERT INTO point_spends (player_id, amount, reason, created_at) VALUES (?1, 50, 'gacha', ?2)", params![pid, now]).unwrap();
        }
        assert_eq!(badge("big_spender"), BadgeProgress { id: "big_spender", unlocked: true, current: 100_000, target: 100_000 });

        // Populate leaderboard & event caches, then equip badge -> both reflect immediately
        db.credit_run_reward(
            &pid,
            100,
            RunLogInput { source: "solo", mode: None, duration_secs: 30, net_wpm: 90, raw_wpm: 92, accuracy: 99.0, laps: 2.0, cat_id: None },
            today,
        ).unwrap();
        let mut rng = StdRng::seed_from_u64(7);
        db.pull_gacha_inner(&pid, 1, None, now, Some(10_000), &mut rng, || {}).unwrap();
        let ttl = Duration::from_secs(60);
        assert_eq!(db.get_leaderboard_cached("wpm", "all", Some(&pid), today, ttl).unwrap().entries[0].active_badge_id, None);
        assert_eq!(db.list_events(Some(&pid), true)[0].claimed_by.as_ref().unwrap().active_badge_id, None);

        db.update_profile_with_badge(&pid, None, None, Some(Some("completionist"))).unwrap();
        assert_eq!(db.get_active_badge(&pid).as_deref(), Some("completionist"));
        for metric in ["wpm", "tests", "spent"] {
            let lb = db.get_leaderboard_cached(metric, "all", Some(&pid), today, ttl).unwrap();
            assert_eq!(lb.entries[0].active_badge_id.as_deref(), Some("completionist"), "metric={metric}");
        }
        assert_eq!(db.list_events(Some(&pid), true)[0].claimed_by.as_ref().unwrap().active_badge_id.as_deref(), Some("completionist"));

        // Omitted keeps badge; Some(None) unequips
        db.update_profile_with_badge(&pid, Some("BadgeCat2"), None, None).unwrap();
        assert_eq!(db.get_active_badge(&pid).as_deref(), Some("completionist"));
        db.update_profile_with_badge(&pid, None, None, Some(None)).unwrap();
        assert_eq!(db.get_active_badge(&pid), None);
        assert_eq!(db.get_leaderboard_cached("wpm", "all", Some(&pid), today, ttl).unwrap().entries[0].active_badge_id, None);
    }

    #[test]
    fn badges_backup_roundtrip_legacy_and_locked_clear() {
        let secret = BackupSecret::from_bytes(b"badge-backup-test-secret".to_vec());
        let today = utc_days_now();

        // 1. Round-trip unlocked cat_master
        let db1 = Db::open_in_memory().unwrap();
        let (pid, _) = db1.create_guest().unwrap();
        {
            let conn = db1.conn.lock().unwrap();
            for c in catalog::CATS.iter().filter(|c| c.rarity != Rarity::Event) {
                conn.execute("INSERT OR IGNORE INTO player_cats (player_id, cat_id, count, in_house, discovered_at) VALUES (?1, ?2, 1, 0, 1)", params![pid, c.id]).unwrap();
            }
            conn.execute("INSERT INTO point_spends (player_id, amount, reason, created_at) VALUES (?1, 100000, 'gacha', 1)", params![pid]).unwrap();
        }
        db1.update_profile_with_badge(&pid, None, None, Some(Some("cat_master"))).unwrap();
        let (env_cm, _) = db1.export_signed_backup(&pid, &secret).unwrap();

        let db2 = Db::open_in_memory().unwrap();
        let (_, _, mode) = db2.restore_signed_backup(&env_cm, &secret, None).unwrap();
        assert_eq!(mode, RestoreMode::Restored);
        assert_eq!(db2.get_profile(&pid, today).unwrap().active_badge_id.as_deref(), Some("cat_master"));

        // 2. Equipped big_spender clears on restore (point_spends not in backup)
        db1.update_profile_with_badge(&pid, None, None, Some(Some("big_spender"))).unwrap();
        let (env_bs, _) = db1.export_signed_backup(&pid, &secret).unwrap();
        let db3 = Db::open_in_memory().unwrap();
        db3.restore_signed_backup(&env_bs, &secret, None).unwrap();
        assert_eq!(db3.get_profile(&pid, today).unwrap().active_badge_id, None);

        // 3. Legacy payload omitting active_badge_id restores cleanly
        let mut legacy_val: serde_json::Value = serde_json::from_str(&env_cm.payload).unwrap();
        legacy_val.as_object_mut().unwrap().remove("active_badge_id");
        let legacy_payload = serde_json::to_string(&legacy_val).unwrap();
        let legacy_env = SignedBackupEnvelope { v: 1, sig: secret.sign_hex(legacy_payload.as_bytes()), payload: legacy_payload };
        let db4 = Db::open_in_memory().unwrap();
        db4.restore_signed_backup(&legacy_env, &secret, None).unwrap();
        assert_eq!(db4.get_profile(&pid, today).unwrap().active_badge_id, None);

        // 4. Unknown active_badge_id rejected
        let mut bad_data: PlayerBackupData = serde_json::from_str(&env_cm.payload).unwrap();
        bad_data.active_badge_id = Some("bogus".to_string());
        assert_eq!(validate_backup_data(&bad_data).unwrap_err(), "unknown badge in backup");
    }

    #[test]
    fn backup_secret_fails_closed_in_prod_and_gacha_saturates_points() {
        use rand::rngs::StdRng;
        use rand::SeedableRng;
        let missing = Path::new("/nonexistent-neko-dotenv");
        assert!(BackupSecret::load(None, true, missing).is_err());
        assert!(BackupSecret::load(Some("   "), true, missing).is_err());
        assert!(BackupSecret::load(Some("too-short-secret"), true, missing).is_err());
        let ok = BackupSecret::load(Some("a".repeat(32).as_str()), true, missing).unwrap();
        assert_eq!(ok.0.len(), 32);

        // Prod ignores .env file even if present
        let tmp = env::temp_dir().join(format!("neko-dotenv-test-{}.env", std::process::id()));
        fs::write(&tmp, format!("NEKO_BACKUP_SECRET={}\n", "b".repeat(40))).unwrap();
        assert!(BackupSecret::load(None, true, &tmp).is_err());
        let dev_env = BackupSecret::load(None, false, &tmp).unwrap();
        assert_eq!(dev_env.0.len(), 40);
        let _ = fs::remove_file(&tmp);

        // Dev falls back when unset
        let dev_fallback = BackupSecret::load(None, false, missing).unwrap();
        assert_eq!(dev_fallback.0.as_slice(), DEV_BACKUP_SECRET);

        // Points saturate at u32::MAX on event race compensation refund & story clear bonus
        let db = Db::open_in_memory().unwrap();
        let (p1, _) = db.create_guest().unwrap();
        let (p2, _) = db.create_guest().unwrap();
        {
            let conn = db.lock_write();
            conn.execute("UPDATE players SET points = ?1 WHERE id IN (?2, ?3)", params![u32::MAX, p1, p2]).unwrap();
        }
        let mut rng = StdRng::seed_from_u64(1);
        db.pull_gacha_inner(&p1, 1, None, 1_000, Some(10_000), &mut rng, || {}).unwrap();
        let res = db
            .pull_gacha_inner(&p2, 1, Some("xmas-2026"), 1_001, Some(10_000), &mut rng, || {})
            .unwrap();
        assert!(res.event_race_loss.is_some());
        assert_eq!(res.total_points, u32::MAX);
        db.record_story_clear(&p2, 1, 3, 90, 500, None).unwrap();
        assert_eq!(db.get_profile(&p2, utc_days_now()).unwrap().points, u32::MAX);
    }

    #[test]
    fn session_ttl_guest_gc_and_sync_rotation_revoke_other_sessions_and_stale_backups() {
        let db = Db::open_in_memory().unwrap();
        let secret = BackupSecret::from_bytes(b"s10-test-secret-0123456789abcdef".to_vec());
        let (pid, tok1) = db.create_guest().unwrap();

        // Pre-v3 / pre-rotation backup (auth_epoch = 0) works before rotation
        let (old_backup, _) = db.export_signed_backup(&pid, &secret).unwrap();
        let (_, tok_relink_ok, mode0) = db.restore_signed_backup(&old_backup, &secret, None).unwrap();
        assert_eq!(mode0, RestoreMode::Relinked);
        assert_eq!(db.resolve_session(&tok_relink_ok).as_deref(), Some(pid.as_str()));

        // Generating/rotating sync code from tok1 bumps auth_epoch and revokes other sessions
        let code1 = db.generate_sync_code(&pid, Some(&tok1)).unwrap();
        assert_eq!(db.resolve_session(&tok1).as_deref(), Some(pid.as_str()));
        assert!(db.resolve_session(&tok_relink_ok).is_none());

        // Linking a second device keeps both devices active without bumping auth_epoch
        let (_, tok2) = db.link_sync_code(&code1, None).unwrap();
        assert_eq!(db.resolve_session(&tok1).as_deref(), Some(pid.as_str()));
        assert_eq!(db.resolve_session(&tok2).as_deref(), Some(pid.as_str()));

        // Old backup (epoch 0) is rejected on Relinked now that live auth_epoch == 1
        assert_eq!(
            db.restore_signed_backup(&old_backup, &secret, None).unwrap_err(),
            "backup has been revoked; export a fresh backup or use your latest sync code"
        );

        // Fresh backup (epoch 1) succeeds on Relinked and survives disaster restore with epoch 1
        let (fresh_backup, _) = db.export_signed_backup(&pid, &secret).unwrap();
        let (_, tok_fresh, mode1) = db.restore_signed_backup(&fresh_backup, &secret, None).unwrap();
        assert_eq!(mode1, RestoreMode::Relinked);
        assert_eq!(db.resolve_session(&tok_fresh).as_deref(), Some(pid.as_str()));

        // Rotating again from tok1 revokes tok2 and tok_fresh while keeping tok1
        let _code2 = db.generate_sync_code(&pid, Some(&tok1)).unwrap();
        assert_eq!(db.resolve_session(&tok1).as_deref(), Some(pid.as_str()));
        assert!(db.resolve_session(&tok2).is_none());
        assert!(db.resolve_session(&tok_fresh).is_none());
        assert!(db.restore_signed_backup(&fresh_backup, &secret, None).is_err());

        // Disaster restore onto an empty DB restores auth_epoch = 1
        let db2 = Db::open_in_memory().unwrap();
        let (_, _, mode_r) = db2.restore_signed_backup(&fresh_backup, &secret, None).unwrap();
        assert_eq!(mode_r, RestoreMode::Restored);
        assert!(db2.restore_signed_backup(&old_backup, &secret, None).is_err());

        // Session TTL enforcement and expired session + abandoned zero-run guest GC
        let now = unix_secs_now();
        let (stale_guest, stale_tok) = db.create_guest().unwrap();
        {
            let conn = db.lock_write();
            conn.execute(
                "UPDATE sessions SET created_at = ?1 WHERE player_id = ?2",
                params![now - SESSION_TTL_SECS - 10, stale_guest],
            )
            .unwrap();
            conn.execute(
                "UPDATE players SET created_at = ?1 WHERE id = ?2",
                params![now - GUEST_GC_AGE_SECS - 10, stale_guest],
            )
            .unwrap();
        }
        assert!(db.resolve_session_at(&stale_tok, now).is_none());
        let (purged_sessions, purged_guests) = db.purge_expired_sessions_and_guests(now);
        assert_eq!(purged_sessions, 1);
        assert_eq!(purged_guests, 1);
        assert!(db.get_profile(&stale_guest, utc_days_now()).is_err());
        assert!(db.get_profile(&pid, utc_days_now()).is_ok());
    }

    #[test]
    fn outside_top_50_viewer_rank_matches_full_query_caches_and_invalidates_on_profile_edits() {
        let db = Db::open_in_memory().unwrap();
        let today = utc_days_now();
        let ttl = Duration::from_secs(60);
        let mut pids = Vec::new();
        for i in 0..55u32 {
            let (pid, _) = db.create_guest().unwrap();
            db.update_profile(&pid, Some(&format!("P{i:02}")), None).unwrap();
            db.credit_run_reward(&pid, 50, log("solo", 30, 150 - i, 98.0), today).unwrap();
            if i < 53 {
                let conn = db.lock_write();
                conn.execute(
                    "INSERT INTO point_spends (player_id, amount, reason, created_at) VALUES (?1, ?2, 'gacha', ?3)",
                    params![pid, (60 - i) * 100, today * 86_400 + i as i64],
                )
                .unwrap();
            }
            pids.push(pid);
        }
        let (unranked_pid, _) = db.create_guest().unwrap();

        // Warm top-50 cache, then query outside-top-50 viewer on cached path for all 3 metrics
        for metric in ["wpm", "tests", "spent"] {
            let uncached = db.get_leaderboard(metric, "all", Some(&pids[52]), today).unwrap();
            let _warm = db.get_leaderboard_cached(metric, "all", Some(&pids[0]), today, ttl).unwrap();
            let cached_v = db.get_leaderboard_cached(metric, "all", Some(&pids[52]), today, ttl).unwrap();
            assert_eq!(cached_v.me.as_ref().map(|e| e.rank), uncached.me.as_ref().map(|e| e.rank), "metric {metric}");
            assert_eq!(cached_v.me.as_ref().map(|e| e.value), uncached.me.as_ref().map(|e| e.value), "metric {metric}");
            let none_v = db.get_leaderboard_cached(metric, "all", Some(&unranked_pid), today, ttl).unwrap();
            assert!(none_v.me.is_none(), "unranked viewer should be None for {metric}");
        }

        // Non-top-50 profile edits do NOT wipe cached leaderboards, while top-50 edits DO invalidate them
        assert_eq!(db.leaderboard_cache.lock().unwrap().len(), 3);
        db.update_profile(&pids[52], Some("Rank53Renamed"), None).unwrap();
        assert_eq!(db.leaderboard_cache.lock().unwrap().len(), 3);
        let rank53_live = db.get_leaderboard_cached("wpm", "all", Some(&pids[52]), today, ttl).unwrap();
        assert_eq!(rank53_live.me.as_ref().unwrap().nickname, "Rank53Renamed");

        db.update_profile(&pids[0], Some("TopRenamed"), None).unwrap();
        assert!(db.leaderboard_cache.lock().unwrap().is_empty());
        let after_nick = db.get_leaderboard_cached("wpm", "all", Some(&pids[0]), today, ttl).unwrap();
        assert_eq!(after_nick.entries[0].nickname, "TopRenamed");

        db.buy_accessory(&pids[0], "beanie").unwrap();
        db.set_cat_outfit(&pids[0], "mochi", Some("beanie"), None).unwrap();
        assert!(db.leaderboard_cache.lock().unwrap().is_empty());
        let after_hat = db.get_leaderboard_cached("wpm", "all", Some(&pids[0]), today, ttl).unwrap();
        assert_eq!(after_hat.entries[0].hat_id.as_deref(), Some("beanie"));
    }

    #[test]
    fn zero_typing_and_low_acc_runs_do_not_unlock_gifting_cat_bond_or_tests_leaderboard() {
        let db = Db::open_in_memory().unwrap();
        let today = utc_days_now();
        let (pid, _) = db.create_guest().unwrap();
        for _ in 0..10 {
            let zero = db.credit_run_reward(&pid, 0, log("solo", 0, 0, 0.0), today).unwrap();
            assert_eq!(zero.points_awarded, 0);
        }
        let low = db.credit_run_reward(&pid, 0, log("solo", 30, 12, 30.0), today).unwrap();
        assert_eq!(low.points_awarded, 0);

        let prof = db.get_profile(&pid, today).unwrap();
        assert_eq!(prof.total_runs, 0, "ineligible runs must not increment gifting total_runs");
        assert_eq!(prof.cats[0].runs, 0, "ineligible runs must not count toward cat friendship bond");
        let lb = db.get_leaderboard("tests", "all", Some(&pid), today).unwrap();
        assert!(lb.me.is_none(), "ineligible runs must not appear on tests leaderboard");
        // Non-zero low-acc attempt still appears in personal stats, zero-WPM runs do not
        let stats = db.get_stats(&pid, None, None).unwrap();
        assert_eq!(stats.summary.total_runs, 1);
    }

    #[test]
    fn christmas_event_decor_multi_cell_bounds_overlap_and_badge_exclusion() {
        let db = Db::open_in_memory().unwrap();
        let today = utc_days_now();
        let (pid, _) = db.create_guest().unwrap();
        {
            let conn = db.lock_write();
            conn.execute("UPDATE players SET points = 3000 WHERE id = ?1", params![pid]).unwrap();
        }
        // Buy snowman (150), christmas_tree (250), reindeer (350), and 4 Christmas event themes (220+240+220+240)
        db.buy_decor(&pid, "item", "snowman").unwrap();
        db.buy_decor(&pid, "item", "christmas_tree").unwrap();
        db.buy_decor(&pid, "item", "reindeer").unwrap();
        db.buy_decor(&pid, "wall", "snowfall").unwrap();
        db.buy_decor(&pid, "wall", "gingerbread").unwrap();
        db.buy_decor(&pid, "floor", "snowdrift").unwrap();
        let rem = db.buy_decor(&pid, "floor", "peppermint").unwrap();
        assert_eq!(rem, 3000 - 150 - 250 - 350 - 220 - 240 - 220 - 240);

        // Event decor & event themes do not count toward Architect badge current/target
        let arch = db
            .get_profile(&pid, today)
            .unwrap()
            .badges
            .into_iter()
            .find(|b| b.id == "architect")
            .unwrap();
        assert_eq!(arch.current, 4, "event decor and themes must not inflate Architect progress");
        db.save_house_layout(&pid, "snowfall", "snowdrift", &[]).unwrap();
        db.save_house_layout(&pid, "gingerbread", "peppermint", &[]).unwrap();

        // Tier 0 has floor_cols = 6 (valid gx for span_x=2 is 0..=4)
        let mk = |id: &str, gx: u8, gy: u8| Placement {
            item_id: id.to_string(),
            zone: "floor".to_string(),
            gx,
            gy,
        };
        assert_eq!(
            db.save_house_layout(&pid, "cream", "oak", &[mk("reindeer", 5, 1)]).unwrap_err(),
            "floor placement out of bounds"
        );
        // Right cell of reindeer at (2, 1) occupies (3, 1) -> colliding with snowman at (3, 1) must fail
        assert_eq!(
            db.save_house_layout(&pid, "cream", "oak", &[mk("reindeer", 2, 1), mk("snowman", 3, 1)]).unwrap_err(),
            "duplicate grid cell placement"
        );
        // Placing snowman at (2, 1) and reindeer at (1, 1) also collides on (2, 1)
        assert_eq!(
            db.save_house_layout(&pid, "cream", "oak", &[mk("snowman", 2, 1), mk("reindeer", 1, 1)]).unwrap_err(),
            "duplicate grid cell placement"
        );
        // Adjacent non-overlapping layout succeeds: snowman(1,1), reindeer(2..=3,1), christmas_tree(4,1)
        db.save_house_layout(
            &pid,
            "cream",
            "oak",
            &[mk("snowman", 1, 1), mk("reindeer", 2, 1), mk("christmas_tree", 4, 1)],
        )
        .unwrap();
        assert_eq!(db.get_profile(&pid, today).unwrap().placements.len(), 3);
    }

    #[test]
    fn special_events_respect_sgt_dates_synced_only_idempotent_claims_and_backup_roundtrip() {
        // SGT (UTC+8) boundary: 2026-12-24 15:59:59 UTC == Dec 24 SGT; +1s (16:00:00 UTC) == Dec 25 SGT
        // 2026-12-24 00:00:00 UTC = 20811 days * 86400 = 1_798_070_400
        let dec24_utc_midnight = 20_811 * 86_400;
        assert_eq!(sgt_date_from_unix(dec24_utc_midnight + 15 * 3600 + 3599), "2026-12-24");
        assert_eq!(sgt_date_from_unix(dec24_utc_midnight + 16 * 3600), "2026-12-25");
        assert_eq!(sgt_date_from_unix(dec24_utc_midnight + 40 * 3600), "2026-12-26");

        let db = Db::open_in_memory().unwrap();
        let today = utc_days_now();
        let (guest_pid, _) = db.create_guest().unwrap();

        // Guest cannot claim synced-only events on Dec 25 or Dec 26
        assert_eq!(
            db.claim_special_event_on_date(&guest_pid, "xmas-day-2026", "2026-12-25"),
            Err(SpecialClaimErr::SyncRequired)
        );
        assert_eq!(
            db.claim_special_event_on_date(&guest_pid, "boxing-day-2026", "2026-12-26"),
            Err(SpecialClaimErr::SyncRequired)
        );

        // Sync the account; pre-own 1 christmas_tree to verify Dec 25 stacks (+1 -> 2)
        db.generate_sync_code(&guest_pid, None).unwrap();
        {
            let conn = db.lock_write();
            conn.execute(
                "INSERT INTO player_decor (player_id, item_id, owned_count) VALUES (?1, 'christmas_tree', 1)",
                params![guest_pid],
            )
            .unwrap();
            let pending_25 = pending_special_events_on_conn(&conn, &guest_pid, true, "2026-12-25");
            assert_eq!(pending_25.iter().map(|e| e.id).collect::<Vec<_>>(), vec!["xmas-day-2026"]);
            let pending_26 = pending_special_events_on_conn(&conn, &guest_pid, true, "2026-12-26");
            assert_eq!(
                pending_26.iter().map(|e| e.id).collect::<Vec<_>>(),
                vec!["xmas-day-2026", "boxing-day-2026"]
            );
            let pending_jan = pending_special_events_on_conn(&conn, &guest_pid, true, "2027-01-03");
            assert_eq!(
                pending_jan.iter().map(|e| e.id).collect::<Vec<_>>(),
                vec!["xmas-day-2026", "boxing-day-2026"]
            );
        }

        // Before start date rejected
        assert_eq!(
            db.claim_special_event_on_date(&guest_pid, "xmas-day-2026", "2026-12-24"),
            Err(SpecialClaimErr::NotActive)
        );
        assert_eq!(
            db.claim_special_event_on_date(&guest_pid, "boxing-day-2026", "2026-12-25"),
            Err(SpecialClaimErr::NotActive)
        );

        // Claim Dec 25 gift AFTER Dec 25 (e.g. Dec 27) -> still works and stacks christmas_tree to 2; duplicate fails
        let ev25 = db.claim_special_event_on_date(&guest_pid, "xmas-day-2026", "2026-12-27").unwrap();
        assert_eq!(ev25.id, "xmas-day-2026");
        assert_eq!(db.get_profile(&guest_pid, today).unwrap().owned_decor.get("christmas_tree"), Some(&2));
        assert_eq!(
            db.claim_special_event_on_date(&guest_pid, "xmas-day-2026", "2026-12-27"),
            Err(SpecialClaimErr::AlreadyClaimed)
        );

        // Claim Dec 26 gift AFTER Dec 26 (e.g. Jan 3) -> adds 10,000 points; duplicate fails
        let pts_before = db.get_profile(&guest_pid, today).unwrap().points;
        let ev26 = db.claim_special_event_on_date(&guest_pid, "boxing-day-2026", "2027-01-03").unwrap();
        assert_eq!(ev26.id, "boxing-day-2026");
        assert_eq!(db.get_profile(&guest_pid, today).unwrap().points, pts_before + 10_000);
        assert_eq!(
            db.claim_special_event_on_date(&guest_pid, "boxing-day-2026", "2027-01-03"),
            Err(SpecialClaimErr::AlreadyClaimed)
        );

        // Backup export & disaster restore preserves special_event_claims (blocks double-claim!)
        let secret = BackupSecret::from_bytes(b"test-secret-0123456789abcdef01234567");
        let (envelope, _) = db.export_signed_backup(&guest_pid, &secret).unwrap();
        let db2 = Db::open_in_memory().unwrap();
        let (restored_pid, _, mode) = db2.restore_signed_backup(&envelope, &secret, None).unwrap();
        assert_eq!(mode, RestoreMode::Restored);
        db2.generate_sync_code(&restored_pid, None).unwrap();
        assert_eq!(
            db2.claim_special_event_on_date(&restored_pid, "xmas-day-2026", "2026-12-25"),
            Err(SpecialClaimErr::AlreadyClaimed)
        );
        assert_eq!(
            db2.claim_special_event_on_date(&restored_pid, "boxing-day-2026", "2026-12-26"),
            Err(SpecialClaimErr::AlreadyClaimed)
        );
    }

    #[test]
    fn souls_like_leaderboard_ranks_longest_duration_tiebreaks_wpm_and_excludes_from_30s_60s_stats_filter() {
        let db = Db::open_in_memory().unwrap();
        let (p1, _) = db.create_guest().unwrap();
        let (p2, _) = db.create_guest().unwrap();
        let (p3, _) = db.create_guest().unwrap();
        db.update_profile(&p1, Some("Knight"), None).unwrap();
        db.update_profile(&p2, Some("Tarnished"), None).unwrap();
        db.update_profile(&p3, Some("Hollow"), None).unwrap();
        let today = utc_days_now();

        // p1 survives 30s then 90s @ 70 WPM
        db.credit_run_reward(
            &p1,
            200,
            RunLogInput { source: "solo", mode: Some("souls_like"), duration_secs: 30, net_wpm: 80, raw_wpm: 80, accuracy: 100.0, laps: 1.0, cat_id: None },
            today,
        ).unwrap();
        db.credit_run_reward(
            &p1,
            500,
            RunLogInput { source: "solo", mode: Some("souls_like"), duration_secs: 90, net_wpm: 70, raw_wpm: 70, accuracy: 100.0, laps: 3.0, cat_id: None },
            today,
        ).unwrap();
        // p2 survives 90s @ 95 WPM -> beats p1 on WPM tiebreaker!
        db.credit_run_reward(
            &p2,
            600,
            RunLogInput { source: "solo", mode: Some("souls_like"), duration_secs: 90, net_wpm: 95, raw_wpm: 95, accuracy: 100.0, laps: 4.0, cat_id: None },
            today,
        ).unwrap();
        // p3 has a normal 60s speed run (not souls_like) -> must NOT appear on souls_like board
        db.credit_run_reward(
            &p3,
            300,
            RunLogInput { source: "solo", mode: None, duration_secs: 60, net_wpm: 120, raw_wpm: 120, accuracy: 100.0, laps: 4.0, cat_id: None },
            today,
        ).unwrap();

        let board = db.get_leaderboard("souls_like", "all", Some(&p1), today).unwrap();
        assert_eq!(board.metric, "souls_like");
        assert_eq!(board.entries.len(), 2);
        assert_eq!(board.entries[0].nickname, "Tarnished");
        assert_eq!(board.entries[0].value, 90);
        assert_eq!(board.entries[0].secondary, "95 wpm · 100% acc");
        assert_eq!(board.entries[1].nickname, "Knight");
        assert_eq!(board.entries[1].value, 90);
        assert_eq!(board.entries[1].secondary, "70 wpm · 100% acc");
        assert_eq!(board.me.as_ref().unwrap().rank, 2);

        // Stats 30s filter must NOT include p1's 30s souls_like run
        let stats_30 = db.get_stats(&p1, Some(30), Some("solo")).unwrap();
        assert_eq!(stats_30.runs.len(), 0);
        let stats_all = db.get_stats(&p1, None, Some("solo")).unwrap();
        assert_eq!(stats_all.runs.len(), 2);
        assert_eq!(stats_all.runs[0].mode.as_deref(), Some("souls_like"));
    }

    #[test]
    fn cat_aura_mode_requires_100_runs_persists_across_outfit_edits_and_backup_roundtrip() {
        let db = Db::open_in_memory().unwrap();
        let (pid, _) = db.create_guest().unwrap();
        let today = utc_days_now();

        // Under 100 runs: cannot equip friendship or mixed aura
        assert!(db.set_cat_outfit_ex(&pid, "mochi", None, None, Some("friendship")).is_err());
        assert!(db.set_cat_outfit_ex(&pid, "mochi", None, None, Some("mixed")).is_err());
        assert!(db.set_cat_outfit_ex(&pid, "mochi", None, None, Some("bogus")).is_err());
        // 'default' is always valid
        db.set_cat_outfit_ex(&pid, "mochi", None, None, Some("default")).unwrap();

        // Log 100 valid runs on mochi
        {
            let conn = db.lock_write();
            let now = unix_secs_now();
            for i in 0..100 {
                conn.execute(
                    "INSERT INTO run_history (player_id, source, mode, duration_secs, net_wpm, raw_wpm, accuracy, laps, cat_id, points_awarded, created_at)
                     VALUES (?1, 'solo', NULL, 30, 80, 80, 99.0, 2.0, 'mochi', 50, ?2)",
                    params![pid, now - 1000 + i],
                )
                .unwrap();
            }
        }

        // Now 'friendship' and 'mixed' succeed and persist across accessory-only updates
        db.set_cat_outfit_ex(&pid, "mochi", None, None, Some("mixed")).unwrap();
        assert_eq!(db.get_profile(&pid, today).unwrap().cats[0].aura_mode.as_deref(), Some("mixed"));
        // Updating hat/necklace without aura_mode preserves 'mixed'
        db.set_cat_outfit(&pid, "mochi", None, None).unwrap();
        assert_eq!(db.get_profile(&pid, today).unwrap().cats[0].aura_mode.as_deref(), Some("mixed"));

        // Backup export & restore preserves aura_mode
        let secret = BackupSecret::from_bytes(b"aura-secret-0123456789abcdef01234567");
        let (env, _) = db.export_signed_backup(&pid, &secret).unwrap();
        let db2 = Db::open_in_memory().unwrap();
        let (restored, _, _) = db2.restore_signed_backup(&env, &secret, None).unwrap();
        assert_eq!(db2.get_profile(&restored, today).unwrap().cats[0].aura_mode.as_deref(), Some("mixed"));
    }

    #[test]
    fn player_mastery_merge_decay_sanitization_and_weakness_ranking() {
        let db = Db::open_in_memory().unwrap();
        let (pid, _) = db.create_guest().unwrap();

        // Empty mastery initially
        let empty = db.get_mastery(&pid).unwrap();
        assert_eq!(empty.total_attempts, 0);
        assert_eq!(empty.tracked_pairs, 0);
        assert!(empty.pairs.is_empty());
        assert!(empty.top_weak.is_empty());

        // Accumulate clean + weak + watch + untested pairs
        let mut d1 = PairStatsMap::new();
        d1.insert("ec".into(), [16, 4, 4_800]); // 20% miss, avg 300ms -> weak
        d1.insert("br".into(), [19, 1, 3_800]); // 5% miss, avg 200ms -> watch
        d1.insert("th".into(), [20, 0, 2_400]); // 0% miss, avg 120ms -> strong
        d1.insert("in".into(), [20, 0, 2_800]); // 0% miss, avg 140ms -> strong
        d1.insert("er".into(), [20, 0, 3_000]); // 0% miss, avg 150ms -> strong
        d1.insert("zz".into(), [2, 1, 500]);    // <5 attempts -> untested
        // Review Focus #2: invalid keys & over-cap counts
        d1.insert("1a".into(), [10, 0, 1_000]);
        d1.insert("TH".into(), [10, 0, 1_000]);
        d1.insert("abc".into(), [10, 0, 1_000]);
        d1.insert(String::new(), [10, 0, 1_000]);
        d1.insert("qu".into(), [500, 100, 9_999_999]); // clamped to hits+misses<=200, total_ms<=hits*2000
        db.merge_pair_stats(&pid, &d1).unwrap();

        let m = db.get_mastery(&pid).unwrap();
        assert_eq!(m.tracked_pairs, 6, "5 normal eligible + clamped qu");
        assert!(m.pairs.iter().all(|p| p.pair.len() == 2 && p.pair.bytes().all(|b| b.is_ascii_lowercase())));
        let qu = m.pairs.iter().find(|p| p.pair == "qu").unwrap();
        assert!(qu.hits + qu.misses <= 200);
        assert!(qu.avg_ms <= 2000);
        let ec = m.pairs.iter().find(|p| p.pair == "ec").unwrap();
        assert_eq!(ec.band, "weak");
        let br = m.pairs.iter().find(|p| p.pair == "br").unwrap();
        assert_eq!(br.band, "watch");
        let th = m.pairs.iter().find(|p| p.pair == "th").unwrap();
        assert_eq!(th.band, "strong");
        let zz = m.pairs.iter().find(|p| p.pair == "zz").unwrap();
        assert_eq!(zz.band, "untested");
        assert_eq!(m.top_weak[0].pair, "qu", "slowest 2000ms clamped qu or highest-miss ec ranks near top");
        assert!(m.top_weak.iter().all(|p| p.hits + p.misses >= PAIR_MIN_ATTEMPTS));

        // Rolling decay above 400 attempts: scale [hits, misses, total_ms] by 3/4
        let mut d_decay = PairStatsMap::new();
        d_decay.insert("aa".into(), [180, 20, 36_000]);
        db.merge_pair_stats(&pid, &d_decay).unwrap();
        db.merge_pair_stats(&pid, &d_decay).unwrap();
        let mut d_push = PairStatsMap::new();
        d_push.insert("aa".into(), [0, 4, 0]); // total hits=360, misses=44 -> 404 > 400 -> *3/4 = [270, 33, 54_000]
        db.merge_pair_stats(&pid, &d_push).unwrap();
        let m2 = db.get_mastery(&pid).unwrap();
        let aa = m2.pairs.iter().find(|p| p.pair == "aa").unwrap();
        assert_eq!(aa.hits, 270);
        assert_eq!(aa.misses, 33);
        assert_eq!(aa.avg_ms, 200);

        // Review Focus #2: >260 pairs cap prunes lowest-attempt entries
        let mut flood = PairStatsMap::new();
        let mut n = 0usize;
        'outer: for a in b'a'..=b'z' {
            for b in b'a'..=b'z' {
                let k = format!("{}{}", a as char, b as char);
                if k == "aa" || k == "ec" { continue; }
                flood.insert(k, [1, 0, 100]);
                n += 1;
                if n >= 300 { break 'outer; }
            }
        }
        db.merge_pair_stats(&pid, &flood).unwrap();
        let m3 = db.get_mastery(&pid).unwrap();
        assert!(m3.pairs.len() <= MAX_MASTERY_PAIRS);
        assert!(m3.pairs.iter().any(|p| p.pair == "aa"), "highest-attempt pair must survive pruning");

        // Reset clears everything
        db.reset_mastery(&pid).unwrap();
        let after_reset = db.get_mastery(&pid).unwrap();
        assert_eq!(after_reset.total_attempts, 0);
        assert!(after_reset.pairs.is_empty());
    }

    #[test]
    fn signed_backup_round_trips_mastery_pairs_and_accepts_legacy_without_it() {
        let db1 = Db::open_in_memory().unwrap();
        let (pid, _) = db1.create_guest().unwrap();
        let mut delta = PairStatsMap::new();
        delta.insert("ec".into(), [12, 3, 2_400]);
        delta.insert("qu".into(), [8, 2, 1_900]);
        db1.merge_pair_stats(&pid, &delta).unwrap();

        let secret = BackupSecret::from_bytes(b"mastery-secret-0123456789abcdef0123");
        let (env, _) = db1.export_signed_backup(&pid, &secret).unwrap();

        let db2 = Db::open_in_memory().unwrap();
        let (restored, _, _) = db2.restore_signed_backup(&env, &secret, None).unwrap();
        let m = db2.get_mastery(&restored).unwrap();
        assert_eq!(m.tracked_pairs, 2);
        assert_eq!(m.pairs.iter().find(|p| p.pair == "ec").unwrap().hits, 12);

        // Review Focus #3: legacy backup JSON omitting mastery_pairs restores cleanly
        let mut v: serde_json::Value = serde_json::from_str(&env.payload).unwrap();
        v.as_object_mut().unwrap().remove("mastery_pairs");
        let legacy_payload = serde_json::to_string(&v).unwrap();
        let legacy_sig = secret.sign_hex(legacy_payload.as_bytes());
        let legacy_env = SignedBackupEnvelope { v: 1, payload: legacy_payload, sig: legacy_sig };
        let db3 = Db::open_in_memory().unwrap();
        let (restored3, _, _) = db3.restore_signed_backup(&legacy_env, &secret, None).unwrap();
        assert_eq!(db3.get_mastery(&restored3).unwrap().tracked_pairs, 0);
    }

    #[test]
    fn mastery_decay_loops_to_cap_and_backup_preserves_ratio_without_truncating_misses() {
        let db1 = Db::open_in_memory().unwrap();
        let (pid, _) = db1.create_guest().unwrap();

        // Push 'ec' up to 400 attempts ([380, 20, 76_000]), then add a full 200-attempt run ([150, 50, 30_000]) -> 600 total
        let mut d1 = PairStatsMap::new();
        d1.insert("ec".into(), [190, 10, 38_000]);
        db1.merge_pair_stats(&pid, &d1).unwrap();
        db1.merge_pair_stats(&pid, &d1).unwrap();
        let mut d2 = PairStatsMap::new();
        d2.insert("ec".into(), [150, 50, 30_000]);
        db1.merge_pair_stats(&pid, &d2).unwrap();

        let m1 = db1.get_mastery(&pid).unwrap();
        let ec1 = m1.pairs.iter().find(|p| p.pair == "ec").unwrap();
        assert!(
            ec1.hits + ec1.misses <= PAIR_DECAY_THRESHOLD,
            "stored attempts {} must not exceed PAIR_DECAY_THRESHOLD {}",
            ec1.hits + ec1.misses,
            PAIR_DECAY_THRESHOLD
        );
        assert!(ec1.misses >= 35, "misses should decay proportionally, got {}", ec1.misses);

        // Backup export -> restore preserves exact hits, misses, avg_ms without truncating misses
        let secret = BackupSecret::from_bytes(b"decay-secret-0123456789abcdef012345");
        let (env, _) = db1.export_signed_backup(&pid, &secret).unwrap();
        let db2 = Db::open_in_memory().unwrap();
        let (restored, _, _) = db2.restore_signed_backup(&env, &secret, None).unwrap();
        let m2 = db2.get_mastery(&restored).unwrap();
        let ec2 = m2.pairs.iter().find(|p| p.pair == "ec").unwrap();
        assert_eq!(ec2.hits, ec1.hits);
        assert_eq!(ec2.misses, ec1.misses);
        assert_eq!(ec2.avg_ms, ec1.avg_ms);

        // Even an imported backup with >400 attempts (e.g. [397, 52, 79_400]) scales proportionally rather than wiping misses
        let mut v: serde_json::Value = serde_json::from_str(&env.payload).unwrap();
        v["mastery_pairs"] = serde_json::json!({ "ec": [397, 52, 79_400] });
        let payload = serde_json::to_string(&v).unwrap();
        let sig = secret.sign_hex(payload.as_bytes());
        let env_over = SignedBackupEnvelope { v: 1, payload, sig };
        let db3 = Db::open_in_memory().unwrap();
        let (restored3, _, _) = db3.restore_signed_backup(&env_over, &secret, None).unwrap();
        let m3 = db3.get_mastery(&restored3).unwrap();
        let ec3 = m3.pairs.iter().find(|p| p.pair == "ec").unwrap();
        assert!(ec3.hits + ec3.misses <= PAIR_DECAY_THRESHOLD);
        assert!(ec3.misses >= 35, "backup restore must scale misses proportionally, not truncate to 3; got {}", ec3.misses);
        assert!(
            (199..=201).contains(&ec3.avg_ms),
            "avg_ms must stay proportional across scaling, got {}",
            ec3.avg_ms
        );
    }

    #[test]
    fn onboarding_seen_migration_merge_sanitization_cap_and_reset() {
        // v7 DB with an existing synced player migrates to v8 with onboarding_seen == [] (no backfill)
        let conn = Connection::open_in_memory().unwrap();
        conn.execute_batch(
            "CREATE TABLE players (
                id TEXT PRIMARY KEY,
                sync_hash TEXT UNIQUE,
                sync_code TEXT,
                nickname TEXT NOT NULL,
                active_cat_id TEXT NOT NULL DEFAULT 'mochi',
                active_badge_id TEXT,
                points INTEGER NOT NULL DEFAULT 150,
                house_tier INTEGER NOT NULL DEFAULT 0,
                wall_theme TEXT NOT NULL DEFAULT 'cream',
                floor_theme TEXT NOT NULL DEFAULT 'oak',
                streak_days INTEGER NOT NULL DEFAULT 0,
                best_streak INTEGER NOT NULL DEFAULT 0,
                last_daily_date TEXT,
                total_runs INTEGER NOT NULL DEFAULT 0,
                best_wpm INTEGER NOT NULL DEFAULT 0,
                created_at INTEGER NOT NULL,
                auth_epoch INTEGER NOT NULL DEFAULT 0
            );
            INSERT INTO players (id, sync_hash, nickname, created_at)
            VALUES ('p-old', 'hash-old', 'OldSynced', 1700000000);
            PRAGMA user_version = 7;",
        )
        .unwrap();
        Db::init_schema(&conn).unwrap();
        let ver: i64 = conn.pragma_query_value(None, "user_version", |r| r.get(0)).unwrap();
        assert_eq!(ver, 8);
        let raw_seen: String = conn
            .query_row("SELECT onboarding_seen FROM players WHERE id = 'p-old'", [], |r| r.get(0))
            .unwrap();
        assert_eq!(raw_seen, "[]", "existing synced users must start at [] on first deployment");

        // Additive merge + sanitization + concurrent nickname update + 64-topic cap + reset
        let db = Db::open_in_memory().unwrap();
        let (pid, _) = db.create_guest().unwrap();
        let p0 = db.get_profile(&pid, 20_000).unwrap();
        assert!(p0.onboarding_seen.is_empty());

        let dirty = vec![
            "play".to_string(),
            "house".to_string(),
            "play".to_string(),
            "BAD!".to_string(),
            "Upper".to_string(),
            "a".repeat(33),
            String::new(),
        ];
        db.update_profile_full(&pid, Some("MochiTour"), None, None, Some(&dirty), false)
            .unwrap();
        let p1 = db.get_profile(&pid, 20_000).unwrap();
        assert_eq!(p1.nickname, "MochiTour");
        assert_eq!(p1.onboarding_seen, vec!["play", "house"]);

        // Second tab additive union preserves earlier entries
        db.update_profile_full(&pid, None, None, None, Some(&["social".to_string(), "play".to_string()]), false)
            .unwrap();
        let p2 = db.get_profile(&pid, 20_000).unwrap();
        assert_eq!(p2.onboarding_seen, vec!["play", "house", "social"]);

        // Cap at MAX_ONBOARDING_TOPICS (64)
        let many: Vec<String> = (0..80).map(|i| format!("topic_{i}")).collect();
        db.update_profile_full(&pid, None, None, None, Some(&many), false).unwrap();
        let p3 = db.get_profile(&pid, 20_000).unwrap();
        assert_eq!(p3.onboarding_seen.len(), MAX_ONBOARDING_TOPICS);
        assert_eq!(p3.onboarding_seen[0], "play");

        // Reset clears back to []
        db.update_profile_full(&pid, None, None, None, None, true).unwrap();
        let p4 = db.get_profile(&pid, 20_000).unwrap();
        assert!(p4.onboarding_seen.is_empty());
    }

    #[test]
    fn signed_backup_round_trips_onboarding_seen_and_handles_legacy() {
        let db1 = Db::open_in_memory().unwrap();
        let (pid, _) = db1.create_guest().unwrap();
        db1.update_profile_full(
            &pid,
            None,
            None,
            None,
            Some(&["play".to_string(), "cats".to_string()]),
            false,
        )
        .unwrap();
        let secret = BackupSecret::from_bytes(b"onboarding-secret-0123456789abcd");
        let (env, _) = db1.export_signed_backup(&pid, &secret).unwrap();

        // Fresh restore preserves onboarding_seen
        let db2 = Db::open_in_memory().unwrap();
        let (restored, _, _) = db2.restore_signed_backup(&env, &secret, None).unwrap();
        assert_eq!(
            db2.get_profile(&restored, 20_000).unwrap().onboarding_seen,
            vec!["play", "cats"]
        );

        // Relink onto live DB preserves live onboarding_seen
        db1.update_profile_full(&pid, None, None, None, Some(&["gacha".to_string()]), false)
            .unwrap();
        let (relinked, _, mode) = db1.restore_signed_backup(&env, &secret, None).unwrap();
        assert_eq!(mode, RestoreMode::Relinked);
        assert_eq!(
            db1.get_profile(&relinked, 20_000).unwrap().onboarding_seen,
            vec!["play", "cats", "gacha"]
        );

        // Legacy pre-v8 backup omitting onboarding_seen restores cleanly to []
        let mut v: serde_json::Value = serde_json::from_str(&env.payload).unwrap();
        v.as_object_mut().unwrap().remove("onboarding_seen");
        let legacy_payload = serde_json::to_string(&v).unwrap();
        let legacy_sig = secret.sign_hex(legacy_payload.as_bytes());
        let legacy_env = SignedBackupEnvelope { v: 1, payload: legacy_payload, sig: legacy_sig };
        let db3 = Db::open_in_memory().unwrap();
        let (restored3, _, _) = db3.restore_signed_backup(&legacy_env, &secret, None).unwrap();
        assert!(db3.get_profile(&restored3, 20_000).unwrap().onboarding_seen.is_empty());
    }
}
