# Pure Life Scanner

**Scan any label. Understand what you eat. Decide in seconds.**

Pure Life Scanner is a free, privacy-first progressive web app (PWA) that reads food labels with your camera and turns them into a clear, deterministic health score plus the ingredients, nutrition and safety alerts that matter — designed to be used in the supermarket aisle, at home, or while comparing products.

> Zero-cost, zero-tracking. Your profile and basket never leave your device.

---

## What it does

| Mode | Purpose |
|---|---|
| **Analysis** | Scan a product to understand it: score 0–100, ingredients audit, nutrition per 100 g, and a verified safety radar. Compare products without touching your basket. |
| **Cart (Supermarket)** | Scan everything you're carrying. Every item is added to a local basket with an aggregated report (average score, high-sugar/sodium counts, harmful-ingredient flags) and a calendar of shopping trips. |

### Core capabilities
- **Deterministic score (0–100)** from a versioned rules engine — reproducible, never invented by an LLM.
- **Ingredients audit** with beneficial / caution / harmful / neutral ratings and a 3D-free professional donut breakdown.
- **Nutrition panel** normalised per 100 g / serving / container, grouped by "good / moderate / base".
- **Safety radar** with recalls, restrictions, studies and news, each linking to its source.
- **Supermarket cart** with replace / remove per item, sorted worst-first, and trip history.
- **Interactive trip calendar** in the profile showing which days you shopped and how good the basket was.
- **Personal & family profiles** (personal / family / both): allergens, conditions, goals and strict flags — stored on-device.
- **Privacy by design:** scans go to the server only as images/barcode; profile and basket stay in local storage / IndexedDB.

---

## Screenshots

| Home | Result |
|---|---|
| ![Home](docs/screenshots/home_final.png) | ![Result](docs/screenshots/prem3.png) |

| Cart | Trip calendar |
|---|---|
| ![Cart](docs/screenshots/basket1.png) | ![Calendar](docs/screenshots/cal1.png) |

### Recent mobile captures

| Live analysis result | Scanning overlay | Label preview during scan |
|---|---|---|
| ![Live result](docs/screenshots/shot_home2.png) | ![Scanning overlay](docs/screenshots/shot_result.png) | ![Label preview](docs/screenshots/shot_cart.png) |

---

## Tech stack

- **Next.js 16** (App Router) + **React 19** + **TypeScript**
- **Tailwind-free, inline-style design system** (mobile-safe for Chrome Android)
- **Motion** for springs/transitions, **Lucide** icons, **Recharts** + **three.js / react-three-fiber** for data-viz & 3D
- **Gemini** (free tier) for vision; **Open Food Facts / openFDA** for enrichment
- **Vitest** test suite (206 tests) — scoring fixtures locked (granola = 100, soda = 49) + regression coverage for v2.0 profiles, allergen overrides, API validation, and openFDA matching

---

## Project structure

```
src/
  app/            # Next.js routes (page, layout, /api/scan, /api/health)
  components/     # UI: CameraView, ResultView, HomeView, BottomNav, Supermarket,
                  #   TripsCalendar, ProfilePanel, viz/, three/
  lib/
    contracts/    # Zod schemas (ScanResult, stream events)
    engine/       # deterministic scoring, radar, lexicon
    server/       # OFF/openFDA lookup, scan pipeline, merge rules
    client/       # image prep, history (IndexedDB), prefs, nutrition view
  lib/i18n/       # es/en dictionary
docs/             # design-system, product specs, architecture, screenshots
```

---

## Getting started

```bash
npm install
cp .env.example .env.local   # add GEMINI_API_KEY (free tier works)
npm run dev                  # http://localhost:3000
npm test                     # 206 tests
npm run build                # production build
```

---

## Privacy

- Profile, basket and trip history are stored **only on your device**.
- The server receives the photo (or barcode) to run vision + lookups; no name, no account, no tracking.
- Delete everything any time from the profile.

## License

MIT — see LICENSE.
