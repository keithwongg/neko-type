use rand::seq::SliceRandom;
use rand::Rng;

static RAW_WORDS: &str = include_str!("../data/words.txt");

pub const CALIBRATION_PAIRS: &[&str] = &["th", "er", "in", "br", "ec", "pl", "qu", "st"];

pub fn is_valid_pair(s: &str) -> bool {
    let b = s.as_bytes();
    b.len() == 2 && b[0].is_ascii_lowercase() && b[1].is_ascii_lowercase()
}

pub fn load_words() -> Vec<&'static str> {
    RAW_WORDS
        .lines()
        .map(str::trim)
        .filter(|w| !w.is_empty() && w.bytes().all(|b| b.is_ascii_lowercase()))
        .collect()
}

pub fn batch_size(duration_secs: u16) -> Option<usize> {
    match duration_secs {
        30 => Some(180),
        60 => Some(360),
        _ => None,
    }
}

pub fn generate_batch<R: Rng + ?Sized>(pool: &[&str], count: usize, rng: &mut R) -> Vec<String> {
    assert!(pool.len() >= 2, "word pool must contain at least 2 words");
    let mut out = Vec::with_capacity(count);
    let mut prev: Option<usize> = None;

    for _ in 0..count {
        let mut idx = rng.gen_range(0..pool.len());
        if Some(idx) == prev {
            idx = (idx + 1 + rng.gen_range(0..pool.len() - 1)) % pool.len();
        }
        prev = Some(idx);
        out.push(pool[idx].to_string());
    }
    out
}

pub fn generate_train_batch<R: Rng + ?Sized>(
    pool: &[&'static str],
    target_pairs: &[String],
    count: usize,
    rng: &mut R,
) -> Vec<String> {
    assert!(pool.len() >= 2, "word pool must contain at least 2 words");
    if count == 0 {
        return Vec::new();
    }
    let clean_targets: Vec<&str> = target_pairs
        .iter()
        .map(String::as_str)
        .filter(|p| is_valid_pair(p))
        .collect();

    let buckets: Vec<Vec<&'static str>> = clean_targets
        .iter()
        .map(|p| pool.iter().copied().filter(|w| w.contains(*p)).collect::<Vec<_>>())
        .filter(|b| !b.is_empty())
        .collect();

    if buckets.is_empty() {
        return generate_batch(pool, count, rng);
    }

    let filler: Vec<&'static str> = {
        let f: Vec<&'static str> = pool
            .iter()
            .copied()
            .filter(|w| !clean_targets.iter().any(|p| w.contains(*p)))
            .collect();
        if f.is_empty() {
            pool.to_vec()
        } else {
            f
        }
    };

    let target_slots = (count * 3 + 2) / 4;
    let filler_slots = count.saturating_sub(target_slots);

    let mut chosen: Vec<&'static str> = Vec::with_capacity(count);
    for i in 0..target_slots {
        let bucket = &buckets[i % buckets.len()];
        chosen.push(bucket[rng.gen_range(0..bucket.len())]);
    }
    for _ in 0..filler_slots {
        chosen.push(filler[rng.gen_range(0..filler.len())]);
    }
    chosen.shuffle(rng);

    // Eliminate any adjacent duplicates by swapping or re-picking cleanly.
    for i in 1..chosen.len() {
        if chosen[i] == chosen[i - 1] {
            let prev = chosen[i - 1];
            let next = chosen.get(i + 1).copied();
            if let Some(swap_idx) = (i + 1..chosen.len()).find(|&j| {
                chosen[j] != prev
                    && (j + 1 >= chosen.len() || chosen[j + 1] != chosen[i])
                    && chosen[j - 1] != chosen[i]
            }) {
                chosen.swap(i, swap_idx);
            } else {
                let replacement = pool
                    .iter()
                    .copied()
                    .find(|&w| w != prev && Some(w) != next)
                    .unwrap_or(pool[0]);
                chosen[i] = replacement;
            }
        }
    }

    chosen.into_iter().map(str::to_string).collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use rand::rngs::StdRng;
    use rand::SeedableRng;

    #[test]
    fn loads_valid_word_pool_and_generates_batches_without_adjacent_repeats() {
        let pool = load_words();
        assert!(pool.len() >= 200);
        assert_eq!(batch_size(30), Some(180));
        assert_eq!(batch_size(60), Some(360));
        assert_eq!(batch_size(45), None);

        let mut rng = StdRng::seed_from_u64(42);
        let batch = generate_batch(&pool, 360, &mut rng);
        assert_eq!(batch.len(), 360);
        assert!(batch.windows(2).all(|pair| pair[0] != pair[1]));
    }

    #[test]
    fn word_pool_has_1000_unique_words_and_rare_letter_coverage() {
        let pool = load_words();
        assert!(pool.len() >= 1000, "expected >= 1000 words, got {}", pool.len());
        let uniq: std::collections::HashSet<&str> = pool.iter().copied().collect();
        assert_eq!(uniq.len(), pool.len(), "duplicate words found in data/words.txt");
        for ch in 'a'..='z' {
            let count = pool.iter().filter(|w| w.contains(ch)).count();
            assert!(count >= 15, "letter '{ch}' only appears in {count} words (need >= 15)");
        }
    }

    #[test]
    fn generate_train_batch_hits_target_ratio_and_handles_unmatchable_pairs() {
        let pool = load_words();
        let mut rng = StdRng::seed_from_u64(42);
        let targets = vec!["qu".to_string(), "br".to_string(), "ec".to_string()];
        let batch = generate_train_batch(&pool, &targets, 50, &mut rng);
        assert_eq!(batch.len(), 50);
        assert!(batch.windows(2).all(|w| w[0] != w[1]), "no adjacent repeats");
        let matched = batch
            .iter()
            .filter(|w| targets.iter().any(|p| w.contains(p.as_str())))
            .count();
        assert!(
            (32..=42).contains(&matched),
            "expected ~75% (~37/50) matching words, got {matched}"
        );
        for p in &targets {
            assert!(
                batch.iter().any(|w| w.contains(p.as_str())),
                "missing coverage for pair {p}"
            );
        }

        // Review Focus #1: unmatchable custom pair falls back cleanly without panic/hang
        let impossible = vec!["qz".to_string()];
        let fallback = generate_train_batch(&pool, &impossible, 25, &mut rng);
        assert_eq!(fallback.len(), 25);
        assert!(fallback.windows(2).all(|w| w[0] != w[1]));

        assert_eq!(CALIBRATION_PAIRS.len(), 8);
        assert!(CALIBRATION_PAIRS.iter().all(|p| is_valid_pair(p)));
    }
}
