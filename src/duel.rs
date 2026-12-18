use rand::Rng;
use serde::{Deserialize, Serialize};

pub const DUEL_MAX_HP: u8 = 5;
pub const PARRY_MIN_WPM: u32 = 30;
pub const PARRY_MIN_OPPONENT_PCT: u32 = 75;
pub const KATANA_MAX_PARRIES: u8 = 2;

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Weapon {
    #[default]
    Sword,
    Bow,
    Katana,
    Hammer,
}

impl Weapon {
    pub fn from_opt(raw: Option<&str>) -> Self {
        match raw.map(str::trim) {
            Some(s)
                if s.eq_ignore_ascii_case("bow")
                    || s.eq_ignore_ascii_case("staff")
                    || s.eq_ignore_ascii_case("book") =>
            {
                Self::Bow
            }
            Some(s) if s.eq_ignore_ascii_case("katana") => Self::Katana,
            Some(s) if s.eq_ignore_ascii_case("hammer") => Self::Hammer,
            _ => Self::Sword,
        }
    }

    pub fn random<R: Rng + ?Sized>(rng: &mut R) -> Self {
        match rng.gen_range(0..4) {
            0 => Self::Sword,
            1 => Self::Bow,
            2 => Self::Katana,
            _ => Self::Hammer,
        }
    }

    #[allow(dead_code)]
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Sword => "sword",
            Self::Bow => "bow",
            Self::Katana => "katana",
            Self::Hammer => "hammer",
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum AttackKind {
    Clash,
    Slash,
    Arrow,
    Iai,
    Smash,
    Parry,
}

#[derive(Clone, Debug)]
pub struct FighterState {
    pub weapon: Weapon,
    pub hp: u8,
    pub iai_armed: bool,
    pub parries_left: u8,
    pub hammer_streak: u8,
    pub marked: bool,
    pub wpm: u32,
    pub accuracy: f64,
    pub clean_chars: bool,
    pub finished_prompt: bool,
    pub parry_success: bool,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct FighterOutcome {
    pub hp: u8,
    pub iai_armed: bool,
    pub parries_left: u8,
    pub hammer_streak: u8,
    pub marked: bool,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct ExchangeOutcome {
    pub attack_kind: AttackKind,
    pub winner_idx: Option<usize>,
    pub loser_idx: Option<usize>,
    pub damage: u8,
    pub crit: bool,
    pub parried: bool,
    pub marked_hit: bool,
    pub fighters: [FighterOutcome; 2],
}

pub fn pick_duel_winner(a: &FighterState, b: &FighterState) -> Option<(usize, usize)> {
    if a.wpm == 0 && b.wpm == 0 {
        None
    } else if a.wpm != b.wpm {
        Some(if a.wpm > b.wpm { (0, 1) } else { (1, 0) })
    } else if (a.accuracy - b.accuracy).abs() >= 0.05 {
        Some(if a.accuracy > b.accuracy { (0, 1) } else { (1, 0) })
    } else {
        None
    }
}

pub fn can_attempt_parry(atk: &FighterState, def: &FighterState) -> bool {
    def.weapon == Weapon::Katana
        && !def.iai_armed
        && def.parries_left > 0
        && def.accuracy >= 100.0
        && def.clean_chars
        && (def.finished_prompt
            || (def.wpm >= PARRY_MIN_WPM
                && def.wpm.saturating_mul(100) >= atk.wpm.saturating_mul(PARRY_MIN_OPPONENT_PCT)))
}

pub fn resolve_exchange(a: &FighterState, b: &FighterState) -> ExchangeOutcome {
    let inputs = [a, b];
    // Any Mark or armed Iai from the previous round expires unless freshly applied this round.
    let mut fighters = [0usize, 1].map(|i| FighterOutcome {
        hp: inputs[i].hp,
        iai_armed: false,
        parries_left: inputs[i].parries_left,
        hammer_streak: inputs[i].hammer_streak,
        marked: false,
    });

    let mut attack_kind = AttackKind::Clash;
    let mut winner_idx = None;
    let mut loser_idx = None;
    let mut damage = 0u8;
    let mut crit = false;
    let mut parried = false;
    let mut marked_hit = false;

    if let Some((wi, li)) = pick_duel_winner(a, b) {
        let (atk, def) = (inputs[wi], inputs[li]);
        winner_idx = Some(wi);
        loser_idx = Some(li);

        if can_attempt_parry(atk, def) && def.parry_success {
            attack_kind = AttackKind::Parry;
            parried = true;
            if atk.weapon == Weapon::Hammer {
                fighters[wi].hammer_streak = 0;
            }
            fighters[li].iai_armed = true;
            fighters[li].parries_left = def.parries_left.saturating_sub(1);
        } else {
            let (kind, dmg) = match atk.weapon {
                Weapon::Sword => {
                    crit = atk.accuracy >= 100.0 && atk.wpm > 0;
                    (AttackKind::Slash, if crit { 2 } else { 1 })
                }
                Weapon::Bow => {
                    if def.marked {
                        marked_hit = true;
                        crit = atk.accuracy >= 100.0 && atk.wpm > 0;
                        (AttackKind::Arrow, if crit { 3 } else { 2 })
                    } else {
                        fighters[li].marked = true;
                        (AttackKind::Arrow, 1)
                    }
                }
                Weapon::Katana => {
                    let is_iai = atk.iai_armed && atk.accuracy >= 100.0 && atk.wpm > 0;
                    if is_iai {
                        (AttackKind::Iai, DUEL_MAX_HP)
                    } else {
                        (AttackKind::Slash, 1)
                    }
                }
                Weapon::Hammer => {
                    let next = (atk.hammer_streak + 1).min(3);
                    fighters[wi].hammer_streak = next;
                    (AttackKind::Smash, next)
                }
            };
            attack_kind = kind;
            damage = dmg;
            fighters[li].hp = def.hp.saturating_sub(damage);
            fighters[li].hammer_streak = 0;
        }
    }

    ExchangeOutcome {
        attack_kind,
        winner_idx,
        loser_idx,
        damage,
        crit,
        parried,
        marked_hit,
        fighters,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use rand::rngs::StdRng;
    use rand::SeedableRng;

    fn fighter(weapon: Weapon, wpm: u32, accuracy: f64) -> FighterState {
        FighterState {
            weapon,
            hp: DUEL_MAX_HP,
            iai_armed: false,
            parries_left: KATANA_MAX_PARRIES,
            hammer_streak: 0,
            marked: false,
            wpm,
            accuracy,
            clean_chars: true,
            finished_prompt: false,
            parry_success: true,
        }
    }

    #[test]
    fn katana_parry_anti_cheat_and_qte_flag() {
        let atk = fighter(Weapon::Sword, 80, 95.0);
        let mut def = fighter(Weapon::Katana, 10, 100.0);
        assert!(!can_attempt_parry(&atk, &def));
        // Absolute 30 WPM floor (vs 40 WPM opponent, 75% is 30)
        def.wpm = 29;
        assert!(!can_attempt_parry(&fighter(Weapon::Sword, 40, 95.0), &def));
        def.wpm = 30;
        assert!(can_attempt_parry(&fighter(Weapon::Sword, 40, 95.0), &def));
        // Relative 75% opponent WPM floor
        def.wpm = 37;
        assert!(!can_attempt_parry(&fighter(Weapon::Sword, 50, 95.0), &def));
        def.wpm = 38;
        assert!(can_attempt_parry(&fighter(Weapon::Sword, 50, 95.0), &def));
        def.wpm = 59;
        assert!(!can_attempt_parry(&atk, &def));
        def.wpm = 60;
        assert!(can_attempt_parry(&atk, &def));
        def.clean_chars = false;
        assert!(!can_attempt_parry(&atk, &def));
        def.clean_chars = true;
        def.wpm = 20;
        def.finished_prompt = true;
        assert!(can_attempt_parry(&atk, &def));

        def.wpm = 60;
        def.finished_prompt = false;
        def.parry_success = false;
        let miss = resolve_exchange(&atk, &def);
        assert!(!miss.parried);
        assert_eq!(miss.damage, 1);
        assert_eq!(miss.fighters[1].parries_left, KATANA_MAX_PARRIES);

        // Up to 2 successful parries per duel; 0 remaining blocks parrying
        def.parry_success = true;
        let p1 = resolve_exchange(&atk, &def);
        assert!(p1.parried);
        assert_eq!(p1.fighters[1].parries_left, 1);
        def.parries_left = 1;
        let p2 = resolve_exchange(&atk, &def);
        assert!(p2.parried);
        assert_eq!(p2.fighters[1].parries_left, 0);
        def.parries_left = 0;
        assert!(!can_attempt_parry(&atk, &def));
        let spent = resolve_exchange(&atk, &def);
        assert!(!spent.parried);
        assert_eq!(spent.damage, 1);
        assert_eq!(spent.fighters[1].parries_left, 0);
        def.parries_left = KATANA_MAX_PARRIES;

        // Armed Iai prevents parrying (and thus skips QTE) and drops on hit without spending a charge
        def.iai_armed = true;
        assert!(!can_attempt_parry(&atk, &def));
        let armed_hit = resolve_exchange(&atk, &def);
        assert!(!armed_hit.parried);
        assert_eq!(armed_hit.damage, 1);
        assert!(!armed_hit.fighters[1].iai_armed);
        assert_eq!(armed_hit.fighters[1].parries_left, KATANA_MAX_PARRIES);
    }

    #[test]
    fn bow_mark_damage_and_expiry_rules() {
        // Unmarked win @ 95% and @ 100% -> 1 dmg, NO crit, applies Mark
        for acc in [95.0, 100.0] {
            let r = resolve_exchange(&fighter(Weapon::Bow, 80, acc), &fighter(Weapon::Sword, 60, 95.0));
            assert_eq!(r.attack_kind, AttackKind::Arrow);
            assert_eq!(r.damage, 1);
            assert!(!r.crit);
            assert!(!r.marked_hit);
            assert_eq!(r.fighters[1].hp, 4);
            assert!(r.fighters[1].marked);
            assert!(!r.fighters[0].marked);
        }

        // Marked win @ 95% -> 2 dmg, consumes Mark (does not re-apply)
        let mut marked_def = fighter(Weapon::Sword, 60, 95.0);
        marked_def.marked = true;
        let r2 = resolve_exchange(&fighter(Weapon::Bow, 80, 95.0), &marked_def);
        assert_eq!(r2.attack_kind, AttackKind::Arrow);
        assert_eq!(r2.damage, 2);
        assert!(!r2.crit);
        assert!(r2.marked_hit);
        assert_eq!(r2.fighters[1].hp, 3);
        assert!(!r2.fighters[1].marked);

        // Marked win @ 100% -> 3 dmg crit, consumes Mark
        let r3 = resolve_exchange(&fighter(Weapon::Bow, 80, 100.0), &marked_def);
        assert_eq!(r3.attack_kind, AttackKind::Arrow);
        assert_eq!(r3.damage, 3);
        assert!(r3.crit);
        assert!(r3.marked_hit);
        assert_eq!(r3.fighters[1].hp, 2);
        assert!(!r3.fighters[1].marked);

        // Mark expires on Bow loss, Clash, and Katana parry (and parry prevents new Mark)
        let mut sword_marked = fighter(Weapon::Sword, 90, 95.0);
        sword_marked.marked = true;
        let loss = resolve_exchange(&fighter(Weapon::Bow, 60, 95.0), &sword_marked);
        assert_eq!(loss.winner_idx, Some(1));
        assert!(!loss.fighters[1].marked);
        assert!(!loss.fighters[0].marked);

        let mut bow_marked = fighter(Weapon::Bow, 70, 96.0);
        bow_marked.marked = true;
        let mut opp_marked = fighter(Weapon::Sword, 70, 96.0);
        opp_marked.marked = true;
        let clash = resolve_exchange(&bow_marked, &opp_marked);
        assert_eq!(clash.attack_kind, AttackKind::Clash);
        assert!(!clash.fighters[0].marked);
        assert!(!clash.fighters[1].marked);

        let mut k_marked = fighter(Weapon::Katana, 68, 100.0);
        k_marked.marked = true;
        let pm = resolve_exchange(&fighter(Weapon::Bow, 90, 100.0), &k_marked);
        assert!(pm.parried);
        assert_eq!(pm.damage, 0);
        assert!(!pm.marked_hit);
        assert!(!pm.fighters[1].marked);
        let pu = resolve_exchange(&fighter(Weapon::Bow, 90, 100.0), &fighter(Weapon::Katana, 68, 100.0));
        assert!(pu.parried);
        assert!(!pu.fighters[1].marked);

        // Bow vs Bow mirror: P1 marks P2; P2 wins R2 -> 1 dmg, P1 marked, P2 mark expires
        let m1 = resolve_exchange(&fighter(Weapon::Bow, 80, 95.0), &fighter(Weapon::Bow, 60, 95.0));
        assert!(m1.fighters[1].marked);
        let mut p1 = fighter(Weapon::Bow, 60, 95.0);
        p1.hp = m1.fighters[0].hp;
        p1.marked = m1.fighters[0].marked;
        let mut p2 = fighter(Weapon::Bow, 80, 100.0);
        p2.hp = m1.fighters[1].hp;
        p2.marked = m1.fighters[1].marked;
        let m2 = resolve_exchange(&p1, &p2);
        assert_eq!(m2.winner_idx, Some(1));
        assert_eq!(m2.damage, 1);
        assert!(!m2.crit);
        assert!(!m2.marked_hit);
        assert!(m2.fighters[0].marked);
        assert!(!m2.fighters[1].marked);
    }

    #[test]
    fn combat_matrix() {
        assert_eq!(Weapon::from_opt(Some("katana")), Weapon::Katana);
        assert_eq!(Weapon::from_opt(Some("bow")), Weapon::Bow);
        assert_eq!(Weapon::from_opt(Some("staff")), Weapon::Bow);
        assert_eq!(Weapon::from_opt(Some("book")), Weapon::Bow);
        assert_eq!(Weapon::from_opt(Some("BOOK")), Weapon::Bow);
        assert_eq!(Weapon::from_opt(Some("unknown")), Weapon::Sword);
        assert_eq!(Weapon::from_opt(None), Weapon::Sword);
        assert_eq!(Weapon::Bow.as_str(), "bow");
        let mut wrng = StdRng::seed_from_u64(1);
        let _ = Weapon::random(&mut wrng);

        // Sword 1 dmg vs 2 dmg crit
        let r = resolve_exchange(&fighter(Weapon::Sword, 80, 95.0), &fighter(Weapon::Sword, 60, 90.0));
        assert_eq!(r.attack_kind, AttackKind::Slash);
        assert_eq!(r.damage, 1);
        assert!(!r.crit);
        assert_eq!(r.fighters[1].hp, 4);

        let r = resolve_exchange(&fighter(Weapon::Sword, 80, 100.0), &fighter(Weapon::Sword, 60, 90.0));
        assert_eq!(r.attack_kind, AttackKind::Slash);
        assert_eq!(r.damage, 2);
        assert!(r.crit);
        assert_eq!(r.fighters[1].hp, 3);

        // Hammer streak 0->1->2->3->3 (no 100% crit), resets on loss
        for (start, expected) in [(0u8, 1u8), (1, 2), (2, 3), (3, 3)] {
            let mut a = fighter(Weapon::Hammer, 80, 100.0);
            a.hammer_streak = start;
            let r = resolve_exchange(&a, &fighter(Weapon::Sword, 60, 90.0));
            assert_eq!(r.attack_kind, AttackKind::Smash);
            assert_eq!(r.damage, expected);
            assert!(!r.crit);
            assert_eq!(r.fighters[0].hammer_streak, expected);
        }
        let mut h_lose = fighter(Weapon::Hammer, 50, 90.0);
        h_lose.hammer_streak = 2;
        let r = resolve_exchange(&fighter(Weapon::Sword, 80, 95.0), &h_lose);
        assert_eq!(r.fighters[1].hammer_streak, 0);

        // Katana uncharged win @ 100% -> 1 dmg
        let r = resolve_exchange(&fighter(Weapon::Katana, 80, 100.0), &fighter(Weapon::Sword, 60, 90.0));
        assert_eq!(r.attack_kind, AttackKind::Slash);
        assert_eq!(r.damage, 1);
        assert!(!r.fighters[0].iai_armed);

        // Katana parry @ 100% blocks Sword crit, Bow, Hammer streak 2, Katana armed Iai
        let mut hammer2 = fighter(Weapon::Hammer, 90, 99.0);
        hammer2.hammer_streak = 2;
        let mut katana_iai = fighter(Weapon::Katana, 90, 100.0);
        katana_iai.iai_armed = true;
        for atk in [
            fighter(Weapon::Sword, 90, 100.0),
            fighter(Weapon::Bow, 90, 100.0),
            hammer2,
            katana_iai,
        ] {
            let r = resolve_exchange(&atk, &fighter(Weapon::Katana, 68, 100.0));
            assert_eq!(r.attack_kind, AttackKind::Parry);
            assert!(r.parried);
            assert_eq!(r.damage, 0);
            assert_eq!(r.fighters[1].hp, DUEL_MAX_HP);
            assert!(r.fighters[1].iai_armed);
            assert_eq!(r.fighters[1].parries_left, 1);
            assert!(!r.fighters[1].marked);
            assert_eq!(r.fighters[0].hammer_streak, 0);
            assert!(!r.fighters[0].iai_armed);
        }

        // AFK Katana (wpm=0, acc=100) cannot parry
        let r = resolve_exchange(&fighter(Weapon::Sword, 70, 95.0), &fighter(Weapon::Katana, 0, 100.0));
        assert!(!r.parried);
        assert_eq!(r.damage, 1);

        // Armed Katana win @ 100% -> 5 dmg Iai one-shot
        let mut k = fighter(Weapon::Katana, 80, 100.0);
        k.iai_armed = true;
        let r = resolve_exchange(&k, &fighter(Weapon::Sword, 60, 90.0));
        assert_eq!(r.attack_kind, AttackKind::Iai);
        assert_eq!(r.damage, 5);
        assert_eq!(r.fighters[1].hp, 0);
        assert!(!r.fighters[0].iai_armed);

        // Armed Katana win @ 99% -> 1 dmg, charge spent
        k.accuracy = 99.0;
        let r = resolve_exchange(&k, &fighter(Weapon::Sword, 60, 90.0));
        assert_eq!(r.attack_kind, AttackKind::Slash);
        assert_eq!(r.damage, 1);
        assert!(!r.fighters[0].iai_armed);

        // Armed Katana losing @ 100% -> cannot parry, takes hit, loses Iai
        let sword = fighter(Weapon::Sword, 80, 95.0);
        let mut k_def = fighter(Weapon::Katana, 68, 100.0);
        k_def.iai_armed = true;
        assert!(!can_attempt_parry(&sword, &k_def));
        let r = resolve_exchange(&sword, &k_def);
        assert!(!r.parried);
        assert_eq!(r.damage, 1);
        assert_eq!(r.fighters[1].hp, DUEL_MAX_HP - 1);
        assert!(!r.fighters[1].iai_armed);

        // Armed Katana vs armed Katana -> winner lands Iai, loser cannot parry, both lose Iai
        let mut k_fast = fighter(Weapon::Katana, 90, 100.0);
        k_fast.iai_armed = true;
        let r = resolve_exchange(&k_fast, &k_def);
        assert_eq!(r.attack_kind, AttackKind::Iai);
        assert!(!r.parried);
        assert_eq!(r.damage, DUEL_MAX_HP);
        assert!(!r.fighters[0].iai_armed);
        assert!(!r.fighters[1].iai_armed);

        // Armed Katana losing @ 92% -> takes hit, Iai broken
        k_def.accuracy = 92.0;
        let r = resolve_exchange(&sword, &k_def);
        assert!(!r.parried);
        assert_eq!(r.damage, 1);
        assert!(!r.fighters[1].iai_armed);

        // Draws expire Iai (1-turn limit) while preserving hammer streak
        let mut a_draw = fighter(Weapon::Katana, 70, 96.02);
        a_draw.iai_armed = true;
        let mut b_draw = fighter(Weapon::Hammer, 70, 96.0);
        b_draw.hammer_streak = 2;
        let r = resolve_exchange(&a_draw, &b_draw);
        assert_eq!(r.attack_kind, AttackKind::Clash);
        assert_eq!(r.winner_idx, None);
        assert_eq!(r.damage, 0);
        assert!(!r.fighters[0].iai_armed);
        assert_eq!(r.fighters[1].hammer_streak, 2);
        let r0 = resolve_exchange(&fighter(Weapon::Sword, 0, 100.0), &fighter(Weapon::Katana, 0, 100.0));
        assert_eq!(r0.attack_kind, AttackKind::Clash);
    }
}
