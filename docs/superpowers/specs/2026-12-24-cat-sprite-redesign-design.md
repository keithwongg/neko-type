# Neko Type Cat Sprite Redesign — Design Spec

**Date:** 2026-12-24
**Status:** Approved (v15 Overview Sheet)

## 1. Goal & Visual Direction

Replace the legacy `16×12` single-silhouette cat sprites (where Commons differed only by color swap) with a cohesive **`22×21` Cozy Chibi modular pixel-art system** across every visual surface in `neko-type`:

- **Modular Layers per Cat (`22×21`, `Y0 = 2`):** `tail`, `body`, `back_acc`, `ears`, `head` (with rounded cheek corners + soft coat-tinted chin contour `oqqqqo` and 1px raised head posture), `blush`, `eyes`, `whiskers`, `native_acc`, `wearable_necklace`, `wearable_hat`.
- **Distinct All-30-Cat Roster** (matching `src/catalog.rs` 1:1):
  - **10 Common:** `mochi`, `sesame` (mackerel + sage eyes), `cream`/Pudding (Scottish-fold ears + buttercream plume), `cocoa` (Siamese tall dark-tipped ears + mask + ice-blue eyes), `snowball` (fluffy Persian + blue eyes + plume), `marmalade`/Biscuit (ginger white-blaze + honey eyes + white-tip tail), `tofu` (rounded ears + happy squint + bobtail), `ash` (tall Russian Blue ears + emerald eyes), `cinnamon` (russet tabby + plush tail), `tux` (sleek tuxedo + gold eyes + white-tip tail).
  - **8 Rare:** `matcha` (happy eyes + tea leaf), `sakura` (ruby ear ribbon + pink plume), `blueberry`/Berry (cozy knit scarf), `calico`/Patches (calico + bobtail + bell collar), `latte` (gold-rimmed sky-tint glasses + plume), `honey` (bee stripes + V-shaped golden antennae), `mint` (fluffy mint + pink neck bowtie), `peach` (rounded ears + blossom petal).
  - **6 Epic:** `midnight` (tall ears + star forehead + star tail), `wizard`/Merlin (starry wizard hat + glowing amber eyes + star tail), `cyber`/Pixel (neon cyber visor + glowing nodes), `boba` (tapioca pearls + straw), `kitsune` (tall crimson ears + shrine marks + twin tails + red socks), `sushi` (salmon + nori wrap + chef headband).
  - **4 Legendary:** `royal`/King Neko (crown + lion chest ruff + plume), `celestial`/Astral (upgraded burnished amber-gold rimmed radiant halo + angel wings + violet plume), `sora` (sky-blue fluff + floating sparkle), `phoenix` (flame-tipped ears + flame crest + fire tail).
  - **1 God & 1 Event:** `prismatic` (tall ears + heterochromia + rainbow prism + prism tail), `santa` (tilted Santa hat + white beard + belt buckle + plume).
- **4 Poses:**
  - `idle` (2 frames): Seated cozy chibi cat with gentle 1px head/tail bob.
  - `run` & `sprint` (6 frames): Compact Witchcrafter-inspired fluid feline bound (`f0` coil-arch → `f1` rear-drive → `f2` up-launch → `f3` full airborne horizontal glide → `f4` front dive-reach → `f5` front scissor-catch) with streaming horizontal S-wave tails across all 11 tail styles.
  - `sleep` (2 frames): Curled-up breathing loaf resting flat on the floor with peaceful closed eyes, per-cat curled wrap tails, and floating `zZ` bubbles (wired into Cozy Cat House `nap` state, Cats detail pose cycle, Landing Hero meadow, and House mode card).
  - `stumble` (1 frame): Startled puff-up skid with pinned ears and wide eyes.
- **Full Frame-Synced Wardrobe:** All 9 hats (`beanie`, `beret`, `straw_hat`, `party_hat`, `top_hat`, `witch_hat`, `chef_hat`, `royal_crown`, `traveler_cap`) move with `(hx, hy)`; all 6 necklaces (`red_collar`, `bell_collar`, `bowtie`, `scarf_neck`, `pearl_necklace`, `star_pendant`) sit cleanly at the neck crease `(nx, ny)`.

## 2. Secondary Art & Scene Consistency

- **Bongo Keyboard Cat (`38×24` in `static/js/cat-sprites.js`):** Rebuilt using the exact approved `EARS`, `HEADS`, `BLUSH`, `EYES`, `WHISKERS`, and head/hat/necklace layers at `hy = 0` (zero clipping even on Astral's halo, Merlin's wizard hat, and Santa Cat's hat) behind the classic 1:4 slanted desk, mechanical keyboard, coffee cup, and tapping pink toe-bean paws.
- **Landing Page Hero (`static/js/landing-hero.js`):** MapleStory-inspired bright cerulean sky gradient, soft circular sun glow, puffy rounded pixel cumulus cloud bank, distant alpine blue mountains, animated Neko Sky-Airship (golden cat-ear prow, curved sails, portholes, spinning 6-blade pinwheel, steam exhaust) with hovering Astral & Sora, and sunlit rolling green meadow populated by our approved `22×21` cats sitting, bounding, and sleeping — across responsive `desktop (480×270)`, `tablet (360×420)`, and `mobile (220×420)` presets.
- **Mode & Feature Card Tiles (`static/js/landing-hero.js`, `static/js/training-track.js`):** Remove old two-legged frontal cat art; `gacha` card renders approved sitting Sora & Sakura beside the capsule machine; `house` card renders sitting Mochi + sleeping Matcha; all `renderCardArt` and `renderStylePreview` coordinates adjusted for `22×21`.
- **Live Gameplay Scenes & UI Previews:** Update cat anchoring & scale offsets in `house.js` (also wiring `nap` → `sleep`), `cats.js` (cycling `run` / `idle` / `sleep` in dressing room), `coffee-scene.js`, `souls-scene.js`, `duel-arena.js`, `race-track.js`, `training-track.js`, `journey-scene.js`, and CSS preview dimensions (`static/styles.css` aspect ratio `22:21`).
- **Favicon & PWA App Icons (`static/favicon.svg`, `static/icons/icon-*.png`):** Exact symmetrical `18×18` approved Mochi chibi face (preserving all `STARTER_CAT.palette` colors and strict horizontal symmetry) regenerated cleanly for `favicon.svg`, `apple-touch-icon.png`, `icon-192.png`, `icon-512.png`, `icon-maskable-512.png`, and `icon-paw-dark-*.png`.

## 3. One-Time Redesign Announcement Pop-up (Existing Users Only)

- **Trigger (`shouldShowRedesignPopup`):** Shown once for existing users (`neko_seen_welcome === '1'` OR `profile.is_synced` OR `profile.total_runs > 0` OR `profile.cats.length > 1`) when `localStorage['neko_cat_redesign_v1_seen'] !== '1'` and not blocked by landing/stealth/active-run/another modal. Brand-new users starting fresh from the landing page have the flag set immediately so they never see the migration notice.
- **Content (`#redesign-notice-modal`):**
  - Heading: `NEKO CAT REDESIGN`
  - Visual comparison stage: `old` (legacy `16×12` Mochi rendered via `drawLegacyMochiPreview`) `→` `new` (redesigned `22×21` Mochi)
  - Copy:
    > After much consideration and experimentation, I'm happy to settle on a redesign that can portray unique features while maintaining the pixel style feel. Hope you all like the new design! Open an issue at https://github.com/keithwongg/neko-type/issues if you have design suggestions or complaints.
    >
    > Thanks for playing Neko Type. Enjoy!
    >
    > Cheers,
    > NekoMaster
  - Persistence: Sets `neko_cat_redesign_v1_seen = '1'` immediately on show & close so it loads once and disappears forever.
