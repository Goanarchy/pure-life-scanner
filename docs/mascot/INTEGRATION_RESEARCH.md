# Lumi — UX & Mechanics Integration Research

Synthesized from the repo-wide UX & Game-Design research pass on **Pure Life Scanner** (`ScannerApp.tsx`, `HomeView.tsx`, `ResultView.tsx`, `LabelXRayTab.tsx`, `CartView.tsx`, `HistoryView.tsx`, `ProfilePanel.tsx`, `CameraView.tsx`, `ScanOverlay.tsx`, `BottomNav.tsx`, `DesignTokens.tsx`).

## 1. Core Design Principles
- **Zero interference:** Automatically hidden on `CameraView` (`cameraOpen === true`), `IntroSplash`, and modal overlays (`sheet !== null || error !== null`). Never blocks the center Scan FAB or barcode viewfinder.
- **Calm evidence over noise:** Visual mood shifts (eye shape, antenna tint, halo glow) carry 90% of feedback. Auto-bubbles are capped at **1 per 90 s** with a **10 min per-rule cooldown**; full Q&A opens strictly on user tap.
- **High-refresh GPU efficiency:** Built as layered high-DPI inline SVG + `motion/react` GPU transforms (`transform`, `opacity`) — **no `backdrop-filter`, no second WebGL context**, leaving full GPU budget for `LeafScene3D` on Pixel 9 Pro XL's 120 Hz LTPO ARR display.
- **Strict privacy & zero LLM cost:** All Q&A responses, progression XP, gentle streaks, and explorer badges are deterministic and stored strictly locally (`localStorage`: `pls.lumi.prefs`, `pls.lumi.progress`), cleared cleanly when the user resets data.

## 2. State Machine Priority
1. `hidden` (user disabled, camera open, splash visible)
2. `profile_guard` (allergen override → `0`, active FDA recalls)
3. `scanning` (live SSE stages or barcode lookup)
4. `dragging` (active pointer capture)
5. Transient reactions: `alert` / `cautious` / `celebrate` / `happy`
6. `curious` (`needPhoto`, Label X-Ray discovery, empty cart)
7. `listening_eye` (pointer/touch tracking)
8. `idle` (gentle float + randomized blink + rare double-blink)
9. `sleep` (after 60 s idle — wakes on tap)

## 3. Progression Loop (Non-Manipulative)
- **10 Botanical Levels:** *Seed → Sprout → Bud → Fern → Bloom → Grove → Canopy → Elder Leaf → Prism Leaf → Pure Guardian*.
- **XP Actions:** `+10 XP` unique real scan today (deduped via `sameGtin`, capped at 100/day), `+5 XP` opening a Label X-Ray category, `+8 XP` inspecting an ingredient/radar detail, `+15 XP` swapping a `<50` cart item for a `≥70` one.
- **6 Explorer Badges:** *Seal Spotter*, *Hype Detector*, *Date Detective*, *Recall Watch*, *Cart Alchemist*, *Profile Guardian*.
- **Gentle Streak:** Includes a 1-day rest grace period — zero guilt or dark patterns.
