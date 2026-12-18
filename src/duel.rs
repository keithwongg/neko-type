use std::collections::HashSet;

use rand::seq::SliceRandom;
use rand::Rng;
use serde::{Deserialize, Serialize};

pub const DUEL_MAX_HP: u8 = 5;
pub const SPELL_WORD_COUNT: usize = 12;
pub const PARRY_MIN_WPM: u32 = 30;
pub const PARRY_MIN_OPPONENT_PCT: u32 = 50;
pub const ALL_ORBS_MASK: u8 = 0b1111;
pub const AIR_WPM_BONUS_PCT: u32 = 12;
pub const AIR_WPM_BONUS_MIN: u32 = 6;
pub const CANONICAL_ELEMENTS: [Element; 4] = [
    Element::Fire,
    Element::Ice,
    Element::Earth,
    Element::Air,
];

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
            Some(s) if s.eq_ignore_ascii_case("staff") || s.eq_ignore_ascii_case("book") => {
                Self::Staff
            }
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

impl Element {
    pub const fn slot(self) -> usize {
        match self {
            Self::Fire => 0,
            Self::Ice => 1,
            Self::Earth => 2,
            Self::Air => 3,
        }
    }

    pub const fn bit(self) -> u8 {
        1 << self.slot()
    }
}

pub fn elements_to_mask(elems: &[Element]) -> u8 {
    elems.iter().fold(0u8, |acc, el| acc | el.bit())
}

pub fn mask_to_elements(mask: u8) -> Vec<Element> {
    CANONICAL_ELEMENTS
        .into_iter()
        .filter(|el| mask & el.bit() != 0)
        .collect()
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
        owned_counts: [u8; 4],
        rng: &mut R,
    ) -> (Vec<String>, Vec<SpellElementTag>) {
        let mut elements = CANONICAL_ELEMENTS;
        elements.shuffle(rng);
        elements.sort_by_key(|el| owned_counts[el.slot()]);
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
    pub orb_mask: u8,
    pub shield: u8,
    pub wpm: u32,
    pub accuracy: f64,
    pub lit_elements: Vec<Element>,
    pub clean_chars: bool,
    pub finished_prompt: bool,
    pub parry_success: bool,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct FighterOutcome {
    pub hp: u8,
    pub iai_armed: bool,
    pub hammer_streak: u8,
    pub orb_mask: u8,
    pub shield: u8,
    pub healed: bool,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct ExchangeOutcome {
    pub attack_kind: AttackKind,
    pub winner_idx: Option<usize>,
    pub loser_idx: Option<usize>,
    pub damage: u8,
    pub crit: bool,
    pub parried: bool,
    pub shield_blocked: bool,
    pub amplified: bool,
    pub lit_elements: Vec<Element>,
    pub fighters: [FighterOutcome; 2],
}

fn merged_orbs(f: &FighterState) -> u8 {
    if f.weapon == Weapon::Staff {
        (f.orb_mask | elements_to_mask(&f.lit_elements)) & ALL_ORBS_MASK
    } else {
        0
    }
}

pub fn effective_wpm(f: &FighterState) -> u32 {
    if f.weapon == Weapon::Staff && f.wpm > 0 && merged_orbs(f) & Element::Air.bit() != 0 {
        let bonus = (f.wpm.saturating_mul(AIR_WPM_BONUS_PCT) / 100).max(AIR_WPM_BONUS_MIN);
        f.wpm.saturating_add(bonus)
    } else {
        f.wpm
    }
}

pub fn pick_duel_winner(a: &FighterState, b: &FighterState) -> Option<(usize, usize)> {
    let aw = effective_wpm(a);
    let bw = effective_wpm(b);
    if aw == 0 && bw == 0 {
        None
    } else if aw != bw {
        Some(if aw > bw { (0, 1) } else { (1, 0) })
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
    let inputs = [a, b];
    let merged = [merged_orbs(a), merged_orbs(b)];
    let newly_lit = [merged[0] & !a.orb_mask, merged[1] & !b.orb_mask];
    let mut fighters = [0usize, 1].map(|i| {
        let f = inputs[i];
        let mut shield = f.shield.min(1);
        if newly_lit[i] & Element::Ice.bit() != 0 {
            shield = 1;
        }
        FighterOutcome {
            hp: f.hp,
            iai_armed: f.iai_armed,
            hammer_streak: f.hammer_streak,
            orb_mask: merged[i],
            shield,
            healed: false,
        }
    });

    let mut attack_kind = AttackKind::Clash;
    let mut winner_idx = None;
    let mut loser_idx = None;
    let mut damage = 0u8;
    let mut crit = false;
    let mut parried = false;
    let mut shield_blocked = false;
    let mut amplified = false;
    let mut lit_elements = Vec::new();

    if let Some((wi, li)) = pick_duel_winner(a, b) {
        let (atk, def) = (inputs[wi], inputs[li]);
        winner_idx = Some(wi);
        loser_idx = Some(li);

        if atk.weapon == Weapon::Staff {
            lit_elements = mask_to_elements(merged[wi]);
        }

        if can_attempt_parry(atk, def) && def.parry_success {
            attack_kind = AttackKind::Parry;
            parried = true;
            fighters[wi].iai_armed = false;
            if atk.weapon == Weapon::Hammer {
                fighters[wi].hammer_streak = 0;
            }
            if atk.weapon == Weapon::Staff && fighters[wi].orb_mask == ALL_ORBS_MASK {
                fighters[wi].orb_mask = 0;
            }
            fighters[li].iai_armed = true;
        } else {
            let (kind, raw_damage) = match atk.weapon {
                Weapon::Sword => {
                    crit = atk.accuracy >= 100.0 && atk.wpm > 0;
                    (AttackKind::Slash, if crit { 2 } else { 1 })
                }
                Weapon::Katana => {
                    let is_iai = atk.iai_armed && atk.accuracy >= 100.0 && atk.wpm > 0;
                    fighters[wi].iai_armed = false;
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
                Weapon::Staff => {
                    if fighters[wi].orb_mask == ALL_ORBS_MASK {
                        amplified = true;
                        fighters[wi].orb_mask = 0;
                        (AttackKind::Beam, 3)
                    } else if fighters[wi].orb_mask & Element::Fire.bit() != 0 {
                        (AttackKind::Beam, 2)
                    } else {
                        (AttackKind::Beam, 1)
                    }
                }
            };
            attack_kind = kind;
            if fighters[li].shield > 0 && raw_damage > 0 {
                damage = raw_damage - 1;
                fighters[li].shield = 0;
                shield_blocked = true;
            } else {
                damage = raw_damage;
            }
            fighters[li].hp = fighters[li].hp.saturating_sub(damage);
            fighters[li].iai_armed = false;
            fighters[li].hammer_streak = 0;
        }
    }

    for i in 0..2 {
        if newly_lit[i] & Element::Earth.bit() != 0
            && fighters[i].hp > 0
            && fighters[i].hp < DUEL_MAX_HP
        {
            fighters[i].hp += 1;
            fighters[i].healed = true;
        }
    }

    ExchangeOutcome {
        attack_kind,
        winner_idx,
        loser_idx,
        damage,
        crit,
        parried,
        shield_blocked,
        amplified,
        lit_elements,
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
            hammer_streak: 0,
            orb_mask: 0,
            shield: 0,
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
            let (words, tags) = pool.generate_prompt(&common, [0; 4], &mut rng);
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
            let (words, _) = pool.generate_prompt(&colliding, [0; 4], &mut rng);
            let uniq: HashSet<&str> = words.iter().map(String::as_str).collect();
            assert_eq!(uniq.len(), SPELL_WORD_COUNT);
        }
    }

    #[test]
    fn spell_prompt_orders_missing_elements_first() {
        let pool = SpellPool::load();
        let common = crate::words::load_words();
        for seed in 0..16u64 {
            let mut rng = StdRng::seed_from_u64(seed);
            let (_, tags) = pool.generate_prompt(&common, [1, 0, 1, 0], &mut rng);
            let first_two: HashSet<Element> = tags[..2].iter().map(|t| t.element).collect();
            let last_two: HashSet<Element> = tags[2..].iter().map(|t| t.element).collect();
            assert_eq!(first_two, HashSet::from([Element::Ice, Element::Air]));
            assert_eq!(last_two, HashSet::from([Element::Fire, Element::Earth]));
            for pair in tags.windows(2) {
                assert!(pair[1].index - pair[0].index >= 2);
            }

            let (_, mirror_tags) = pool.generate_prompt(&common, [2, 1, 0, 1], &mut rng);
            assert_eq!(mirror_tags[0].element, Element::Earth);
            assert_eq!(mirror_tags[3].element, Element::Fire);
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
        assert_eq!(Weapon::from_opt(Some("staff")), Weapon::Staff);
        assert_eq!(Weapon::from_opt(Some("Book")), Weapon::Staff);
        assert_eq!(Weapon::from_opt(Some("BOOK")), Weapon::Staff);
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
        assert_eq!(r.fighters[1].hp, 4);

        let r = resolve_exchange(&fighter(Weapon::Sword, 80, 100.0), &fighter(Weapon::Sword, 60, 90.0));
        assert_eq!(r.attack_kind, AttackKind::Slash);
        assert_eq!(r.damage, 2);
        assert!(r.crit);
        assert_eq!(r.fighters[1].hp, 3);

        // Book (Weapon::Staff) damage matrix: 0 -> 1, Fire -> 2, I/E/A without Fire -> 1, 4/4 -> 3 & clears
        let all_elems = CANONICAL_ELEMENTS;
        let cases: &[(&[Element], u8, bool)] = &[
            (&[], 1, false),
            (&[Element::Fire], 2, false),
            (&[Element::Ice, Element::Earth, Element::Air], 1, false),
            (&[Element::Fire, Element::Ice, Element::Air], 2, false),
            (&all_elems, 3, true),
        ];
        for &(elems, expected_dmg, expected_amp) in cases {
            let mut a = fighter(Weapon::Staff, 75, 96.0);
            a.lit_elements = elems.to_vec();
            let r = resolve_exchange(&a, &fighter(Weapon::Sword, 60, 95.0));
            assert_eq!(r.attack_kind, AttackKind::Beam);
            assert_eq!(r.damage, expected_dmg);
            assert_eq!(r.amplified, expected_amp);
            assert_eq!(r.lit_elements.len(), elems.len());
            if expected_amp {
                assert_eq!(r.fighters[0].orb_mask, 0);
            } else {
                assert_eq!(r.fighters[0].orb_mask, elements_to_mask(elems));
            }
        }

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

        // Katana parry @ 100% blocks Sword crit, Book 4/4 beam (clears orbs), Hammer streak 2, Katana armed Iai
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
            assert_eq!(r.fighters[1].hp, DUEL_MAX_HP);
            assert!(r.fighters[1].iai_armed);
            assert_eq!(r.fighters[0].hammer_streak, 0);
            assert!(!r.fighters[0].iai_armed);
            assert_eq!(r.fighters[0].orb_mask, 0);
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

        // Armed Katana losing @ 100% -> double parry, stays armed
        let mut k_def = fighter(Weapon::Katana, 50, 100.0);
        k_def.iai_armed = true;
        let r = resolve_exchange(&fighter(Weapon::Sword, 80, 95.0), &k_def);
        assert!(r.parried);
        assert!(r.fighters[1].iai_armed);

        // Armed Katana losing @ 92% -> takes hit, Iai broken
        k_def.accuracy = 92.0;
        let r = resolve_exchange(&fighter(Weapon::Sword, 80, 95.0), &k_def);
        assert!(!r.parried);
        assert_eq!(r.damage, 1);
        assert!(!r.fighters[1].iai_armed);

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

    #[test]
    fn book_elements_effects_and_edge_cases() {
        // Fire held persists across a win (<4) and a loss
        let mut book = fighter(Weapon::Staff, 80, 95.0);
        book.orb_mask = Element::Fire.bit();
        let win = resolve_exchange(&book, &fighter(Weapon::Sword, 60, 95.0));
        assert_eq!(win.damage, 2);
        assert_eq!(win.fighters[0].orb_mask, Element::Fire.bit());
        let loss = resolve_exchange(&fighter(Weapon::Sword, 90, 95.0), &book);
        assert_eq!(loss.fighters[1].orb_mask, Element::Fire.bit());

        // Ice first channel blocks 1->0 before damage (still Slash, not Clash), 2->1, Iai 5->4
        let mut ice_book = fighter(Weapon::Staff, 50, 95.0);
        ice_book.lit_elements = vec![Element::Ice];
        let b1 = resolve_exchange(&fighter(Weapon::Sword, 80, 95.0), &ice_book);
        assert_eq!(b1.attack_kind, AttackKind::Slash);
        assert!(b1.shield_blocked);
        assert_eq!(b1.damage, 0);
        assert_eq!(b1.fighters[1].hp, 5);
        assert_eq!(b1.fighters[1].shield, 0);
        assert_eq!(b1.fighters[1].orb_mask, Element::Ice.bit());

        let b2 = resolve_exchange(&fighter(Weapon::Sword, 80, 100.0), &ice_book);
        assert!(b2.shield_blocked);
        assert_eq!(b2.damage, 1);
        assert_eq!(b2.fighters[1].hp, 4);

        let mut iai = fighter(Weapon::Katana, 80, 100.0);
        iai.iai_armed = true;
        let b5 = resolve_exchange(&iai, &ice_book);
        assert!(b5.shield_blocked);
        assert_eq!(b5.damage, 4);
        assert_eq!(b5.fighters[1].hp, 1);

        // Ice does not stack past 1, and re-typing already-held Ice does not re-grant shield
        let mut stacked = fighter(Weapon::Staff, 80, 95.0);
        stacked.shield = 1;
        stacked.lit_elements = vec![Element::Ice];
        assert_eq!(resolve_exchange(&stacked, &fighter(Weapon::Sword, 60, 90.0)).fighters[0].shield, 1);
        let mut repeat_ice = fighter(Weapon::Staff, 80, 95.0);
        repeat_ice.orb_mask = Element::Ice.bit();
        repeat_ice.lit_elements = vec![Element::Ice];
        assert_eq!(resolve_exchange(&repeat_ice, &fighter(Weapon::Sword, 60, 90.0)).fighters[0].shield, 0);

        // Earth heals +1 after damage when 0 < hp < 5 (loss, win, clash), capped at 5, no revive at 0, no repeat
        let mut earth_loss = fighter(Weapon::Staff, 50, 95.0);
        earth_loss.lit_elements = vec![Element::Earth];
        let el = resolve_exchange(&fighter(Weapon::Sword, 80, 95.0), &earth_loss);
        assert_eq!(el.damage, 1);
        assert_eq!(el.fighters[1].hp, 5);
        assert!(el.fighters[1].healed);

        let mut earth_full_win = fighter(Weapon::Staff, 80, 95.0);
        earth_full_win.lit_elements = vec![Element::Earth];
        let ef = resolve_exchange(&earth_full_win, &fighter(Weapon::Sword, 60, 95.0));
        assert_eq!(ef.fighters[0].hp, 5);
        assert!(!ef.fighters[0].healed);

        let mut earth_hurt_win = fighter(Weapon::Staff, 80, 95.0);
        earth_hurt_win.hp = 3;
        earth_hurt_win.lit_elements = vec![Element::Earth];
        let ew = resolve_exchange(&earth_hurt_win, &fighter(Weapon::Sword, 60, 95.0));
        assert_eq!(ew.fighters[0].hp, 4);
        assert!(ew.fighters[0].healed);

        let mut earth_lethal = fighter(Weapon::Staff, 50, 95.0);
        earth_lethal.hp = 1;
        earth_lethal.lit_elements = vec![Element::Earth];
        let ed = resolve_exchange(&fighter(Weapon::Sword, 80, 95.0), &earth_lethal);
        assert_eq!(ed.fighters[1].hp, 0);
        assert!(!ed.fighters[1].healed);

        let mut earth_repeat = fighter(Weapon::Staff, 80, 95.0);
        earth_repeat.hp = 3;
        earth_repeat.orb_mask = Element::Earth.bit();
        earth_repeat.lit_elements = vec![Element::Earth];
        let er = resolve_exchange(&earth_repeat, &fighter(Weapon::Sword, 60, 95.0));
        assert_eq!(er.fighters[0].hp, 3);
        assert!(!er.fighters[0].healed);

        // Air tailwind: +12% min +6 when wpm > 0, 0 when wpm == 0, raw wpm kept in can_attempt_parry
        let mut air40 = fighter(Weapon::Staff, 40, 95.0);
        air40.orb_mask = Element::Air.bit();
        assert_eq!(effective_wpm(&air40), 46);
        let mut air90 = fighter(Weapon::Staff, 90, 95.0);
        air90.lit_elements = vec![Element::Air];
        assert_eq!(effective_wpm(&air90), 100);
        assert!(can_attempt_parry(&air90, &fighter(Weapon::Katana, 45, 100.0)));
        let mut air0 = fighter(Weapon::Staff, 0, 100.0);
        air0.orb_mask = Element::Air.bit();
        assert_eq!(effective_wpm(&air0), 0);
        assert_eq!(pick_duel_winner(&air0, &fighter(Weapon::Sword, 1, 90.0)), Some((1, 0)));

        // 4/4 Surge stays armed on loss and clash; Katana parry keeps <4 orbs
        let mut surge = fighter(Weapon::Staff, 50, 95.0);
        surge.orb_mask = Element::Fire.bit() | Element::Ice.bit() | Element::Earth.bit();
        surge.lit_elements = vec![Element::Air];
        let sl = resolve_exchange(&fighter(Weapon::Sword, 90, 95.0), &surge);
        assert_eq!(sl.fighters[1].orb_mask, ALL_ORBS_MASK);
        let mut clash_book = fighter(Weapon::Staff, 60, 95.0);
        clash_book.hp = 3;
        clash_book.orb_mask = Element::Fire.bit() | Element::Air.bit();
        clash_book.lit_elements = vec![Element::Ice, Element::Earth];
        let cl = resolve_exchange(&clash_book, &fighter(Weapon::Sword, 67, 95.0));
        assert_eq!(cl.attack_kind, AttackKind::Clash);
        assert_eq!(cl.fighters[0].orb_mask, ALL_ORBS_MASK);
        assert_eq!(cl.fighters[0].shield, 1);
        assert_eq!(cl.fighters[0].hp, 4);
        assert!(cl.fighters[0].healed);

        let mut two_orbs = fighter(Weapon::Staff, 80, 95.0);
        two_orbs.lit_elements = vec![Element::Fire, Element::Ice];
        let pr = resolve_exchange(&two_orbs, &fighter(Weapon::Katana, 45, 100.0));
        assert!(pr.parried);
        assert_eq!(pr.fighters[0].orb_mask, Element::Fire.bit() | Element::Ice.bit());
        assert_eq!(pr.lit_elements, vec![Element::Fire, Element::Ice]);
    }
}
