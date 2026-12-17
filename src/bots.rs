use rand::Rng;

use crate::catalog::{self, Rarity};

const BOT_NAMES: [&str; 6] = [
    "TamaBot",
    "YuzuBot",
    "NoriBot",
    "BobaBot",
    "KuroBot",
    "PuddingBot",
];
const LAP_CHARS: f64 = 150.0;
pub const BOT_HESITATION_FACTOR: f64 = 0.913;

#[derive(Clone, Debug)]
pub struct BotState {
    pub base_wpm: f64,
    pub accuracy: f64,
    pub phase: f64,
    pub freq: f64,
    pub pause_phase: f64,
    pub chars_f64: f64,
}

pub fn pick_bot_identity<R: Rng + ?Sized>(
    existing_names: &[&str],
    existing_cats: &[&str],
    rng: &mut R,
) -> (String, String) {
    let name = BOT_NAMES
        .iter()
        .find(|n| !existing_names.contains(n))
        .map(|s| (*s).to_string())
        .unwrap_or_else(|| format!("NekoBot-{}", rng.gen_range(10..99)));

    let pool: Vec<&str> = catalog::CATS
        .iter()
        .filter(|c| !matches!(c.rarity, Rarity::Legendary | Rarity::God | Rarity::Event))
        .map(|c| c.id)
        .collect();
    let unused_cats: Vec<&str> = pool
        .iter()
        .copied()
        .filter(|c| !existing_cats.contains(c))
        .collect();
    let cat = if !unused_cats.is_empty() {
        unused_cats[rng.gen_range(0..unused_cats.len())]
    } else {
        pool[rng.gen_range(0..pool.len())]
    };
    (name, cat.to_string())
}

fn random_tiered_wpm<R: Rng + ?Sized>(rng: &mut R) -> f64 {
    match rng.gen_range(0..3) {
        0 => rng.gen_range(50.0..=70.0),
        1 => rng.gen_range(71.0..=90.0),
        _ => rng.gen_range(91.0..=110.0),
    }
}

fn roll_duel_accuracy<R: Rng + ?Sized>(rng: &mut R) -> f64 {
    if rng.gen_range(0..100) < 20 {
        100.0
    } else {
        rng.gen_range(93.0..=98.5)
    }
}

pub fn new_bot_state<R: Rng + ?Sized>(rng: &mut R) -> BotState {
    BotState {
        base_wpm: random_tiered_wpm(rng),
        accuracy: rng.gen_range(91.0..=98.5),
        phase: rng.gen_range(0.0..std::f64::consts::TAU),
        freq: rng.gen_range(0.45..=0.85),
        pause_phase: rng.gen_range(0.0..std::f64::consts::TAU),
        chars_f64: 0.0,
    }
}

pub fn step_bot(bot: &mut BotState, elapsed_secs: f64, dt_secs: f64, max_chars: usize) -> (u32, u32) {
    let wave = 1.0 + 0.14 * (elapsed_secs * bot.freq + bot.phase).sin();
    let hesitation = if (elapsed_secs * 0.9 + bot.pause_phase).sin() > 0.88 {
        0.45
    } else {
        1.0
    };
    let chars_per_sec = (bot.base_wpm * wave * hesitation * 5.0) / 60.0;
    bot.chars_f64 = (bot.chars_f64 + chars_per_sec * dt_secs).min(max_chars as f64);

    let chars = bot.chars_f64.round() as u32;
    let wpm = if elapsed_secs >= 0.5 {
        ((bot.chars_f64 / 5.0) / (elapsed_secs / 60.0)).round() as u32
    } else {
        0
    };
    (chars, wpm)
}

pub struct BotFinalScore {
    pub net_wpm: u32,
    pub raw_wpm: u32,
    pub accuracy: f64,
    pub laps: f64,
    pub points_preview: u32,
}

pub fn new_duel_bot_state<R: Rng + ?Sized>(rng: &mut R) -> BotState {
    BotState {
        base_wpm: random_tiered_wpm(rng),
        accuracy: roll_duel_accuracy(rng),
        phase: rng.gen_range(0.0..std::f64::consts::TAU),
        freq: rng.gen_range(0.5..=0.9),
        pause_phase: rng.gen_range(0.0..std::f64::consts::TAU),
        chars_f64: 0.0,
    }
}

pub fn new_practice_bot_state<R: Rng + ?Sized>(target_wpm: u32, rng: &mut R) -> BotState {
    BotState {
        base_wpm: f64::from(target_wpm) / BOT_HESITATION_FACTOR,
        accuracy: roll_duel_accuracy(rng),
        phase: rng.gen_range(0.0..std::f64::consts::TAU),
        freq: rng.gen_range(0.5..=0.9),
        pause_phase: rng.gen_range(0.0..std::f64::consts::TAU),
        chars_f64: 0.0,
    }
}

pub fn reset_duel_bot_round<R: Rng + ?Sized>(bot: &mut BotState, rng: &mut R) {
    bot.accuracy = roll_duel_accuracy(rng);
    bot.phase = rng.gen_range(0.0..std::f64::consts::TAU);
    bot.freq = rng.gen_range(0.5..=0.9);
    bot.pause_phase = rng.gen_range(0.0..std::f64::consts::TAU);
    bot.chars_f64 = 0.0;
}

pub fn duel_bot_parry_chance(bot: &BotState) -> u8 {
    if bot.base_wpm <= 70.0 {
        40
    } else if bot.base_wpm <= 90.0 {
        60
    } else {
        80
    }
}

pub fn finalize_bot_score_with_elapsed(bot: &BotState, elapsed_secs: f64) -> BotFinalScore {
    let minutes = elapsed_secs.max(1.0) / 60.0;
    let net_chars = bot.chars_f64.round();
    let net_wpm = ((net_chars / 5.0) / minutes).round() as u32;
    let accuracy = (bot.accuracy * 10.0).round() / 10.0;
    let raw_wpm = if accuracy > 0.0 {
        (f64::from(net_wpm) / (accuracy / 100.0)).round() as u32
    } else {
        net_wpm
    };
    let laps = ((net_chars / LAP_CHARS) * 100.0).round() / 100.0;
    let points_preview = crate::runs::compute_base_points(net_chars as u32, net_wpm, accuracy);
    BotFinalScore {
        net_wpm,
        raw_wpm,
        accuracy,
        laps,
        points_preview,
    }
}

pub fn finalize_bot_score(bot: &BotState, duration_secs: u16) -> BotFinalScore {
    finalize_bot_score_with_elapsed(bot, f64::from(duration_secs))
}

#[cfg(test)]
mod tests {
    use super::*;
    use rand::rngs::StdRng;
    use rand::SeedableRng;

    #[test]
    fn picks_distinct_names_and_cats_and_simulates_realistic_pace() {
        let mut rng = StdRng::seed_from_u64(7);
        let (n1, c1) = pick_bot_identity(&[], &["mochi"], &mut rng);
        assert_eq!(n1, "TamaBot");
        assert_ne!(c1, "mochi");
        assert!(catalog::find_cat(&c1).is_some());

        let used: Vec<&str> = catalog::CATS
            .iter()
            .filter(|c| !matches!(c.rarity, Rarity::Legendary | Rarity::God | Rarity::Event))
            .map(|c| c.id)
            .collect();
        for _ in 0..50 {
            let (_, cid) = pick_bot_identity(&[], &used, &mut rng);
            let r = catalog::find_cat(&cid).unwrap().rarity;
            assert!(!matches!(r, Rarity::Legendary | Rarity::God | Rarity::Event));
        }

        let mut bot = new_bot_state(&mut rng);
        assert!((50.0..=110.0).contains(&bot.base_wpm));

        let mut elapsed = 0.0;
        for _ in 0..200 {
            elapsed += 0.15;
            step_bot(&mut bot, elapsed, 0.15, 2000);
        }
        let final_score = finalize_bot_score(&bot, 30);
        assert!(final_score.net_wpm >= 35 && final_score.net_wpm <= 130);
        assert!(final_score.raw_wpm >= final_score.net_wpm);
        assert!(final_score.points_preview > 0);
    }

    #[test]
    fn randomizes_three_tiers_preserves_duel_speed_and_scales_practice_dummy() {
        let mut rng = StdRng::seed_from_u64(19);
        let (mut easy, mut med, mut hard) = (0usize, 0usize, 0usize);
        for _ in 0..300 {
            let b = new_bot_state(&mut rng);
            assert!((50.0..=110.0).contains(&b.base_wpm));
            if b.base_wpm <= 70.0 {
                easy += 1;
                assert_eq!(duel_bot_parry_chance(&b), 40);
            } else if b.base_wpm <= 90.0 {
                med += 1;
                assert_eq!(duel_bot_parry_chance(&b), 60);
            } else {
                hard += 1;
                assert_eq!(duel_bot_parry_chance(&b), 80);
            }
        }
        assert!(easy >= 50 && med >= 50 && hard >= 50);

        let mut duel = new_duel_bot_state(&mut rng);
        let orig = duel.base_wpm;
        assert!((50.0..=110.0).contains(&orig));
        duel.chars_f64 = 55.0;
        reset_duel_bot_round(&mut duel, &mut rng);
        assert_eq!(duel.base_wpm, orig);
        assert_eq!(duel.chars_f64, 0.0);

        let mut dummy = new_practice_bot_state(80, &mut rng);
        assert!((dummy.base_wpm - 80.0 / BOT_HESITATION_FACTOR).abs() < 0.01);
        let mut t = 0.0;
        for _ in 0..400 {
            t += 0.15;
            step_bot(&mut dummy, t, 0.15, 5000);
        }
        let s = finalize_bot_score(&dummy, 60);
        assert!((66..=94).contains(&s.net_wpm));
    }
}
