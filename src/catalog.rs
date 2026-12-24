use rand::Rng;
use serde::Serialize;

pub const GACHA_COST_SINGLE: u32 = 150;
pub const GACHA_COST_FIVE: u32 = 675;
pub const GACHA_COST_HUNDRED: u32 = 13_500;
pub const MAX_HOUSE_BONUS_PCT: u32 = 50;
pub const FRIENDSHIP_RUNS_PER_PCT: u32 = 100;
pub const EVENT_RACE_COMPENSATION_POINTS: u32 = 2_000;
pub const EVENT_RACE_WINDOW_SECS: i64 = 5;
pub const BIG_SPENDER_THRESHOLD: u64 = 100_000;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Rarity {
    Common,
    Rare,
    Epic,
    Legendary,
    God,
    Event,
}

impl Rarity {
    pub const fn house_bonus_pct(self) -> u32 {
        match self {
            Rarity::Common => 1,
            Rarity::Rare => 2,
            Rarity::Epic => 4,
            Rarity::Legendary => 6,
            Rarity::God => 10,
            Rarity::Event => 12,
        }
    }

    pub const fn dupe_refund(self) -> u32 {
        match self {
            Rarity::Common => 35,
            Rarity::Rare => 65,
            Rarity::Epic => 110,
            Rarity::Legendary => 200,
            Rarity::God => 500,
            Rarity::Event => EVENT_RACE_COMPENSATION_POINTS,
        }
    }
}

#[derive(Clone, Copy, Debug, Serialize)]
pub struct EventDef {
    pub id: &'static str,
    pub season_label: &'static str,
    pub title: &'static str,
    pub theme: &'static str,
    pub cat_id: &'static str,
    pub rate_bps: u32,
    pub active: bool,
}

pub const EVENTS: &[EventDef] = &[EventDef {
    id: "xmas-2026",
    season_label: "Christmas 2026",
    title: "Christmas Event: Santa Cat",
    theme: "christmas",
    cat_id: "santa",
    rate_bps: 10,
    active: true,
}];

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum SpecialPresentation {
    Gift,
    Unbox,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(tag = "kind", rename_all = "lowercase")]
pub enum SpecialReward {
    Decor { item_id: &'static str, count: u32 },
    Points { amount: u32 },
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
pub struct SpecialEventDef {
    pub id: &'static str,
    /// Inclusive SGT (UTC+8) start date, formatted YYYY-MM-DD.
    pub start_date: &'static str,
    /// Optional inclusive SGT (UTC+8) end date (`None` = stays available until claimed).
    #[serde(skip_serializing_if = "Option::is_none")]
    pub end_date: Option<&'static str>,
    pub synced_only: bool,
    pub presentation: SpecialPresentation,
    pub title: &'static str,
    pub message: &'static str,
    pub reward: SpecialReward,
}

// Add future seasonal gifts or holiday drops by appending a SpecialEventDef entry here.
pub const SPECIAL_EVENTS: &[SpecialEventDef] = &[
    SpecialEventDef {
        id: "xmas-day-2026",
        start_date: "2026-12-25",
        end_date: None,
        synced_only: true,
        presentation: SpecialPresentation::Gift,
        title: "Merry Christmas!",
        message: "Thank you so much for playing neko type. Really appreciate all the positivity and feedback received - it means a lot to me. Here's a free gift, hope you like it :). There will be more seasonal updates soon, so keep a lookout for that. Wishing you a wonderful Christmas and a Happy Meow Year!",
        reward: SpecialReward::Decor {
            item_id: "christmas_tree",
            count: 1,
        },
    },
    SpecialEventDef {
        id: "boxing-day-2026",
        start_date: "2026-12-26",
        end_date: None,
        synced_only: true,
        presentation: SpecialPresentation::Unbox,
        title: "Happy Boxing Day!",
        message: "It's boxing day! Unbox your present! Thanks for playing neko type!",
        reward: SpecialReward::Points { amount: 10_000 },
    },
];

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
    #[serde(skip_serializing_if = "Option::is_none")]
    pub event_id: Option<&'static str>,
}

#[derive(Clone, Copy, Serialize)]
pub struct DecorDef {
    pub id: &'static str,
    pub name: &'static str,
    pub zone: &'static str,
    pub cost: u32,
    pub span_x: u8,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub event_id: Option<&'static str>,
}

#[derive(Clone, Copy, Serialize)]
pub struct AccessoryDef {
    pub id: &'static str,
    pub name: &'static str,
    pub slot: &'static str,
    pub cost: u32,
    pub exclusive: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub event_id: Option<&'static str>,
}

#[derive(Clone, Copy, Serialize)]
pub struct BadgeDef {
    pub id: &'static str,
    pub name: &'static str,
    pub description: &'static str,
    pub icon: &'static str,
}

#[derive(Clone, Copy, Serialize)]
pub struct StoryChapterDef {
    pub id: u8,
    pub title: &'static str,
    pub subtitle: &'static str,
    pub theme: &'static str,
    pub passage: &'static str,
    pub star2_wpm: u32,
    pub star2_acc: f64,
    pub star3_wpm: u32,
    pub star3_acc: f64,
    pub first_clear_bonus: u32,
    pub reward_accessory: Option<&'static str>,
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
    CatDef {
        id: "tofu",
        name: "Tofu",
        rarity: Rarity::Common,
        house_bonus_pct: 1,
        accessory: None,
        palette: CatPalette { o: "#382e24", f: "#f7f3e8", s: "#dfd5c0", b: "#fffdf8", e: "#f2b5b5", k: "#2b2119", w: "#ffffff" },
        trail: ["#fffdf8", "#f7f3e8", "#ede4d3", "#e6d7be", "#f5efe2", "#ffffff"],
    },
    CatDef {
        id: "ash",
        name: "Ash",
        rarity: Rarity::Common,
        house_bonus_pct: 1,
        accessory: None,
        palette: CatPalette { o: "#1f242c", f: "#9aa4b2", s: "#677280", b: "#edf2f7", e: "#e6a4b4", k: "#222730", w: "#ffffff" },
        trail: ["#edf2f7", "#cbd5e1", "#94a3b8", "#64748b", "#cbd5e1", "#f8fafc"],
    },
    CatDef {
        id: "cinnamon",
        name: "Cinnamon",
        rarity: Rarity::Common,
        house_bonus_pct: 1,
        accessory: None,
        palette: CatPalette { o: "#29140d", f: "#b85d38", s: "#7d351b", b: "#f6e5d2", e: "#e5989b", k: "#29140d", w: "#ffffff" },
        trail: ["#e07a5f", "#c96643", "#b85d38", "#f2cc8f", "#e6b89c", "#f6e5d2"],
    },
    CatDef {
        id: "tux",
        name: "Tux",
        rarity: Rarity::Common,
        house_bonus_pct: 1,
        accessory: None,
        palette: CatPalette { o: "#111317", f: "#2c2f36", s: "#16181d", b: "#ffffff", e: "#f0a6b8", k: "#ffd166", w: "#ffffff" },
        trail: ["#2c2f36", "#495057", "#adb5bd", "#ffffff", "#dee2e6", "#6c757d"],
    },
    // Rare (8 cats, 25% pull rate, +2% house bonus)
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
    CatDef {
        id: "honey",
        name: "Honey",
        rarity: Rarity::Rare,
        house_bonus_pct: 2,
        accessory: Some("antenna"),
        palette: CatPalette { o: "#33210b", f: "#f2b84b", s: "#c9831e", b: "#fff7dc", e: "#f2a0a0", k: "#2b1d0c", w: "#ffffff" },
        trail: ["#ffbe0b", "#ffd166", "#ffe8a3", "#f4a261", "#ffd166", "#fff3b0"],
    },
    CatDef {
        id: "mint",
        name: "Mint",
        rarity: Rarity::Rare,
        house_bonus_pct: 2,
        accessory: Some("bow"),
        palette: CatPalette { o: "#1b2e28", f: "#98e2c6", s: "#5fb899", b: "#f3fff9", e: "#f7a8b8", k: "#1b2e28", w: "#ffffff" },
        trail: ["#98e2c6", "#72efdd", "#a8e6cf", "#d8f3dc", "#ffccd5", "#e0fbfc"],
    },
    CatDef {
        id: "peach",
        name: "Peach",
        rarity: Rarity::Rare,
        house_bonus_pct: 2,
        accessory: Some("petal"),
        palette: CatPalette { o: "#3b1f1b", f: "#f7a88f", s: "#d97762", b: "#fff3ee", e: "#ff8fab", k: "#331c18", w: "#ffffff" },
        trail: ["#ffadad", "#ffd6a5", "#f7a88f", "#ffcad4", "#ffe5d9", "#ffb5a7"],
    },
    // Epic (6 cats, 8.5% pull rate, +4% house bonus)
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
    CatDef {
        id: "boba",
        name: "Boba",
        rarity: Rarity::Epic,
        house_bonus_pct: 4,
        accessory: Some("straw"),
        palette: CatPalette { o: "#291b12", f: "#c99c6b", s: "#4a3222", b: "#f8ecdc", e: "#e5989b", k: "#241710", w: "#ffffff" },
        trail: ["#d4a373", "#faedcd", "#c99c6b", "#4a3222", "#e6ccb2", "#fff5e4"],
    },
    CatDef {
        id: "kitsune",
        name: "Kitsune",
        rarity: Rarity::Epic,
        house_bonus_pct: 4,
        accessory: Some("mask"),
        palette: CatPalette { o: "#2b1616", f: "#fffaf5", s: "#e0483e", b: "#ffffff", e: "#ff758f", k: "#d93829", w: "#ffffff" },
        trail: ["#ff4d4d", "#ff9f1c", "#fffaf5", "#ff6b6b", "#ffd166", "#ffffff"],
    },
    CatDef {
        id: "sushi",
        name: "Sushi",
        rarity: Rarity::Epic,
        house_bonus_pct: 4,
        accessory: Some("headband"),
        palette: CatPalette { o: "#1d2621", f: "#ff7f5c", s: "#26322b", b: "#ffffff", e: "#ffb4a2", k: "#1d2621", w: "#ffffff" },
        trail: ["#ff7f5c", "#ffffff", "#26322b", "#ff9f7f", "#80ed99", "#ffffff"],
    },
    // Legendary (4 cats, 1.5% pull rate, +6% house bonus)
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
    CatDef {
        id: "sora",
        name: "Sora",
        rarity: Rarity::Legendary,
        house_bonus_pct: 6,
        accessory: Some("sparkle"),
        palette: CatPalette { o: "#2c3038", f: "#56ccf2", s: "#2f9ec8", b: "#ffffff", e: "#ff6b81", k: "#2c3038", w: "#ffffff" },
        trail: ["#56ccf2", "#8ce4ff", "#ffffff", "#ff8fab", "#ffd166", "#56ccf2"],
    },
    CatDef {
        id: "phoenix",
        name: "Phoenix",
        rarity: Rarity::Legendary,
        house_bonus_pct: 6,
        accessory: Some("flame"),
        palette: CatPalette { o: "#2e100d", f: "#e84838", s: "#b32419", b: "#ffd166", e: "#ff9f1c", k: "#fff3b0", w: "#ffffff" },
        trail: ["#e84838", "#ff6d00", "#ff9e00", "#ffd166", "#fff3b0", "#ff4d6d"],
    },
    // God (1 cat, 0.01% pull rate, +10% house bonus)
    CatDef {
        id: "prismatic",
        name: "Prismatic",
        rarity: Rarity::God,
        house_bonus_pct: 10,
        accessory: Some("prism"),
        palette: CatPalette { o: "#2c1e4a", f: "#f7f2ff", s: "#c8b6ff", b: "#ffffff", e: "#ff99c8", k: "#00c8ff", w: "#ffffff" },
        trail: ["#ff4b5c", "#ff9a3c", "#ffe156", "#52d681", "#4cc9f0", "#b565f7"],
    },
    // Event (1-of-1 seasonal cats; excluded from regular Discovery Dex and regular pool)
    CatDef {
        id: "santa",
        name: "Santa Cat",
        rarity: Rarity::Event,
        house_bonus_pct: 12,
        accessory: Some("santa_hat"),
        palette: CatPalette { o: "#3b1d24", f: "#d93848", s: "#a82432", b: "#fffaf5", e: "#ff9eb5", k: "#1f2937", w: "#ffffff" },
        trail: ["#d93848", "#ffffff", "#38a169", "#ffe169", "#7ee8fa", "#ffafcc"],
    },
];

pub const HOUSE_TIERS: &[HouseTierDef] = &[
    HouseTierDef { tier: 0, name: "Cozy Studio", capacity: 4, floor_cols: 6, floor_rows: 3, wall_slots: 4, cost: 0 },
    HouseTierDef { tier: 1, name: "Garden Cottage", capacity: 7, floor_cols: 8, floor_rows: 3, wall_slots: 6, cost: 400 },
    HouseTierDef { tier: 2, name: "Sunlit Loft", capacity: 12, floor_cols: 10, floor_rows: 4, wall_slots: 8, cost: 1000 },
    HouseTierDef { tier: 3, name: "Grand Cat Mansion", capacity: 18, floor_cols: 12, floor_rows: 4, wall_slots: 10, cost: 2200 },
];

pub const WALL_THEMES: &[ThemeDef] = &[
    ThemeDef { id: "cream", name: "Milk-Tea Plaster", cost: 0, primary: "#f6ebd8", secondary: "#ead9be", event_id: None },
    ThemeDef { id: "matcha", name: "Matcha Wainscot", cost: 120, primary: "#dfecd8", secondary: "#c4d9ba", event_id: None },
    ThemeDef { id: "brick", name: "Warm Brick", cost: 150, primary: "#b86b52", secondary: "#d9c5b2", event_id: None },
    ThemeDef { id: "sakura", name: "Sakura Stripes", cost: 160, primary: "#f9e3e8", secondary: "#f0cbd4", event_id: None },
    ThemeDef { id: "sky", name: "Daydream Sky", cost: 170, primary: "#b7def7", secondary: "#fffaf2", event_id: None },
    ThemeDef { id: "lavender", name: "Lavender Dots", cost: 180, primary: "#e6ddf5", secondary: "#c6b3e8", event_id: None },
    ThemeDef { id: "bamboo", name: "Bamboo Grove", cost: 200, primary: "#c9dfc0", secondary: "#7ba16f", event_id: None },
    ThemeDef { id: "midnight", name: "Starry Night", cost: 220, primary: "#222542", secondary: "#1a1d36", event_id: None },
    ThemeDef { id: "sunset", name: "Peach Sunset", cost: 240, primary: "#f7b28b", secondary: "#f28482", event_id: None },
    ThemeDef { id: "library", name: "Walnut Panel", cost: 260, primary: "#6e4b36", secondary: "#4f3424", event_id: None },
    // Christmas Event Wallpapers
    ThemeDef { id: "snowfall", name: "Snowfall Night", cost: 220, primary: "#1e3a5f", secondary: "#d9f0ff", event_id: Some("xmas-2026") },
    ThemeDef { id: "gingerbread", name: "Gingerbread Cabin", cost: 240, primary: "#b86f3c", secondary: "#fff6e8", event_id: Some("xmas-2026") },
];

pub const FLOOR_THEMES: &[ThemeDef] = &[
    ThemeDef { id: "oak", name: "Warm Oak", cost: 0, primary: "#d7a978", secondary: "#c69460", event_id: None },
    ThemeDef { id: "pine", name: "Honey Pine", cost: 120, primary: "#e6c38c", secondary: "#d4ab6e", event_id: None },
    ThemeDef { id: "tatami", name: "Cozy Tatami", cost: 140, primary: "#c8cf92", secondary: "#b4bd7d", event_id: None },
    ThemeDef { id: "walnut", name: "Dark Walnut", cost: 160, primary: "#6b4832", secondary: "#523523", event_id: None },
    ThemeDef { id: "checkered", name: "Cafe Tile", cost: 180, primary: "#f3e8d6", secondary: "#c79b79", event_id: None },
    ThemeDef { id: "herringbone", name: "Herringbone", cost: 200, primary: "#cfa170", secondary: "#b58352", event_id: None },
    ThemeDef { id: "terracotta", name: "Terracotta", cost: 210, primary: "#c97453", secondary: "#e2bfa8", event_id: None },
    ThemeDef { id: "stone", name: "Garden Stone", cost: 230, primary: "#b7bec4", secondary: "#8e98a1", event_id: None },
    ThemeDef { id: "plush", name: "Cloud Carpet", cost: 240, primary: "#e4d8ec", secondary: "#d4c3e0", event_id: None },
    ThemeDef { id: "marble", name: "Cream Marble", cost: 280, primary: "#f2efe9", secondary: "#d4cfc5", event_id: None },
    // Christmas Event Floors
    ThemeDef { id: "snowdrift", name: "Fresh Snow", cost: 220, primary: "#e8f4fc", secondary: "#c3dff2", event_id: Some("xmas-2026") },
    ThemeDef { id: "peppermint", name: "Candy Tile", cost: 240, primary: "#f7ebe0", secondary: "#d64545", event_id: Some("xmas-2026") },
];

pub const DECOR_ITEMS: &[DecorDef] = &[
    DecorDef { id: "bowl", name: "Food Bowl", zone: "floor", cost: 50, span_x: 1, event_id: None },
    DecorDef { id: "cushion", name: "Cozy Cushion", zone: "floor", cost: 60, span_x: 1, event_id: None },
    DecorDef { id: "plant", name: "Monstera Plant", zone: "floor", cost: 80, span_x: 1, event_id: None },
    DecorDef { id: "scratcher", name: "Scratching Post", zone: "floor", cost: 90, span_x: 1, event_id: None },
    DecorDef { id: "rug", name: "Woven Cat Rug", zone: "floor", cost: 110, span_x: 1, event_id: None },
    DecorDef { id: "bookshelf", name: "Mini Bookshelf", zone: "floor", cost: 160, span_x: 1, event_id: None },
    DecorDef { id: "cat_tree", name: "Wooden Cat Tree", zone: "floor", cost: 180, span_x: 1, event_id: None },
    DecorDef { id: "fish_tank", name: "Pixel Fish Tank", zone: "floor", cost: 260, span_x: 1, event_id: None },
    DecorDef { id: "cat_poster", name: "Framed Paw Art", zone: "wall", cost: 75, span_x: 1, event_id: None },
    DecorDef { id: "window", name: "Sunny Window", zone: "wall", cost: 100, span_x: 1, event_id: None },
    DecorDef { id: "shelf", name: "Floating Shelf", zone: "wall", cost: 130, span_x: 1, event_id: None },
    DecorDef { id: "fairy_lights", name: "Fairy Lights", zone: "wall", cost: 150, span_x: 1, event_id: None },
    // Christmas Event Decor
    DecorDef { id: "snowman", name: "Snowman", zone: "floor", cost: 150, span_x: 1, event_id: Some("xmas-2026") },
    DecorDef { id: "christmas_tree", name: "Christmas Tree", zone: "floor", cost: 250, span_x: 1, event_id: Some("xmas-2026") },
    DecorDef { id: "reindeer", name: "Reindeer", zone: "floor", cost: 350, span_x: 2, event_id: Some("xmas-2026") },
];

pub const ACCESSORIES: &[AccessoryDef] = &[
    // 8 Purchasable Hats + 1 Journey Ch. 8 Exclusive Hat + Event Hats
    AccessoryDef { id: "beanie", name: "Cozy Beanie", slot: "hat", cost: 80, exclusive: false, event_id: None },
    AccessoryDef { id: "beret", name: "Cafe Beret", slot: "hat", cost: 100, exclusive: false, event_id: None },
    AccessoryDef { id: "straw_hat", name: "Sun Straw Hat", slot: "hat", cost: 120, exclusive: false, event_id: None },
    AccessoryDef { id: "party_hat", name: "Party Cone", slot: "hat", cost: 120, exclusive: false, event_id: None },
    AccessoryDef { id: "top_hat", name: "Dapper Top Hat", slot: "hat", cost: 160, exclusive: false, event_id: None },
    AccessoryDef { id: "witch_hat", name: "Starry Witch Hat", slot: "hat", cost: 200, exclusive: false, event_id: None },
    AccessoryDef { id: "chef_hat", name: "Bakery Chef Hat", slot: "hat", cost: 220, exclusive: false, event_id: None },
    AccessoryDef { id: "royal_crown", name: "Mini Gold Crown", slot: "hat", cost: 320, exclusive: false, event_id: None },
    AccessoryDef { id: "traveler_cap", name: "Explorer Cap", slot: "hat", cost: 0, exclusive: true, event_id: None },
    AccessoryDef { id: "santa_hat", name: "Santa Hat", slot: "hat", cost: 180, exclusive: false, event_id: Some("xmas-2026") },
    // 6 Necklaces + Event Neck/Face Accessories
    AccessoryDef { id: "red_collar", name: "Classic Collar", slot: "necklace", cost: 70, exclusive: false, event_id: None },
    AccessoryDef { id: "bell_collar", name: "Golden Bell", slot: "necklace", cost: 100, exclusive: false, event_id: None },
    AccessoryDef { id: "bowtie", name: "Cozy Bowtie", slot: "necklace", cost: 120, exclusive: false, event_id: None },
    AccessoryDef { id: "scarf_neck", name: "Knit Scarf", slot: "necklace", cost: 150, exclusive: false, event_id: None },
    AccessoryDef { id: "pearl_necklace", name: "Pearl Strand", slot: "necklace", cost: 220, exclusive: false, event_id: None },
    AccessoryDef { id: "star_pendant", name: "Starlight Pendant", slot: "necklace", cost: 280, exclusive: false, event_id: None },
    AccessoryDef { id: "santa_beard", name: "Santa Beard", slot: "necklace", cost: 150, exclusive: false, event_id: Some("xmas-2026") },
];

pub const STORY_CHAPTERS: &[StoryChapterDef] = &[
    StoryChapterDef {
        id: 1,
        title: "Milk-Tea Cafe Morning",
        subtitle: "A warm aroma wakes your cat for a big day ahead",
        theme: "cafe",
        passage: "Morning light spills across the milk-tea cafe as steam curls from warm ceramic mugs. Your cat stretches on the oak counter, spots a flaky butter croissant, and trots through the open door into a bright, quiet street - ready to begin a gentle adventure.",
        star2_wpm: 30,
        star2_acc: 88.0,
        star3_wpm: 45,
        star3_acc: 92.0,
        first_clear_bonus: 80,
        reward_accessory: None,
    },
    StoryChapterDef {
        id: 2,
        title: "Sunlit Rooftop Dash",
        subtitle: "Leaping across warm terracotta tiles above the town",
        theme: "rooftop",
        passage: "Soft paws climb a narrow wooden ladder up to the sunlit rooftops. Warm orange tiles glow beneath the morning breeze, while white chimney smoke drifts slowly across the blue sky. Your cat leaps cleanly from gable to gable, chasing playful sparrows toward the garden hills.",
        star2_wpm: 35,
        star2_acc: 89.0,
        star3_wpm: 50,
        star3_acc: 93.0,
        first_clear_bonus: 100,
        reward_accessory: None,
    },
    StoryChapterDef {
        id: 3,
        title: "Bamboo Tea Garden",
        subtitle: "Whispering emerald stalks and stepping stones over koi water",
        theme: "bamboo",
        passage: "Tall green bamboo sways softly in the cool hillside wind as leaves flutter down onto mossy garden stones. Your cat pauses beside a clear stone pond, watches orange koi glide beneath rippling shadows, and follows the fresh scent of roasted matcha along the winding trail.",
        star2_wpm: 40,
        star2_acc: 90.0,
        star3_wpm: 58,
        star3_acc: 94.0,
        first_clear_bonus: 120,
        reward_accessory: None,
    },
    StoryChapterDef {
        id: 4,
        title: "Rainy Alley Fish Market",
        subtitle: "Silver raindrops tap tin awnings over cozy corner stalls",
        theme: "rain",
        passage: "Gentle silver rain begins to tap across the canvas awnings of the busy harbor market. Glowing shop windows reflect in dark stone puddles, while friendly vendors toss fresh snacks near the dry steps. Your cat darts lightly between bright umbrellas without getting a single paw wet!",
        star2_wpm: 45,
        star2_acc: 91.0,
        star3_wpm: 65,
        star3_acc: 94.0,
        first_clear_bonus: 140,
        reward_accessory: None,
    },
    StoryChapterDef {
        id: 5,
        title: "Sakura Riverbank Breeze",
        subtitle: "Pink blossoms swirl along the stone promenade at dusk",
        theme: "sakura",
        passage: "Clouds break open into soft peach light as pink sakura petals drift like snow along the quiet river path. Gentle ripples carry fallen blossoms past wooden footbridges, while your cat races the playful wind - catching stray petals in midair on the way toward the glowing town square.",
        star2_wpm: 50,
        star2_acc: 92.0,
        star3_wpm: 72,
        star3_acc: 95.0,
        first_clear_bonus: 160,
        reward_accessory: None,
    },
    StoryChapterDef {
        id: 6,
        title: "Lantern Night Market",
        subtitle: "Paper lanterns light the lively evening food stalls",
        theme: "lantern",
        passage: "Rows of warm red and gold paper lanterns swing above the lively night market, filling every narrow lane with cheerful chatter and sweet roasted chestnuts. Music floats from small corner booths as your cat weaves effortlessly through bustling crowds toward the high hill station ahead.",
        star2_wpm: 55,
        star2_acc: 92.0,
        star3_wpm: 78,
        star3_acc: 95.0,
        first_clear_bonus: 180,
        reward_accessory: None,
    },
    StoryChapterDef {
        id: 7,
        title: "Cloud Express Station",
        subtitle: "Boarding the midnight sky train above silver mist",
        theme: "cloud",
        passage: "Golden rails curve out over a sea of soft, glowing clouds where the Silver Express train whistles gently into the twilight breeze. Brass bells chime across the floating platform as your cat bounds briskly beside gleaming carriages, climbing higher past drifting mist toward the starry summit.",
        star2_wpm: 60,
        star2_acc: 93.0,
        star3_wpm: 85,
        star3_acc: 96.0,
        first_clear_bonus: 220,
        reward_accessory: None,
    },
    StoryChapterDef {
        id: 8,
        title: "Starlight Sky Castle",
        subtitle: "The final sprint across shimmering constellations",
        theme: "castle",
        passage: "Thousands of crisp pixel stars sparkle around the grand crystal towers of the Starlight Sky Castle. A shimmering bridge of golden light stretches across the quiet cosmos as your brave cat sprints the final length with steady rhythm, claiming the legendary Explorer Cap at the very top of the trail!",
        star2_wpm: 68,
        star2_acc: 94.0,
        star3_wpm: 92,
        star3_acc: 96.0,
        first_clear_bonus: 300,
        reward_accessory: Some("traveler_cap"),
    },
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

pub fn is_decor_available(d: &DecorDef) -> bool {
    match d.event_id {
        None => true,
        Some(eid) => EVENTS.iter().any(|e| e.id == eid && e.active),
    }
}

pub fn is_theme_available(t: &ThemeDef) -> bool {
    match t.event_id {
        None => true,
        Some(eid) => EVENTS.iter().any(|e| e.id == eid && e.active),
    }
}

pub fn is_accessory_available(a: &AccessoryDef) -> bool {
    match a.event_id {
        None => true,
        Some(eid) => EVENTS.iter().any(|e| e.id == eid && e.active),
    }
}

pub fn find_special_event(id: &str) -> Option<&'static SpecialEventDef> {
    SPECIAL_EVENTS.iter().find(|e| e.id == id)
}

pub fn is_special_event_active(ev: &SpecialEventDef, today_sgt: &str) -> bool {
    today_sgt >= ev.start_date && ev.end_date.map_or(true, |end| today_sgt <= end)
}

pub fn active_special_events(today_sgt: &str) -> Vec<&'static SpecialEventDef> {
    SPECIAL_EVENTS
        .iter()
        .filter(|e| is_special_event_active(e, today_sgt))
        .collect()
}

pub fn find_accessory(id: &str) -> Option<&'static AccessoryDef> {
    ACCESSORIES.iter().find(|a| a.id == id)
}

pub fn find_story_chapter(id: u8) -> Option<&'static StoryChapterDef> {
    STORY_CHAPTERS.iter().find(|c| c.id == id)
}

fn pick_cat_of_rarity<R: Rng + ?Sized>(rarity: Rarity, rng: &mut R) -> &'static CatDef {
    let matches: Vec<&'static CatDef> = CATS.iter().filter(|c| c.rarity == rarity).collect();
    matches[rng.gen_range(0..matches.len())]
}

pub fn active_event() -> Option<&'static EventDef> {
    EVENTS.iter().find(|e| e.active)
}

pub fn find_event_by_cat(cat_id: &str) -> Option<&'static EventDef> {
    EVENTS.iter().find(|e| e.cat_id == cat_id)
}

pub fn effective_event_rate_bps(event: &EventDef) -> u32 {
    #[cfg(debug_assertions)]
    if let Ok(raw) = std::env::var("NEKO_EVENT_RATE_BPS") {
        if let Ok(bps) = raw.trim().parse::<u32>() {
            return bps.min(10_000);
        }
    }
    event.rate_bps
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum MinRarity {
    Any,
    Rare,
    Epic,
}

pub fn rarity_from_roll_min(min: MinRarity, event_bps: u32, r: u32) -> Rarity {
    match min {
        MinRarity::Any => {
            if r < event_bps {
                Rarity::Event
            } else if r < 6499 {
                Rarity::Common
            } else if r < 8999 {
                Rarity::Rare
            } else if r < 9849 {
                Rarity::Epic
            } else if r < 9999 {
                Rarity::Legendary
            } else {
                Rarity::God
            }
        }
        MinRarity::Rare => {
            if event_bps >= 10_000 || r < event_bps {
                return Rarity::Event;
            }
            let rem = r - event_bps;
            if rem < 2500 {
                Rarity::Rare
            } else if rem < 3350 {
                Rarity::Epic
            } else if rem < 3500 {
                Rarity::Legendary
            } else {
                Rarity::God
            }
        }
        MinRarity::Epic => {
            if event_bps >= 10_000 || r < event_bps {
                return Rarity::Event;
            }
            let rem = r - event_bps;
            if rem < 850 {
                Rarity::Epic
            } else if rem < 1000 {
                Rarity::Legendary
            } else {
                Rarity::God
            }
        }
    }
}

#[cfg(test)]
pub fn rarity_from_roll_with_event(min_rare: bool, event_bps: u32, r: u32) -> Rarity {
    rarity_from_roll_min(if min_rare { MinRarity::Rare } else { MinRarity::Any }, event_bps, r)
}

#[cfg(test)]
fn rarity_from_roll(min_rare: bool, r: u32) -> Rarity {
    rarity_from_roll_with_event(min_rare, 0, r)
}

fn roll_rarity_with_event<R: Rng + ?Sized>(min: MinRarity, event_bps: u32, rng: &mut R) -> Rarity {
    let bps = event_bps.min(10_000);
    let total = match min {
        MinRarity::Any => 10_000,
        MinRarity::Rare => 3501 + bps,
        MinRarity::Epic => 1001 + bps,
    };
    rarity_from_roll_min(min, event_bps, rng.gen_range(0..total))
}

pub fn roll_gacha_batch_with_event<R: Rng + ?Sized>(
    count: u8,
    event: Option<(&'static EventDef, u32)>,
    rng: &mut R,
) -> Vec<&'static CatDef> {
    let total_slots = usize::from(count);
    let (req_rare_plus, req_epic_plus): (usize, usize) = match count {
        5 => (1, 0),
        100 => (3, 1), // at least 1 epic+ plus 2 other rare+
        _ => (0, 0),
    };
    let mut out = Vec::with_capacity(total_slots);
    let mut rare_plus = 0usize;
    let mut epic_plus = 0usize;
    let mut hit_event = false;
    for i in 0..total_slots {
        let remaining = total_slots - i;
        let need_epic = req_epic_plus.saturating_sub(epic_plus);
        let need_rare = req_rare_plus.saturating_sub(rare_plus);
        let min = if need_epic >= remaining {
            MinRarity::Epic
        } else if need_rare >= remaining {
            MinRarity::Rare
        } else {
            MinRarity::Any
        };
        let active_bps = if hit_event { 0 } else { event.map_or(0, |(_, bps)| bps) };
        let rarity = roll_rarity_with_event(min, active_bps, rng);
        if rarity != Rarity::Common {
            rare_plus += 1;
            if rarity != Rarity::Rare {
                epic_plus += 1;
            }
        }
        if rarity == Rarity::Event {
            hit_event = true;
            let ev = event.expect("event rarity rolled without active event").0;
            out.push(find_cat(ev.cat_id).expect("event cat_id must exist in CATS"));
        } else {
            out.push(pick_cat_of_rarity(rarity, rng));
        }
    }
    out
}

#[cfg(test)]
pub fn roll_gacha_batch<R: Rng + ?Sized>(count: u8, rng: &mut R) -> Vec<&'static CatDef> {
    roll_gacha_batch_with_event(count, None, rng)
}

#[derive(Serialize)]
pub struct GachaMeta {
    pub cost_single: u32,
    pub cost_five: u32,
    pub cost_hundred: u32,
    pub rates: GachaRates,
}

#[derive(Serialize)]
pub struct GachaRates {
    pub common: f32,
    pub rare: f32,
    pub epic: f32,
    pub legendary: f32,
    pub god: f32,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub event: Option<f32>,
}

pub fn gacha_rates_for_bps(event_bps: Option<u32>) -> GachaRates {
    let bps = event_bps.map(|b| b.min(10_000));
    GachaRates {
        common: (6499u32.saturating_sub(bps.unwrap_or(0))) as f32 / 100.0,
        rare: 25.0,
        epic: 8.5,
        legendary: 1.5,
        god: 0.01,
        event: bps.map(|b| b as f32 / 100.0),
    }
}

pub fn gacha_rates_for_event(active_unclaimed: Option<&EventDef>) -> GachaRates {
    gacha_rates_for_bps(active_unclaimed.map(effective_event_rate_bps))
}

pub const BADGES: &[BadgeDef] = &[
    BadgeDef {
        id: "cat_master",
        name: "Cat Master",
        description: "Collect all non-event cats",
        icon: "paw",
    },
    BadgeDef {
        id: "architect",
        name: "Architect",
        description: "Own every decor, wall, floor & max house",
        icon: "house",
    },
    BadgeDef {
        id: "completionist",
        name: "Completionist",
        description: "Cat Master, Architect & all shop accessories",
        icon: "crown",
    },
    BadgeDef {
        id: "big_spender",
        name: "Big Spender",
        description: "Spend 100,000 Neko Points",
        icon: "gem",
    },
];

pub fn find_badge(id: &str) -> Option<&'static BadgeDef> {
    BADGES.iter().find(|b| b.id == id)
}

#[derive(Serialize)]
pub struct CatalogPayload {
    pub cats: &'static [CatDef],
    pub house_tiers: &'static [HouseTierDef],
    pub wall_themes: &'static [ThemeDef],
    pub floor_themes: &'static [ThemeDef],
    pub decor_items: &'static [DecorDef],
    pub accessories: &'static [AccessoryDef],
    pub story_chapters: &'static [StoryChapterDef],
    pub badges: &'static [BadgeDef],
    pub gacha: GachaMeta,
}

pub fn full_catalog() -> CatalogPayload {
    CatalogPayload {
        cats: CATS,
        house_tiers: HOUSE_TIERS,
        wall_themes: WALL_THEMES,
        floor_themes: FLOOR_THEMES,
        decor_items: DECOR_ITEMS,
        accessories: ACCESSORIES,
        story_chapters: STORY_CHAPTERS,
        badges: BADGES,
        gacha: GachaMeta {
            cost_single: GACHA_COST_SINGLE,
            cost_five: GACHA_COST_FIVE,
            cost_hundred: GACHA_COST_HUNDRED,
            rates: gacha_rates_for_bps(None),
        },
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use rand::rngs::StdRng;
    use rand::SeedableRng;
    use std::collections::HashSet;

    #[test]
    fn five_pull_always_guarantees_at_least_one_rare_plus() {
        let mut rng = StdRng::seed_from_u64(12345);
        let mut saw_legendary = false;
        for _ in 0..500 {
            let batch = roll_gacha_batch(5, &mut rng);
            assert_eq!(batch.len(), 5);
            assert!(batch.iter().any(|c| c.rarity != Rarity::Common));
            if batch.iter().any(|c| c.rarity == Rarity::Legendary) {
                saw_legendary = true;
            }
        }
        assert!(saw_legendary, "expected at least one legendary in 2500 pulls");

        // Verify 30 unique cats: 10C / 8R / 6E / 4L / 1G / 1E
        assert_eq!(CATS.len(), 30);
        let ids: HashSet<&str> = CATS.iter().map(|c| c.id).collect();
        assert_eq!(ids.len(), 30);
        assert_eq!(CATS.iter().filter(|c| c.rarity == Rarity::Common).count(), 10);
        assert_eq!(CATS.iter().filter(|c| c.rarity == Rarity::Rare).count(), 8);
        assert_eq!(CATS.iter().filter(|c| c.rarity == Rarity::Epic).count(), 6);
        assert_eq!(CATS.iter().filter(|c| c.rarity == Rarity::Legendary).count(), 4);
        assert_eq!(CATS.iter().filter(|c| c.rarity == Rarity::God).count(), 1);
        assert_eq!(CATS.iter().filter(|c| c.rarity == Rarity::Event).count(), 1);
        assert!(find_cat("sora").is_some());
        assert_eq!(find_cat("prismatic").unwrap().rarity, Rarity::God);
        let santa = find_cat("santa").expect("santa cat present");
        assert_eq!(santa.rarity, Rarity::Event);
        assert_eq!(santa.house_bonus_pct, 12);
        assert_eq!(EVENTS.iter().filter(|e| e.active).count(), 1);
        let ev_ids: HashSet<&str> = EVENTS.iter().map(|e| e.id).collect();
        assert_eq!(ev_ids.len(), EVENTS.len());
        for ev in EVENTS {
            assert!(ev.rate_bps <= 6499);
            assert_eq!(find_cat(ev.cat_id).unwrap().rarity, Rarity::Event);
            assert_eq!(find_event_by_cat(ev.cat_id).unwrap().id, ev.id);
        }
        assert_eq!(rarity_from_roll(false, 6498), Rarity::Common);
        assert_eq!(rarity_from_roll(false, 6499), Rarity::Rare);
        assert_eq!(rarity_from_roll(false, 9998), Rarity::Legendary);
        assert_eq!(rarity_from_roll(false, 9999), Rarity::God);
        assert_eq!(rarity_from_roll(true, 3499), Rarity::Legendary);
        assert_eq!(rarity_from_roll(true, 3500), Rarity::God);
        assert_eq!(HOUSE_TIERS.len(), 4);
        assert_eq!(WALL_THEMES.len(), 12);
        assert_eq!(FLOOR_THEMES.len(), 12);
        assert_eq!(WALL_THEMES.iter().filter(|w| w.event_id.is_none()).count(), 10);
        assert_eq!(WALL_THEMES.iter().filter(|w| w.event_id == Some("xmas-2026")).count(), 2);
        assert_eq!(FLOOR_THEMES.iter().filter(|f| f.event_id.is_none()).count(), 10);
        assert_eq!(FLOOR_THEMES.iter().filter(|f| f.event_id == Some("xmas-2026")).count(), 2);
        assert!(is_theme_available(find_wall_theme("snowfall").unwrap()));
        assert!(is_theme_available(find_wall_theme("gingerbread").unwrap()));
        assert!(is_theme_available(find_floor_theme("snowdrift").unwrap()));
        assert!(is_theme_available(find_floor_theme("peppermint").unwrap()));
        let retired_theme = ThemeDef {
            id: "old_theme",
            name: "Old",
            cost: 100,
            primary: "#fff",
            secondary: "#eee",
            event_id: Some("past-event"),
        };
        assert!(!is_theme_available(&retired_theme));
        let wall_ids: HashSet<&str> = WALL_THEMES.iter().map(|t| t.id).collect();
        let floor_ids: HashSet<&str> = FLOOR_THEMES.iter().map(|t| t.id).collect();
        assert_eq!(wall_ids.len(), WALL_THEMES.len());
        assert_eq!(floor_ids.len(), FLOOR_THEMES.len());
        assert_eq!(WALL_THEMES[0].id, "cream");
        assert_eq!(FLOOR_THEMES[0].id, "oak");
        for (list, starter) in [(WALL_THEMES, "cream"), (FLOOR_THEMES, "oak")] {
            for t in list {
                assert!(!t.primary.is_empty() && !t.secondary.is_empty());
                if t.id == starter { assert_eq!(t.cost, 0); } else { assert!(t.cost > 0); }
            }
        }
        assert_eq!(DECOR_ITEMS.len(), 15);
        assert_eq!(DECOR_ITEMS.iter().filter(|d| d.event_id.is_none()).count(), 12);
        assert_eq!(DECOR_ITEMS.iter().filter(|d| d.event_id == Some("xmas-2026")).count(), 3);
        assert_eq!(find_decor("reindeer").unwrap().span_x, 2);
        assert!(is_decor_available(find_decor("reindeer").unwrap()));
        let retired = DecorDef { id: "x", name: "X", zone: "floor", cost: 10, span_x: 1, event_id: Some("past-event") };
        assert!(!is_decor_available(&retired));
        let se_ids: HashSet<&str> = SPECIAL_EVENTS.iter().map(|e| e.id).collect();
        assert_eq!(se_ids.len(), SPECIAL_EVENTS.len());
        for se in SPECIAL_EVENTS {
            if let Some(end) = se.end_date {
                assert!(se.start_date <= end);
            }
            if let SpecialReward::Decor { item_id, count } = se.reward {
                assert!(find_decor(item_id).is_some());
                assert!(count >= 1);
            }
        }
        assert_eq!(active_special_events("2026-12-24").len(), 0);
        assert_eq!(active_special_events("2026-12-25").iter().map(|e| e.id).collect::<Vec<_>>(), vec!["xmas-day-2026"]);
        assert_eq!(
            active_special_events("2026-12-26").iter().map(|e| e.id).collect::<Vec<_>>(),
            vec!["xmas-day-2026", "boxing-day-2026"]
        );
        assert_eq!(
            active_special_events("2027-01-05").iter().map(|e| e.id).collect::<Vec<_>>(),
            vec!["xmas-day-2026", "boxing-day-2026"]
        );
        let timed = SpecialEventDef {
            id: "timed",
            start_date: "2026-12-25",
            end_date: Some("2026-12-25"),
            synced_only: true,
            presentation: SpecialPresentation::Gift,
            title: "T",
            message: "M",
            reward: SpecialReward::Points { amount: 1 },
        };
        assert!(is_special_event_active(&timed, "2026-12-25"));
        assert!(!is_special_event_active(&timed, "2026-12-26"));
        assert_eq!(ACCESSORIES.len(), 17);
        assert_eq!(ACCESSORIES.iter().filter(|a| a.slot == "hat").count(), 10);
        assert_eq!(ACCESSORIES.iter().filter(|a| a.slot == "necklace").count(), 7);
        assert_eq!(ACCESSORIES.iter().filter(|a| a.event_id.is_none()).count(), 15);
        assert_eq!(ACCESSORIES.iter().filter(|a| a.event_id == Some("xmas-2026")).count(), 2);
        let santa_hat = find_accessory("santa_hat").expect("santa_hat in catalog");
        assert_eq!(santa_hat.slot, "hat");
        assert_eq!(santa_hat.cost, 180);
        assert_eq!(santa_hat.event_id, Some("xmas-2026"));
        assert!(is_accessory_available(santa_hat));
        let santa_beard = find_accessory("santa_beard").expect("santa_beard in catalog");
        assert_eq!(santa_beard.slot, "necklace");
        assert_eq!(santa_beard.cost, 150);
        assert_eq!(santa_beard.event_id, Some("xmas-2026"));
        assert!(is_accessory_available(santa_beard));
        let retired_acc = AccessoryDef {
            id: "old_hat",
            name: "Old Hat",
            slot: "hat",
            cost: 100,
            exclusive: false,
            event_id: Some("past-event"),
        };
        assert!(!is_accessory_available(&retired_acc));
        assert_eq!(STORY_CHAPTERS.len(), 8);
        for (idx, ch) in STORY_CHAPTERS.iter().enumerate() {
            assert_eq!(ch.id as usize, idx + 1);
            assert!(ch.passage.split_whitespace().count() >= 35);
            assert!(ch.passage.bytes().all(|b| (0x20..=0x7e).contains(&b)));
            assert!(ch.passage.bytes().any(|b| b.is_ascii_uppercase()));
            assert!(ch.passage.bytes().any(|b| matches!(b, b'.' | b',' | b'!')));
        }
    }

    #[test]
    fn event_roll_weights_and_batch_cap() {
        let ev = active_event().expect("xmas-2026 active");
        assert_eq!(ev.id, "xmas-2026");
        assert_eq!(ev.cat_id, "santa");
        assert_eq!(ev.rate_bps, 10);
        assert_eq!(rarity_from_roll_with_event(false, 10, 0), Rarity::Event);
        assert_eq!(rarity_from_roll_with_event(false, 10, 9), Rarity::Event);
        assert_eq!(rarity_from_roll_with_event(false, 10, 10), Rarity::Common);
        assert_eq!(rarity_from_roll_with_event(false, 10, 6498), Rarity::Common);
        assert_eq!(rarity_from_roll_with_event(false, 10, 6499), Rarity::Rare);
        assert_eq!(rarity_from_roll_with_event(false, 10, 9999), Rarity::God);
        assert_eq!(rarity_from_roll_with_event(false, 10_000, 9999), Rarity::Event);
        assert_eq!(rarity_from_roll_with_event(true, 10, 9), Rarity::Event);
        assert_eq!(rarity_from_roll_with_event(true, 10, 10), Rarity::Rare);
        assert_eq!(rarity_from_roll_with_event(true, 10, 3510), Rarity::God);
        assert_eq!(rarity_from_roll_with_event(true, 10_000, 0), Rarity::Event);

        let r_open = gacha_rates_for_bps(Some(10));
        assert_eq!(r_open.common, 64.89);
        assert_eq!(r_open.event, Some(0.1));
        let r_closed = gacha_rates_for_bps(None);
        assert_eq!(r_closed.common, 64.99);
        assert_eq!(r_closed.event, None);

        let mut rng = StdRng::seed_from_u64(42);
        let batch = roll_gacha_batch_with_event(5, Some((ev, 10_000)), &mut rng);
        assert_eq!(batch.iter().filter(|c| c.rarity == Rarity::Event).count(), 1);
        assert_eq!(batch[0].id, "santa");

        // MinRarity::Epic boundaries (850 Epic / 150 Legendary / 1 God / event_bps Event)
        assert_eq!(rarity_from_roll_min(MinRarity::Epic, 10, 9), Rarity::Event);
        assert_eq!(rarity_from_roll_min(MinRarity::Epic, 10, 10), Rarity::Epic);
        assert_eq!(rarity_from_roll_min(MinRarity::Epic, 10, 859), Rarity::Epic);
        assert_eq!(rarity_from_roll_min(MinRarity::Epic, 10, 860), Rarity::Legendary);
        assert_eq!(rarity_from_roll_min(MinRarity::Epic, 10, 1009), Rarity::Legendary);
        assert_eq!(rarity_from_roll_min(MinRarity::Epic, 10, 1010), Rarity::God);
        assert_eq!(rarity_from_roll_min(MinRarity::Epic, 10_000, 0), Rarity::Event);

        // Worst-case RNG (always picks 0) proves 100x guarantee: 2 rare+ and 1 epic+
        struct ZeroRng;
        impl rand::RngCore for ZeroRng {
            fn next_u32(&mut self) -> u32 { 0 }
            fn next_u64(&mut self) -> u64 { 0 }
            fn fill_bytes(&mut self, dest: &mut [u8]) { dest.fill(0); }
            fn try_fill_bytes(&mut self, dest: &mut [u8]) -> Result<(), rand::Error> { dest.fill(0); Ok(()) }
        }
        assert_eq!(full_catalog().gacha.cost_hundred, 13_500);
        let worst = roll_gacha_batch_with_event(100, None, &mut ZeroRng);
        assert_eq!(worst.len(), 100);
        assert_eq!(worst.iter().filter(|c| c.rarity == Rarity::Common).count(), 97);
        assert_eq!(worst.iter().filter(|c| c.rarity == Rarity::Rare).count(), 2);
        assert_eq!(worst.iter().filter(|c| c.rarity == Rarity::Epic).count(), 1);

        let worst_ev = roll_gacha_batch_with_event(100, Some((ev, 10_000)), &mut ZeroRng);
        assert_eq!(worst_ev.iter().filter(|c| c.rarity == Rarity::Event).count(), 1);
        assert_eq!(worst_ev.iter().filter(|c| c.rarity == Rarity::Rare).count(), 2);
        assert_eq!(worst_ev.iter().filter(|c| c.rarity != Rarity::Common).count(), 3);
    }
}
