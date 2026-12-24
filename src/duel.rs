use serde::{Deserialize, Serialize};

pub const DUEL_MAX_HP: u8 = 5;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum AttackKind {
    Clash,
    Slash,
}

#[derive(Clone, Debug)]
pub struct FighterState {
    pub hp: u8,
    pub wpm: u32,
    pub accuracy: f64,
    pub clean_chars: bool,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct FighterOutcome {
    pub hp: u8,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct ExchangeOutcome {
    pub attack_kind: AttackKind,
    pub winner_idx: Option<usize>,
    pub loser_idx: Option<usize>,
    pub damage: u8,
    pub crit: bool,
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

pub fn resolve_exchange(a: &FighterState, b: &FighterState) -> ExchangeOutcome {
    let inputs = [a, b];
    let mut fighters = [0usize, 1].map(|i| FighterOutcome { hp: inputs[i].hp });

    let mut attack_kind = AttackKind::Clash;
    let mut winner_idx = None;
    let mut loser_idx = None;
    let mut damage = 0u8;
    let mut crit = false;

    if let Some((wi, li)) = pick_duel_winner(a, b) {
        let (atk, def) = (inputs[wi], inputs[li]);
        winner_idx = Some(wi);
        loser_idx = Some(li);
        crit = atk.accuracy >= 100.0 && atk.clean_chars && atk.wpm > 0;
        damage = if crit { 2 } else { 1 };
        attack_kind = AttackKind::Slash;
        fighters[li].hp = def.hp.saturating_sub(damage);
    }

    ExchangeOutcome {
        attack_kind,
        winner_idx,
        loser_idx,
        damage,
        crit,
        fighters,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn fighter(hp: u8, wpm: u32, accuracy: f64, clean_chars: bool) -> FighterState {
        FighterState {
            hp,
            wpm,
            accuracy,
            clean_chars,
        }
    }

    #[test]
    fn pure_sword_combat_rules() {
        // Faster WPM at <100% accuracy -> Slash 1 dmg
        let r1 = resolve_exchange(&fighter(DUEL_MAX_HP, 80, 95.0, true), &fighter(DUEL_MAX_HP, 60, 90.0, true));
        assert_eq!(r1.attack_kind, AttackKind::Slash);
        assert_eq!(r1.winner_idx, Some(0));
        assert_eq!(r1.loser_idx, Some(1));
        assert_eq!(r1.damage, 1);
        assert!(!r1.crit);
        assert_eq!(r1.fighters[0].hp, 5);
        assert_eq!(r1.fighters[1].hp, 4);

        // Faster WPM at 100% accuracy & clean_chars -> Slash 2 dmg CRIT
        let r2 = resolve_exchange(&fighter(DUEL_MAX_HP, 80, 100.0, true), &fighter(DUEL_MAX_HP, 60, 100.0, true));
        assert_eq!(r2.attack_kind, AttackKind::Slash);
        assert_eq!(r2.damage, 2);
        assert!(r2.crit);
        assert_eq!(r2.fighters[1].hp, 3);

        // 100% accuracy but dirty chars -> 1 dmg, no CRIT
        let r3 = resolve_exchange(&fighter(DUEL_MAX_HP, 80, 100.0, false), &fighter(DUEL_MAX_HP, 60, 90.0, true));
        assert_eq!(r3.attack_kind, AttackKind::Slash);
        assert_eq!(r3.damage, 1);
        assert!(!r3.crit);

        // Same WPM, accuracy diff >= 0.05 -> higher accuracy wins (CRIT at 100%)
        let r4 = resolve_exchange(&fighter(5, 70, 95.0, true), &fighter(5, 70, 100.0, true));
        assert_eq!(r4.winner_idx, Some(1));
        assert_eq!(r4.loser_idx, Some(0));
        assert_eq!(r4.damage, 2);
        assert!(r4.crit);
        assert_eq!(r4.fighters[0].hp, 3);

        // Same WPM, accuracy diff < 0.05, or both 0 WPM -> Clash 0 dmg
        let clash = resolve_exchange(&fighter(5, 70, 96.02, true), &fighter(5, 70, 96.0, true));
        assert_eq!(clash.attack_kind, AttackKind::Clash);
        assert_eq!(clash.winner_idx, None);
        assert_eq!(clash.loser_idx, None);
        assert_eq!(clash.damage, 0);
        assert!(!clash.crit);

        let zero = resolve_exchange(&fighter(5, 0, 100.0, true), &fighter(5, 0, 100.0, true));
        assert_eq!(zero.attack_kind, AttackKind::Clash);
        assert_eq!(zero.damage, 0);

        // HP saturates at 0 on lethal CRIT
        let lethal = resolve_exchange(&fighter(5, 90, 100.0, true), &fighter(1, 50, 90.0, true));
        assert_eq!(lethal.damage, 2);
        assert!(lethal.crit);
        assert_eq!(lethal.fighters[1].hp, 0);
    }
}
