use std::collections::HashSet;

use rand::seq::SliceRandom;
use rand::Rng;
use serde::{Deserialize, Serialize};

pub const DUEL_MAX_HP: u8 = 5;
pub const SPELL_WORD_COUNT: usize = 12;
pub const PARRY_MIN_WPM: u32 = 30;
pub const PARRY_MIN_OPPONENT_PCT: u32 = 50;

static RAW_SPELLS: &str = include_str!("../data/spells.txt");

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Weapon {
    #[default]
    Sword,
    Staff,
    Katana,
    Hammer,
}

impl Weapon {
    pub fn from_opt(raw: Option<&str>) -> Self {
        match raw.map(str::trim) {
            Some(s) if s.eq_ignore_ascii_case("staff") => Self::Staff,
            Some(s) if s.eq_ignore_ascii_case("katana") => Self::Katana,
            Some(s) if s.eq_ignore_ascii_case("hammer") => Self::Hammer,
            _ => Self::Sword,
        }
    }

    pub fn random<R: Rng + ?Sized>(rng: &mut R) -> Self {
        match rng.gen_range(0..4) {
            0 => Self::Sword,
            1 => Self::Staff,
            2 => Self::Katana,
            _ => Self::Hammer,
        }
    }

    #[allow(dead_code)]
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Sword => "sword",
            Self::Staff => "staff",
            Self::Katana => "katana",
            Self::Hammer => "hammer",
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Element {
    Fire,
    Ice,
    Earth,
    Air,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum AttackKind {
    Clash,
    Slash,
    Beam,
    Iai,
    Smash,
    Parry,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
pub struct SpellElementTag {
    pub index: usize,
    pub element: Element,
}

#[derive(Clone, Debug)]
pub struct SpellPool {
    fire: Vec<&'static str>,
    ice: Vec<&'static str>,
    earth: Vec<&'static str>,
    air: Vec<&'static str>,
}

impl SpellPool {
    pub fn load() -> Self {
        let mut fire = Vec::new();
        let mut ice = Vec::new();
        let mut earth = Vec::new();
        let mut air = Vec::new();
        let mut seen = HashSet::new();
        let mut section = "";

        for raw in RAW_SPELLS.lines() {
            let line = raw.trim();
            if line.is_empty() || line.starts_with('#') {
                continue;
            }
            if line.starts_with('[') && line.ends_with(']') {
                section = &line[1..line.len() - 1];
                continue;
            }
            assert!(
                line.bytes().all(|b| b.is_ascii_lowercase()) && line.len() >= 7,
                "spell word must be ASCII lowercase >= 7 chars: {line}"
            );
            assert!(seen.insert(line), "duplicate spell word: {line}");
            match section {
                "fire" => fire.push(line),
                "ice" => ice.push(line),
                "earth" => earth.push(line),
                "air" => air.push(line),
                other => panic!("unknown spells.txt section: {other}"),
            }
        }
        assert!(fire.len() >= 16, "need >= 16 fire spell words");
        assert!(ice.len() >= 16, "need >= 16 ice spell words");
        assert!(earth.len() >= 16, "need >= 16 earth spell words");
        assert!(air.len() >= 16, "need >= 16 air spell words");

        Self {
            fire,
            ice,
            earth,
            air,
        }
    }

    pub fn generate_prompt<R: Rng + ?Sized>(
        &self,
        common_words: &[&str],
        rng: &mut R,
    ) -> (Vec<String>, Vec<SpellElementTag>) {
        let mut elements = [Element::Fire, Element::Ice, Element::Earth, Element::Air];
        elements.shuffle(rng);
        let indices = [
            rng.gen_range(1..=2),
            rng.gen_range(4..=5),
            rng.gen_range(7..=8),
            10,
        ];
        let mut words = vec![String::new(); SPELL_WORD_COUNT];
        let mut chosen_set = HashSet::with_capacity(SPELL_WORD_COUNT);
        let mut tags = Vec::with_capacity(4);
        for (slot, element) in indices.into_iter().zip(elements) {
            let bucket = match element {
                Element::Fire => &self.fire,
                Element::Ice => &self.ice,
                Element::Earth => &self.earth,
                Element::Air => &self.air,
            };
            let chosen = bucket[rng.gen_range(0..bucket.len())];
            words[slot] = chosen.to_string();
            chosen_set.insert(chosen);
            tags.push(SpellElementTag { index: slot, element });
        }

        let mut candidates: Vec<&str> = Vec::with_capacity(common_words.len());
        let mut seen_cand = HashSet::with_capacity(common_words.len());
        for &w in common_words {
            if !chosen_set.contains(w) && seen_cand.insert(w) {
                candidates.push(w);
            }
        }
        let filler_needed = SPELL_WORD_COUNT - tags.len();
        assert!(candidates.len() >= filler_needed, "need >= {filler_needed} distinct common words");
        candidates.shuffle(rng);
        let mut cand_iter = candidates.into_iter();
        for w in &mut words {
            if w.is_empty() {
                *w = cand_iter.next().expect("checked filler_needed").to_string();
            }
        }
        (words, tags)
    }
}

pub fn count_lit_elements(
    spell_words: &[String],
    tags: &[SpellElementTag],
    completed_words: &[String],
    current_word: &str,
) -> Vec<Element> {
    let mut lit = Vec::new();
    for tag in tags {
        let Some(target) = spell_words.get(tag.index) else {
            continue;
        };
        let matched = if let Some(typed) = completed_words.get(tag.index) {
            typed == target
        } else {
            tag.index == completed_words.len() && current_word == target
        };
        if matched {
            lit.push(tag.element);
        }
    }
    lit
}

pub fn estimate_bot_lit_elements(
    spell_words: &[String],
    tags: &[SpellElementTag],
    reached_chars: usize,
    accuracy: f64,
) -> Vec<Element> {
    let mut end_offsets = Vec::with_capacity(spell_words.len());
    let mut cursor = 0usize;
    for w in spell_words {
        cursor += w.len();
        end_offsets.push(cursor);
        cursor += 1; // space
    }
    let mut lit: Vec<Element> = tags
        .iter()
        .filter(|t| {
            end_offsets
                .get(t.index)
                .is_some_and(|&end| reached_chars >= end)
        })
        .map(|t| t.element)
        .collect();
    let drop_count = if accuracy >= 97.0 {
        0
    } else if accuracy >= 90.0 {
        1
    } else {
        2
    };
    let keep = lit.len().saturating_sub(drop_count);
    lit.truncate(keep);
    lit
}

#[derive(Clone, Debug)]
pub struct FighterState {
    pub weapon: Weapon,
    pub hp: u8,
    pub iai_armed: bool,
    pub hammer_streak: u8,
    pub wpm: u32,
    pub accuracy: f64,
    pub lit_elements: Vec<Element>,
    pub clean_chars: bool,
    pub finished_prompt: bool,
    pub parry_success: bool,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct ExchangeOutcome {
    pub attack_kind: AttackKind,
    pub winner_idx: Option<usize>,
    pub loser_idx: Option<usize>,
    pub damage: u8,
    pub crit: bool,
    pub parried: bool,
    pub amplified: bool,
    pub lit_elements: Vec<Element>,
    pub updated_attacker_iai: bool,
    pub updated_attacker_streak: u8,
    pub updated_defender_hp: u8,
    pub updated_defender_iai: bool,
    pub updated_defender_streak: u8,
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
        && def.accuracy >= 100.0
        && def.clean_chars
        && (def.finished_prompt
            || (def.wpm >= PARRY_MIN_WPM
                && def.wpm.saturating_mul(100) >= atk.wpm.saturating_mul(PARRY_MIN_OPPONENT_PCT)))
}

pub fn resolve_exchange(a: &FighterState, b: &FighterState) -> ExchangeOutcome {
    let outcome = pick_duel_winner(a, b);

    let Some((wi, li)) = outcome else {
        return ExchangeOutcome {
            attack_kind: AttackKind::Clash,
            winner_idx: None,
            loser_idx: None,
            damage: 0,
            crit: false,
            parried: false,
            amplified: false,
            lit_elements: Vec::new(),
            updated_attacker_iai: a.iai_armed,
            updated_attacker_streak: a.hammer_streak,
            updated_defender_hp: b.hp,
            updated_defender_iai: b.iai_armed,
            updated_defender_streak: b.hammer_streak,
        };
    };

    let (atk, def) = if wi == 0 { (a, b) } else { (b, a) };

    if can_attempt_parry(atk, def) && def.parry_success {
        return ExchangeOutcome {
            attack_kind: AttackKind::Parry,
            winner_idx: Some(wi),
            loser_idx: Some(li),
            damage: 0,
            crit: false,
            parried: true,
            amplified: false,
            lit_elements: if atk.weapon == Weapon::Staff {
                atk.lit_elements.clone()
            } else {
                Vec::new()
            },
            updated_attacker_iai: false,
            updated_attacker_streak: if atk.weapon == Weapon::Hammer {
                0
            } else {
                atk.hammer_streak
            },
            updated_defender_hp: def.hp,
            updated_defender_iai: true,
            updated_defender_streak: def.hammer_streak,
        };
    }

    let mut crit = false;
    let mut amplified = false;
    let mut lit_elements = Vec::new();
    let mut next_atk_iai = atk.iai_armed;
    let mut next_atk_streak = atk.hammer_streak;

    let (attack_kind, damage) = match atk.weapon {
        Weapon::Sword => {
            crit = atk.accuracy >= 100.0 && atk.wpm > 0;
            (AttackKind::Slash, if crit { 2 } else { 1 })
        }
        Weapon::Katana => {
            let is_iai = atk.iai_armed && atk.accuracy >= 100.0 && atk.wpm > 0;
            next_atk_iai = false;
            if is_iai {
                (AttackKind::Iai, DUEL_MAX_HP)
            } else {
                (AttackKind::Slash, 1)
            }
        }
        Weapon::Hammer => {
            next_atk_streak = (atk.hammer_streak + 1).min(3);
            (AttackKind::Smash, next_atk_streak)
        }
        Weapon::Staff => {
            lit_elements = atk.lit_elements.clone();
            let count = lit_elements.len();
            amplified = count >= 4;
            let dmg = match count {
                0 | 1 => 1,
                2 | 3 => 2,
                _ => 3,
            };
            (AttackKind::Beam, dmg)
        }
    };

    ExchangeOutcome {
        attack_kind,
        winner_idx: Some(wi),
        loser_idx: Some(li),
        damage,
        crit,
        parried: false,
        amplified,
        lit_elements,
        updated_attacker_iai: next_atk_iai,
        updated_attacker_streak: next_atk_streak,
        updated_defender_hp: def.hp.saturating_sub(damage),
        updated_defender_iai: false,
        updated_defender_streak: 0,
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
            hammer_streak: 0,
            wpm,
            accuracy,
            lit_elements: Vec::new(),
            clean_chars: true,
            finished_prompt: false,
            parry_success: true,
        }
    }

    #[test]
    fn spell_pool_loads_valid_unique_words_and_generates_non_adjacent_prompt() {
        let pool = SpellPool::load();
        let common = crate::words::load_words();
        let common_set: HashSet<&str> = common.iter().copied().collect();
        assert!(pool.fire.len() >= 16);
        assert!(pool.ice.len() >= 16);
        assert!(pool.earth.len() >= 16);
        assert!(pool.air.len() >= 16);

        let mut all = HashSet::new();
        for w in pool
            .fire
            .iter()
            .chain(&pool.ice)
            .chain(&pool.earth)
            .chain(&pool.air)
        {
            assert!(w.bytes().all(|b| b.is_ascii_lowercase()));
            assert!(w.len() >= 7, "spell word too short: {w}");
            assert!(!common_set.contains(w), "spell word overlaps common pool: {w}");
            assert!(all.insert(*w));
        }

        let mut rng = StdRng::seed_from_u64(7);
        for _ in 0..50 {
            let (words, tags) = pool.generate_prompt(&common, &mut rng);
            assert_eq!(words.len(), SPELL_WORD_COUNT);
            assert_eq!(tags.len(), 4);
            assert!((1..=2).contains(&tags[0].index));
            assert!((4..=5).contains(&tags[1].index));
            assert!((7..=8).contains(&tags[2].index));
            assert_eq!(tags[3].index, 10);
            for pair in tags.windows(2) {
                assert!(pair[1].index - pair[0].index >= 2);
            }
            let elems: HashSet<Element> = tags.iter().map(|t| t.element).collect();
            assert_eq!(elems.len(), 4);
            let tag_indices: HashSet<usize> = tags.iter().map(|t| t.index).collect();
            for tag in &tags {
                let bucket = match tag.element {
                    Element::Fire => &pool.fire,
                    Element::Ice => &pool.ice,
                    Element::Earth => &pool.earth,
                    Element::Air => &pool.air,
                };
                assert!(bucket.contains(&words[tag.index].as_str()));
            }
            for (idx, w) in words.iter().enumerate() {
                if !tag_indices.contains(&idx) {
                    assert!(common_set.contains(w.as_str()), "untagged word not common: {w}");
                }
            }
            let uniq_words: HashSet<&str> = words.iter().map(String::as_str).collect();
            assert_eq!(uniq_words.len(), SPELL_WORD_COUNT);
        }

        // Collision check: common_words contains pool.fire[0]
        let colliding: Vec<&str> = std::iter::once(pool.fire[0])
            .chain(common.iter().copied().take(15))
            .collect();
        for _ in 0..30 {
            let (words, _) = pool.generate_prompt(&colliding, &mut rng);
            let uniq: HashSet<&str> = words.iter().map(String::as_str).collect();
            assert_eq!(uniq.len(), SPELL_WORD_COUNT);
        }
    }

    #[test]
    fn katana_parry_anti_cheat_and_qte_flag() {
        let atk = fighter(Weapon::Sword, 80, 95.0);
        let mut def = fighter(Weapon::Katana, 10, 100.0);
        assert!(!can_attempt_parry(&atk, &def));
        def.wpm = 29;
        assert!(!can_attempt_parry(&fighter(Weapon::Sword, 50, 95.0), &def));
        def.wpm = 30;
        assert!(can_attempt_parry(&fighter(Weapon::Sword, 50, 95.0), &def));
        def.wpm = 39;
        assert!(!can_attempt_parry(&atk, &def));
        def.wpm = 40;
        assert!(can_attempt_parry(&atk, &def));
        def.clean_chars = false;
        assert!(!can_attempt_parry(&atk, &def));
        def.clean_chars = true;
        def.wpm = 20;
        def.finished_prompt = true;
        assert!(can_attempt_parry(&atk, &def));

        def.wpm = 40;
        def.finished_prompt = false;
        def.parry_success = false;
        let miss = resolve_exchange(&atk, &def);
        assert!(!miss.parried);
        assert_eq!(miss.damage, 1);
        def.parry_success = true;
        assert!(resolve_exchange(&atk, &def).parried);
    }

    #[test]
    fn spell_orbs_and_combat_matrix() {
        assert_eq!(Weapon::from_opt(Some("katana")), Weapon::Katana);
        assert_eq!(Weapon::from_opt(Some("unknown")), Weapon::Sword);
        assert_eq!(Weapon::from_opt(None), Weapon::Sword);
        let mut wrng = StdRng::seed_from_u64(1);
        let _ = Weapon::random(&mut wrng);

        // count_lit_elements: completed, frontier current_word, misspelled, unreached
        let sw: Vec<String> = ["a", "ember", "b", "glacier", "c", "basalt", "d", "zephyr"]
            .into_iter()
            .map(String::from)
            .collect();
        let tags = vec![
            SpellElementTag { index: 1, element: Element::Fire },
            SpellElementTag { index: 3, element: Element::Ice },
            SpellElementTag { index: 5, element: Element::Earth },
            SpellElementTag { index: 7, element: Element::Air },
        ];
        let lit = count_lit_elements(
            &sw,
            &tags,
            &["a".into(), "ember".into(), "b".into(), "glacir".into(), "c".into()],
            "basalt",
        );
        assert_eq!(lit, vec![Element::Fire, Element::Earth]);
        let lit_partial = count_lit_elements(&sw, &tags, &["a".into()], "emb");
        assert!(lit_partial.is_empty());

        // estimate_bot_lit_elements
        assert_eq!(estimate_bot_lit_elements(&sw, &tags, 200, 98.0).len(), 4);
        assert_eq!(estimate_bot_lit_elements(&sw, &tags, 200, 93.0).len(), 3);
        assert_eq!(estimate_bot_lit_elements(&sw, &tags, 200, 80.0).len(), 2);
        assert_eq!(estimate_bot_lit_elements(&sw, &tags, 0, 50.0).len(), 0);

        // Sword 1 dmg vs 2 dmg crit
        let r = resolve_exchange(&fighter(Weapon::Sword, 80, 95.0), &fighter(Weapon::Sword, 60, 90.0));
        assert_eq!(r.attack_kind, AttackKind::Slash);
        assert_eq!(r.damage, 1);
        assert!(!r.crit);
        assert_eq!(r.updated_defender_hp, 4);

        let r = resolve_exchange(&fighter(Weapon::Sword, 80, 100.0), &fighter(Weapon::Sword, 60, 90.0));
        assert_eq!(r.attack_kind, AttackKind::Slash);
        assert_eq!(r.damage, 2);
        assert!(r.crit);
        assert_eq!(r.updated_defender_hp, 3);

        // Staff 0..=4 orbs
        let all_elems = [Element::Fire, Element::Ice, Element::Earth, Element::Air];
        for (n, expected_dmg) in [(0usize, 1u8), (1, 1), (2, 2), (3, 2), (4, 3)] {
            let mut a = fighter(Weapon::Staff, 75, 96.0);
            a.lit_elements = all_elems[..n].to_vec();
            let r = resolve_exchange(&a, &fighter(Weapon::Sword, 60, 95.0));
            assert_eq!(r.attack_kind, AttackKind::Beam);
            assert_eq!(r.damage, expected_dmg);
            assert_eq!(r.amplified, n == 4);
        }

        // Hammer streak 0->1->2->3->3 (no 100% crit), resets on loss
        for (start, expected) in [(0u8, 1u8), (1, 2), (2, 3), (3, 3)] {
            let mut a = fighter(Weapon::Hammer, 80, 100.0);
            a.hammer_streak = start;
            let r = resolve_exchange(&a, &fighter(Weapon::Sword, 60, 90.0));
            assert_eq!(r.attack_kind, AttackKind::Smash);
            assert_eq!(r.damage, expected);
            assert!(!r.crit);
            assert_eq!(r.updated_attacker_streak, expected);
        }
        let mut h_lose = fighter(Weapon::Hammer, 50, 90.0);
        h_lose.hammer_streak = 2;
        let r = resolve_exchange(&fighter(Weapon::Sword, 80, 95.0), &h_lose);
        assert_eq!(r.updated_defender_streak, 0);

        // Katana uncharged win @ 100% -> 1 dmg
        let r = resolve_exchange(&fighter(Weapon::Katana, 80, 100.0), &fighter(Weapon::Sword, 60, 90.0));
        assert_eq!(r.attack_kind, AttackKind::Slash);
        assert_eq!(r.damage, 1);
        assert!(!r.updated_attacker_iai);

        // Katana parry @ 100% blocks Sword crit, Staff 4/4 beam, Hammer streak 2, Katana armed Iai
        let mut staff4 = fighter(Weapon::Staff, 90, 99.0);
        staff4.lit_elements = all_elems.to_vec();
        let mut hammer2 = fighter(Weapon::Hammer, 90, 99.0);
        hammer2.hammer_streak = 2;
        let mut katana_iai = fighter(Weapon::Katana, 90, 100.0);
        katana_iai.iai_armed = true;
        for atk in [fighter(Weapon::Sword, 90, 100.0), staff4, hammer2, katana_iai] {
            let r = resolve_exchange(&atk, &fighter(Weapon::Katana, 45, 100.0));
            assert_eq!(r.attack_kind, AttackKind::Parry);
            assert!(r.parried);
            assert_eq!(r.damage, 0);
            assert_eq!(r.updated_defender_hp, DUEL_MAX_HP);
            assert!(r.updated_defender_iai);
            assert_eq!(r.updated_attacker_streak, 0);
            assert!(!r.updated_attacker_iai);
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
        assert_eq!(r.updated_defender_hp, 0);
        assert!(!r.updated_attacker_iai);

        // Armed Katana win @ 99% -> 1 dmg, charge spent
        k.accuracy = 99.0;
        let r = resolve_exchange(&k, &fighter(Weapon::Sword, 60, 90.0));
        assert_eq!(r.attack_kind, AttackKind::Slash);
        assert_eq!(r.damage, 1);
        assert!(!r.updated_attacker_iai);

        // Armed Katana losing @ 100% -> double parry, stays armed
        let mut k_def = fighter(Weapon::Katana, 50, 100.0);
        k_def.iai_armed = true;
        let r = resolve_exchange(&fighter(Weapon::Sword, 80, 95.0), &k_def);
        assert!(r.parried);
        assert!(r.updated_defender_iai);

        // Armed Katana losing @ 92% -> takes hit, Iai broken
        k_def.accuracy = 92.0;
        let r = resolve_exchange(&fighter(Weapon::Sword, 80, 95.0), &k_def);
        assert!(!r.parried);
        assert_eq!(r.damage, 1);
        assert!(!r.updated_defender_iai);

        // Draws preserve state
        let mut a_draw = fighter(Weapon::Katana, 70, 96.02);
        a_draw.iai_armed = true;
        let mut b_draw = fighter(Weapon::Hammer, 70, 96.0);
        b_draw.hammer_streak = 2;
        let r = resolve_exchange(&a_draw, &b_draw);
        assert_eq!(r.attack_kind, AttackKind::Clash);
        assert_eq!(r.winner_idx, None);
        assert_eq!(r.damage, 0);
        let r0 = resolve_exchange(&fighter(Weapon::Sword, 0, 100.0), &fighter(Weapon::Katana, 0, 100.0));
        assert_eq!(r0.attack_kind, AttackKind::Clash);
    }
}
