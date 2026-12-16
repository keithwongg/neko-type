use rand::Rng;

static RAW_WORDS: &str = include_str!("../data/words.txt");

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
}
