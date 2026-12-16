use rand::Rng;
use serde::Serialize;

pub const GACHA_COST_SINGLE: u32 = 100;
pub const GACHA_COST_FIVE: u32 = 450;
pub const MAX_HOUSE_BONUS_PCT: u32 = 50;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Rarity {
    Common,
    Rare,
    Epic,
    Legendary,
}

impl Rarity {
    pub const fn house_bonus_pct(self) -> u32 {
        match self {
            Rarity::Common => 1,
            Rarity::Rare => 2,
            Rarity::Epic => 4,
            Rarity::Legendary => 6,
        }
    }

    pub const fn dupe_refund(self) -> u32 {
        match self {
            Rarity::Common => 25,
            Rarity::Rare => 45,
            Rarity::Epic => 75,
            Rarity::Legendary => 120,
        }
    }
}

#[derive(Clone, Copy, Serialize)]
pub struct CatPalette {
    pub o: &'static str,
    pub f: &'static str,
    pub s: &'static str,
    pub b: &'static str,
    pub e: &'static str,
    pub k: &'static str,
    pub w: &'static str,
}

#[derive(Clone, Copy, Serialize)]
pub struct CatDef {
    pub id: &'static str,
    pub name: &'static str,
    pub rarity: Rarity,
    pub house_bonus_pct: u32,
    pub accessory: Option<&'static str>,
    pub palette: CatPalette,
    pub trail: [&'static str; 6],
}

#[derive(Clone, Copy, Serialize)]
pub struct HouseTierDef {
    pub tier: u8,
    pub name: &'static str,
    pub capacity: usize,
    pub floor_cols: u8,
    pub floor_rows: u8,
    pub wall_slots: u8,
    pub cost: u32,
}

#[derive(Clone, Copy, Serialize)]
pub struct ThemeDef {
    pub id: &'static str,
    pub name: &'static str,
    pub cost: u32,
    pub primary: &'static str,
    pub secondary: &'static str,
}

#[derive(Clone, Copy, Serialize)]
pub struct DecorDef {
    pub id: &'static str,
    pub name: &'static str,
    pub zone: &'static str,
    pub cost: u32,
}

pub const CATS: &[CatDef] = &[
    // Common (6 cats, 55% pull rate, +1% house bonus)
    CatDef {
        id: "mochi",
        name: "Mochi",
        rarity: Rarity::Common,
        house_bonus_pct: 1,
        accessory: None,
        palette: CatPalette { o: "#241b18", f: "#e89c52", s: "#b8662c", b: "#f7ead8", e: "#e89598", k: "#1b1918", w: "#ffffff" },
        trail: ["#ff4b5c", "#ff9a3c", "#ffe156", "#6bcb77", "#4d96ff", "#9b5de5"],
    },
    CatDef {
        id: "sesame",
        name: "Sesame",
        rarity: Rarity::Common,
        house_bonus_pct: 1,
        accessory: None,
        palette: CatPalette { o: "#1a1c20", f: "#5d6470", s: "#3c414a", b: "#eef1f5", e: "#e298a0", k: "#1a1c20", w: "#ffffff" },
        trail: ["#e2e8f0", "#cbd5e1", "#94a3b8", "#64748b", "#94a3b8", "#f1f5f9"],
    },
    CatDef {
        id: "cream",
        name: "Pudding",
        rarity: Rarity::Common,
        house_bonus_pct: 1,
        accessory: None,
        palette: CatPalette { o: "#38281d", f: "#f4d58d", s: "#d8a855", b: "#fff8e7", e: "#f2a6a6", k: "#2b1e16", w: "#ffffff" },
        trail: ["#fff3b0", "#ffd166", "#f4a261", "#e9c46a", "#ffe8a3", "#fff8d6"],
    },
    CatDef {
        id: "cocoa",
        name: "Cocoa",
        rarity: Rarity::Common,
        house_bonus_pct: 1,
        accessory: None,
        palette: CatPalette { o: "#211510", f: "#8c5b40", s: "#573524", b: "#e8d5c0", e: "#d98d8d", k: "#4cc9f0", w: "#ffffff" },
        trail: ["#d4a373", "#bc8a5f", "#a47148", "#e6ccb2", "#ddb892", "#ede0d4"],
    },
    CatDef {
        id: "snowball",
        name: "Snowball",
        rarity: Rarity::Common,
        house_bonus_pct: 1,
        accessory: None,
        palette: CatPalette { o: "#2b2d38", f: "#f7f8fc", s: "#d6dce8", b: "#ffffff", e: "#f4a6b8", k: "#3a86ff", w: "#ffffff" },
        trail: ["#caf0f8", "#ade8f4", "#90e0ef", "#ffffff", "#d8f3dc", "#e0fbfc"],
    },
    CatDef {
        id: "marmalade",
        name: "Biscuit",
        rarity: Rarity::Common,
        house_bonus_pct: 1,
        accessory: None,
        palette: CatPalette { o: "#2e1d12", f: "#d97b38", s: "#9e4d18", b: "#fae5c8", e: "#eb9a9a", k: "#241b18", w: "#ffffff" },
        trail: ["#ffbe0b", "#fb5607", "#ff9f1c", "#ffbf69", "#ffd166", "#fff1d0"],
    },
    // Rare (5 cats, 30% pull rate, +2% house bonus)
    CatDef {
        id: "matcha",
        name: "Matcha",
        rarity: Rarity::Rare,
        house_bonus_pct: 2,
        accessory: Some("leaf"),
        palette: CatPalette { o: "#1b261e", f: "#77b28c", s: "#4b7f60", b: "#f5f0dc", e: "#f2a6a6", k: "#1b1918", w: "#ffffff" },
        trail: ["#f4f1bb", "#ffe156", "#80ed99", "#56c596", "#38a3a5", "#a8e6cf"],
    },
    CatDef {
        id: "sakura",
        name: "Sakura",
        rarity: Rarity::Rare,
        house_bonus_pct: 2,
        accessory: Some("ribbon"),
        palette: CatPalette { o: "#331e27", f: "#f2a7bb", s: "#d97a96", b: "#fff4f0", e: "#ffcad4", k: "#2b1e24", w: "#ffffff" },
        trail: ["#ff8fab", "#ffb3c6", "#ffd6a5", "#fdffb6", "#caffbf", "#bdb2ff"],
    },
    CatDef {
        id: "blueberry",
        name: "Berry",
        rarity: Rarity::Rare,
        house_bonus_pct: 2,
        accessory: Some("scarf"),
        palette: CatPalette { o: "#1b2238", f: "#7289da", s: "#4c62b3", b: "#edf2ff", e: "#f29cb8", k: "#1b2238", w: "#ffffff" },
        trail: ["#a0c4ff", "#bdb2ff", "#9bf6ff", "#72efdd", "#80ffdb", "#ffc6ff"],
    },
    CatDef {
        id: "calico",
        name: "Patches",
        rarity: Rarity::Rare,
        house_bonus_pct: 2,
        accessory: Some("bell"),
        palette: CatPalette { o: "#241b18", f: "#fff6eb", s: "#d97736", b: "#3b2c26", e: "#f29ca3", k: "#241b18", w: "#ffffff" },
        trail: ["#ff6b6b", "#ffd166", "#fff6eb", "#ff9f1c", "#f4a261", "#e76f51"],
    },
    CatDef {
        id: "latte",
        name: "Latte",
        rarity: Rarity::Rare,
        house_bonus_pct: 2,
        accessory: Some("glasses"),
        palette: CatPalette { o: "#2c2018", f: "#c8a27c", s: "#99704b", b: "#fbf2e6", e: "#e69c9c", k: "#2c2018", w: "#ffffff" },
        trail: ["#f5ebe0", "#e3d5ca", "#d5bdaf", "#d6ccc2", "#edede9", "#e5a95c"],
    },
    // Epic (3 cats, 12% pull rate, +4% house bonus)
    CatDef {
        id: "midnight",
        name: "Midnight",
        rarity: Rarity::Epic,
        house_bonus_pct: 4,
        accessory: Some("star"),
        palette: CatPalette { o: "#0f0f1c", f: "#363858", s: "#22243d", b: "#545780", e: "#c77dff", k: "#ffd166", w: "#fff8d6" },
        trail: ["#ff2e93", "#b5179e", "#7209b7", "#4361ee", "#4cc9f0", "#80ffdb"],
    },
    CatDef {
        id: "wizard",
        name: "Merlin",
        rarity: Rarity::Epic,
        house_bonus_pct: 4,
        accessory: Some("wizard"),
        palette: CatPalette { o: "#1d132e", f: "#6f4e9c", s: "#4d3275", b: "#ede4ff", e: "#f2a6d4", k: "#ffe156", w: "#ffffff" },
        trail: ["#9d4edd", "#c77dff", "#e0aaff", "#ffd166", "#72efdd", "#48bfe3"],
    },
    CatDef {
        id: "cyber",
        name: "Pixel",
        rarity: Rarity::Epic,
        house_bonus_pct: 4,
        accessory: Some("visor"),
        palette: CatPalette { o: "#0d1f26", f: "#48cae4", s: "#0096c7", b: "#e0fbfc", e: "#ff4d94", k: "#ff4d94", w: "#ffffff" },
        trail: ["#00f5d4", "#00bbf9", "#9b5de5", "#f15bb5", "#fee440", "#00f5d4"],
    },
    // Legendary (2 cats, 3% pull rate, +6% house bonus)
    CatDef {
        id: "royal",
        name: "King Neko",
        rarity: Rarity::Legendary,
        house_bonus_pct: 6,
        accessory: Some("crown"),
        palette: CatPalette { o: "#33220a", f: "#f5c249", s: "#d4941c", b: "#fff9e6", e: "#f28482", k: "#2b1e16", w: "#ffffff" },
        trail: ["#ffd700", "#ffbe0b", "#ff595e", "#ff924c", "#8ac926", "#1982c4"],
    },
    CatDef {
        id: "celestial",
        name: "Astral",
        rarity: Rarity::Legendary,
        house_bonus_pct: 6,
        accessory: Some("halo"),
        palette: CatPalette { o: "#241c3b", f: "#e4dcff", s: "#b8a6f2", b: "#ffffff", e: "#ffb3d9", k: "#6c63ff", w: "#ffffff" },
        trail: ["#ffadad", "#ffd6a5", "#fdffb6", "#caffbf", "#9bf6ff", "#bdb2ff"],
    },
];

pub const HOUSE_TIERS: &[HouseTierDef] = &[
    HouseTierDef { tier: 0, name: "Cozy Studio", capacity: 4, floor_cols: 6, floor_rows: 3, wall_slots: 4, cost: 0 },
    HouseTierDef { tier: 1, name: "Garden Cottage", capacity: 7, floor_cols: 8, floor_rows: 3, wall_slots: 6, cost: 400 },
    HouseTierDef { tier: 2, name: "Sunlit Loft", capacity: 12, floor_cols: 10, floor_rows: 4, wall_slots: 8, cost: 1000 },
    HouseTierDef { tier: 3, name: "Grand Cat Mansion", capacity: 18, floor_cols: 12, floor_rows: 4, wall_slots: 10, cost: 2200 },
];

pub const WALL_THEMES: &[ThemeDef] = &[
    ThemeDef { id: "cream", name: "Milk-Tea Plaster", cost: 0, primary: "#f6ebd8", secondary: "#ead9be" },
    ThemeDef { id: "matcha", name: "Matcha Wainscot", cost: 120, primary: "#dfecd8", secondary: "#c4d9ba" },
    ThemeDef { id: "sakura", name: "Sakura Stripes", cost: 160, primary: "#f9e3e8", secondary: "#f0cbd4" },
    ThemeDef { id: "midnight", name: "Starry Night", cost: 220, primary: "#222542", secondary: "#1a1d36" },
];

pub const FLOOR_THEMES: &[ThemeDef] = &[
    ThemeDef { id: "oak", name: "Warm Oak", cost: 0, primary: "#d7a978", secondary: "#c69460" },
    ThemeDef { id: "tatami", name: "Cozy Tatami", cost: 140, primary: "#c8cf92", secondary: "#b4bd7d" },
    ThemeDef { id: "checkered", name: "Cafe Tile", cost: 180, primary: "#f3e8d6", secondary: "#c79b79" },
    ThemeDef { id: "plush", name: "Cloud Carpet", cost: 240, primary: "#e4d8ec", secondary: "#d4c3e0" },
];

pub const DECOR_ITEMS: &[DecorDef] = &[
    DecorDef { id: "bowl", name: "Food Bowl", zone: "floor", cost: 50 },
    DecorDef { id: "cushion", name: "Cozy Cushion", zone: "floor", cost: 60 },
    DecorDef { id: "plant", name: "Monstera Plant", zone: "floor", cost: 80 },
    DecorDef { id: "scratcher", name: "Scratching Post", zone: "floor", cost: 90 },
    DecorDef { id: "rug", name: "Woven Cat Rug", zone: "floor", cost: 110 },
    DecorDef { id: "bookshelf", name: "Mini Bookshelf", zone: "floor", cost: 160 },
    DecorDef { id: "cat_tree", name: "Wooden Cat Tree", zone: "floor", cost: 180 },
    DecorDef { id: "fish_tank", name: "Pixel Fish Tank", zone: "floor", cost: 260 },
    DecorDef { id: "cat_poster", name: "Framed Paw Art", zone: "wall", cost: 75 },
    DecorDef { id: "window", name: "Sunny Window", zone: "wall", cost: 100 },
    DecorDef { id: "shelf", name: "Floating Shelf", zone: "wall", cost: 130 },
    DecorDef { id: "fairy_lights", name: "Fairy Lights", zone: "wall", cost: 150 },
];

pub fn find_cat(id: &str) -> Option<&'static CatDef> {
    CATS.iter().find(|c| c.id == id)
}

pub fn find_house_tier(tier: u8) -> Option<&'static HouseTierDef> {
    HOUSE_TIERS.iter().find(|h| h.tier == tier)
}

pub fn find_wall_theme(id: &str) -> Option<&'static ThemeDef> {
    WALL_THEMES.iter().find(|t| t.id == id)
}

pub fn find_floor_theme(id: &str) -> Option<&'static ThemeDef> {
    FLOOR_THEMES.iter().find(|t| t.id == id)
}

pub fn find_decor(id: &str) -> Option<&'static DecorDef> {
    DECOR_ITEMS.iter().find(|d| d.id == id)
}

fn pick_cat_of_rarity<R: Rng + ?Sized>(rarity: Rarity, rng: &mut R) -> &'static CatDef {
    let matches: Vec<&'static CatDef> = CATS.iter().filter(|c| c.rarity == rarity).collect();
    matches[rng.gen_range(0..matches.len())]
}

fn roll_rarity<R: Rng + ?Sized>(min_rare: bool, rng: &mut R) -> Rarity {
    if min_rare {
        let r = rng.gen_range(0..45);
        if r < 30 {
            Rarity::Rare
        } else if r < 42 {
            Rarity::Epic
        } else {
            Rarity::Legendary
        }
    } else {
        let r = rng.gen_range(0..100);
        if r < 55 {
            Rarity::Common
        } else if r < 85 {
            Rarity::Rare
        } else if r < 97 {
            Rarity::Epic
        } else {
            Rarity::Legendary
        }
    }
}

pub fn roll_gacha_batch<R: Rng + ?Sized>(count: u8, rng: &mut R) -> Vec<&'static CatDef> {
    let mut out = Vec::with_capacity(usize::from(count));
    let mut has_rare_plus = false;
    for i in 0..count {
        let guarantee = count == 5 && i == 4 && !has_rare_plus;
        let rarity = roll_rarity(guarantee, rng);
        if rarity != Rarity::Common {
            has_rare_plus = true;
        }
        out.push(pick_cat_of_rarity(rarity, rng));
    }
    out
}

#[derive(Serialize)]
pub struct GachaMeta {
    pub cost_single: u32,
    pub cost_five: u32,
    pub rates: GachaRates,
}

#[derive(Serialize)]
pub struct GachaRates {
    pub common: u8,
    pub rare: u8,
    pub epic: u8,
    pub legendary: u8,
}

#[derive(Serialize)]
pub struct CatalogPayload {
    pub cats: &'static [CatDef],
    pub house_tiers: &'static [HouseTierDef],
    pub wall_themes: &'static [ThemeDef],
    pub floor_themes: &'static [ThemeDef],
    pub decor_items: &'static [DecorDef],
    pub gacha: GachaMeta,
}

pub fn full_catalog() -> CatalogPayload {
    CatalogPayload {
        cats: CATS,
        house_tiers: HOUSE_TIERS,
        wall_themes: WALL_THEMES,
        floor_themes: FLOOR_THEMES,
        decor_items: DECOR_ITEMS,
        gacha: GachaMeta {
            cost_single: GACHA_COST_SINGLE,
            cost_five: GACHA_COST_FIVE,
            rates: GachaRates {
                common: 55,
                rare: 30,
                epic: 12,
                legendary: 3,
            },
        },
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use rand::rngs::StdRng;
    use rand::SeedableRng;

    #[test]
    fn five_pull_always_guarantees_at_least_one_rare_plus() {
        let mut rng = StdRng::seed_from_u64(12345);
        for _ in 0..200 {
            let batch = roll_gacha_batch(5, &mut rng);
            assert_eq!(batch.len(), 5);
            assert!(batch.iter().any(|c| c.rarity != Rarity::Common));
        }
        assert_eq!(CATS.len(), 16);
        assert_eq!(HOUSE_TIERS.len(), 4);
        assert_eq!(DECOR_ITEMS.len(), 12);
    }
}
