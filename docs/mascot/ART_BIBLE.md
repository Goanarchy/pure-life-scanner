# Lumi — Art Bible & Production Guide (Pure Life Scanner)

> **Official mascot of Pure Life Scanner** — a calm, friendly, sharp-eyed botanical-tech companion that turns dense food labels into clear, actionable knowledge.

---

## 1. Master Reference Assets

All studio-grade reference renders live in [`docs/mascot/art/`](art/):

| Asset | File | Purpose |
|---|---|---|
| **Hero Key Art** | `lumi_hero_keyart.jpg` | App promos, README, splash screens, social avatars, video thumbnails |
| **4-View Turnaround** | `lumi_turnaround_4view.jpg` | Front / 3/4 / Side / Back reference for Blender, Spline, Rive, Lottie, or figurine modeling |
| **6-Expression Pose Sheet** | `lumi_expressions_6grid.jpg` | Happy wave, Focused scanning, Celebrate, Curious/thinking, Caution (amber), Sleepy idle |

Runtime hero portrait used inside Lumi's interactive drawer: `public/mascot/lumi_hero.jpg`.

---

## 2. Character DNA & Proportions

- **Silhouette:** Soft pear/capsule rounded shell (~1 : 1.18 width-to-height ratio, bottom slightly wider than crown). Zero legs — hovers gracefully over a glowing circular propulsion halo.
- **Outer Shell:** Translucent pearl-mint / emerald frosted glassmorphic vinyl (`roughness ~0.25`, subtle Fresnel rim light, visible inner subsurface glow).
- **Inner Core:** Warm radiant neon-mint sphere centered inside the lower torso (`#5eff94` → `#20b868` falloff). Breathes softly in sync with idle cycle.
- **OLED Visor Face:** Glossy dark-obsidian rounded rectangle (`#061813`) inlaid across the upper-front face. Displays crisp luminous vector/pixel-smooth eyes, brows, rosy-mint cheek glows, and minimal smile/expression arcs.
- **Twin Sprout-Leaf Antennae:** Iconic pair of translucent glowing leaf-buds emerging asymmetrically from the crown. They act as **emotional ears + regulatory radar sensor** and shift hue with state (Mint = calm/happy, Cyan = scanning/info, Amber = caution, Crimson = recall/allergen shield).
- **Floating Pill Hands:** Two smooth detached rounded capsules (no elbow joints) that wave, point, hold the scan ring, or tuck softly when sleeping.
- **Optical Scan-Ring Charm:** Small floating emerald glass ring hovering near Lumi's side; expands into a magnifying lens beam during scanning and label inspection.
- **Back Leaf-Tail:** Tiny rounded emerald leaf stub visible from side and rear views (see `lumi_turnaround_4view.jpg`).

---

## 3. Official Color Tokens

| Role | Hex | Usage |
|---|---|---|
| Core Neon Mint | `#5eff94` | Default visor eyes, inner core peak, hover halo, happy antennae |
| Deep Glass Emerald | `#124839` | Shell refraction base, shaded curvature |
| OLED Visor Obsidian | `#061813` | Glossy face screen background |
| Studio Backdrop | `#0a1f1a` | Promo/video backgrounds, splash screen |
| Info / Scan Cyan | `#3dd6ff` | Active barcode/AI scanning, Label X-Ray discovery pulse |
| Caution Amber | `#ffbf3d` | Scores 50–69, marketing claims, pregnancy/child/sodium nudges |
| Alert Crimson | `#ff5e6b` | Scores < 50, allergen override (`0`), active FDA recalls |
| Ivory Mode Accent | `#1a8f52` | High-contrast leaf/halo tint on light theme |

---

## 4. Animation Timing & Curves (For Lottie / Rive / After Effects / 3D)

| State | Cycle / Timing | Curve / Spring | Key Motion |
|---|---|---|---|
| `idle` | `3.2 s` float loop | `easeInOutSine` | Body bob `±4 px`, halo inverse scale `0.94 ↔ 1.06`, blink every `3.5–7.5 s` (15% double-blink) |
| `curious` | `0.8 s` enter | Spring `k=280, d=20` | Head tilt `±8°`, right antenna perks `+12°`, asymmetrical eyes |
| `scanning` | `1.1 s` sweep | `easeInOutQuad` | Eyes sweep L↔R, scan-ring rotates `360°` (`3.5 s`), cyan beam pulse |
| `celebrate` | `0.65 s` hop | Spring `k=380, d=14` | Squash/stretch hop `Y:-10 px`, crescent starry eyes, 5–6 tiny mint sparkles |
| `caution` | `1.6 s` pulse | `easeInOutSine` | Antennae shift `#ffbf3d`, furrowed curved brows, gentle slow sway |
| `profile_guard` | `0.45 s` alert | Spring `k=500, d=22` | Crimson visor shield flash, rapid subtle shake, sharp double-haptic on device |
| `sleep` | `4.8 s` breathe | `easeInOutSine` | Eyes closed arcs, shell opacity `0.88`, core dim `0.55`, slow floating orbs |
| `dragging` | Live pointer | Spring `k=420, d=28` | Rotation `clamp(vx * 0.04, -14°, 14°)`, antenna lag trail `k=180, d=14` |

---

## 5. Voice & Personality (ES / EN)

- **Archetype:** Pocket food-science buddy — friendly, observant, never judgmental, never preachy.
- **Length rule:** Micro-bubbles ≤ 18 words; Q&A answers clear and grounded in real label facts (`OFF`, `USDA`, `openFDA`, `labelDecoder`, `ProfileRuleFlags`).
- **Examples:**
  - *Score ≥ 80 (ES):* `"Buen perfil nutricional y lista limpia."` / *(EN):* `"Strong nutrition profile and clean list."`
  - *Marketing claim (ES):* `"Ojo: 'Natural' es reclamo comercial, no sello oficial."` / *(EN):* `"Heads up: 'Natural' is marketing, not an official seal."`
  - *Allergen override (ES):* `"Alerta de perfil: contiene un alérgeno configurado."` / *(EN):* `"Profile alert: matches a saved allergen."`
  - *Idle Easter egg (ES):* `"Fotosíntesis en progreso."` / *(EN):* `"Photosynthesizing."`

---

## 6. Reusable AI Image / Video Prompt Template

Paste this block into Sora, Veo, Runway, Kling, Midjourney, or Nano Banana to keep **Lumi** 100% consistent across future videos and campaigns:

```text
Lumi, a cute floating pear-shaped translucent pearl-mint and emerald glassmorphic botanical-tech companion spirit (no legs, hovering over a glowing neon-mint ring halo #5eff94). Glossy curved dark-obsidian (#061813) OLED visor face with luminous mint-cyan glowing pill/crescent eyes and warm tiny smile. Twin translucent glowing sprout-leaf antennae on top of the head tilting with emotion. Two detached smooth floating pill hands and a tiny glowing emerald optical scan-ring charm hovering beside it, tiny leaf-tail accent on back. Stylized 3D Pixar/Apple studio render, soft glass refraction, deep emerald backdrop (#0a1f1a). [INSERT ACTION / SCENE HERE]. No text, no watermarks.
```
