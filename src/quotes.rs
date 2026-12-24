use rand::Rng;
use serde::{Deserialize, Serialize};

const RAW_QUOTES_JSON: &str = include_str!("../data/quotes.json");

#[derive(Clone, Debug, Deserialize)]
pub struct QuoteDef {
    pub id: u32,
    pub tier: String,
    pub source: String,
    pub text: String,
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
pub struct QuoteMeta {
    pub id: u32,
    pub source: String,
    pub tier: String,
}

impl QuoteDef {
    pub fn meta(&self) -> QuoteMeta {
        QuoteMeta {
            id: self.id,
            source: self.source.clone(),
            tier: self.tier.clone(),
        }
    }
}

pub fn load_quotes() -> Vec<QuoteDef> {
    serde_json::from_str(RAW_QUOTES_JSON).expect("embedded data/quotes.json must be valid JSON")
}

pub fn pick_quote<'a, R: Rng + ?Sized>(
    pool: &'a [QuoteDef],
    length: &str,
    exclude_id: Option<u32>,
    rng: &mut R,
) -> Result<&'a QuoteDef, &'static str> {
    let valid_tier = matches!(length, "all" | "short" | "medium" | "long");
    if !valid_tier {
        return Err("quote_length must be all, short, medium, or long");
    }
    let candidates: Vec<&QuoteDef> = pool
        .iter()
        .filter(|q| length == "all" || q.tier == length)
        .collect();
    if candidates.is_empty() {
        return Err("no quotes available for requested length");
    }
    if candidates.len() > 1 {
        if let Some(skip) = exclude_id {
            let filtered: Vec<&QuoteDef> = candidates
                .iter()
                .copied()
                .filter(|q| q.id != skip)
                .collect();
            if !filtered.is_empty() {
                return Ok(filtered[rng.gen_range(0..filtered.len())]);
            }
        }
    }
    Ok(candidates[rng.gen_range(0..candidates.len())])
}

#[cfg(test)]
mod tests {
    use super::*;
    use rand::rngs::StdRng;
    use rand::SeedableRng;
    use std::collections::HashSet;

    #[test]
    fn embedded_quotes_dataset_is_valid_pure_ascii_and_tiered() {
        let quotes = load_quotes();
        assert!(quotes.len() >= 184);
        let mut ids = HashSet::new();
        let mut texts = HashSet::new();
        let (mut short, mut med, mut long) = (0usize, 0usize, 0usize);
        for q in &quotes {
            assert!(ids.insert(q.id), "duplicate quote id {}", q.id);
            let norm: String = q.text.split_whitespace().collect::<Vec<_>>().join(" ").to_ascii_lowercase();
            assert!(texts.insert(norm), "duplicate quote text {}", q.id);
            assert!(!q.source.trim().is_empty());
            assert!(q.text.split_whitespace().count() >= 8);
            assert!(
                q.text.bytes().all(|b| (0x20..=0x7e).contains(&b)),
                "non-ascii char in quote {}",
                q.id
            );
            match q.tier.as_str() {
                "short" => {
                    assert!((60..=120).contains(&q.text.len()), "short quote {} len {}", q.id, q.text.len());
                    short += 1;
                }
                "medium" => med += 1,
                "long" => long += 1,
                other => panic!("unexpected tier {other}"),
            }
        }
        assert!(short >= 100 && med >= 40 && long >= 35);

        let mut rng = StdRng::seed_from_u64(42);
        let q1 = pick_quote(&quotes, "short", None, &mut rng).unwrap();
        assert_eq!(q1.tier, "short");
        for _ in 0..20 {
            let q2 = pick_quote(&quotes, "short", Some(q1.id), &mut rng).unwrap();
            assert_ne!(q2.id, q1.id);
        }
        assert!(pick_quote(&quotes, "invalid", None, &mut rng).is_err());
    }

    #[test]
    fn quotes_pool_meets_expanded_tier_counts() {
        let quotes = load_quotes();
        assert!(quotes.len() >= 320, "expected >= 320 quotes, got {}", quotes.len());
        let short: Vec<&QuoteDef> = quotes.iter().filter(|q| q.tier == "short").collect();
        let medium: Vec<&QuoteDef> = quotes.iter().filter(|q| q.tier == "medium").collect();
        let long: Vec<&QuoteDef> = quotes.iter().filter(|q| q.tier == "long").collect();
        assert!(short.len() >= 170, "expected >= 170 short quotes, got {}", short.len());
        assert!(medium.len() >= 85, "expected >= 85 medium quotes, got {}", medium.len());
        assert!(long.len() >= 65, "expected >= 65 long quotes, got {}", long.len());
        for q in &short {
            assert!((60..=120).contains(&q.text.len()), "short quote {} len {}", q.id, q.text.len());
        }
        for q in &medium {
            assert!(q.text.len() >= 121, "medium quote {} too short: {}", q.id, q.text.len());
        }
        for q in &long {
            assert!(q.text.len() >= 241, "long quote {} too short: {}", q.id, q.text.len());
        }
    }
}
