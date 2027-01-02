<div align="center">

# Pure Life Scanner

**Scan any food label. Understand what you eat. Decide in seconds.**

A free, privacy-first progressive web app (PWA) that extracts food labels with your camera and turns them into a **deterministic, auditable 0–100 health score**, normalized nutrition panel, ingredient audit, and verified safety radar — built for the supermarket aisle, home pantry, and product comparison.

<p align="center">
  <img src="https://img.shields.io/badge/Next.js-16-000000?style=for-the-badge&logo=next.js" alt="Next.js 16" />
  <img src="https://img.shields.io/badge/React-19-20232A?style=for-the-badge&logo=react&logoColor=61DAFB" alt="React 19" />
  <img src="https://img.shields.io/badge/TypeScript-5.9-3178C6?style=for-the-badge&logo=typescript&logoColor=white" alt="TypeScript" />
  <img src="https://img.shields.io/badge/Tests-206%20Passing-22c55e?style=for-the-badge&logo=vitest&logoColor=white" alt="206 Vitest Tests" />
  <img src="https://img.shields.io/badge/PWA-Offline%20Shell-0f766e?style=for-the-badge" alt="PWA" />
  <img src="https://img.shields.io/badge/License-MIT-blue?style=for-the-badge" alt="MIT License" />
</p>

> **Zero tracking. Zero accounts.** Health profiles, basket items, and shopping trip history never leave your device.

</div>

---

## Visual Showcase (v2.1 · Mobile 2× Retina)

Every screenshot below is captured live at mobile viewport (`412×915 @2×`), showing the **5-tab native dock**, **instant barcode lookup with official Wikimedia SVG brand logos**, **real product photography**, **cart analytics**, **score trend chart**, **unified health profile**, and **deterministic nutrition/ingredient visualizations**:

| Home + Barcode Lookup | Live Barcode (`Coca-Cola Zero`) | Supermarket Cart |
| :---: | :---: | :---: |
| <img src="docs/screenshots/v2_home.png" alt="Pure Life Scanner v2.1 Home with barcode bar and 5-tab dock" width="250" /> | <img src="docs/screenshots/v2_barcode_real.png" alt="Live Coca-Cola Zero Sugar lookup with OFF photo, Wikimedia SVG logo, UPCitemdb and openFDA badges" width="250" /> | <img src="docs/screenshots/v2_cart.png" alt="Dedicated supermarket cart with average score dial and distribution bar" width="250" /> |
| 3D leaf hero, single-line CTAs, keyless EAN/UPC lookup bar, and 5-slot native dock | **1.09 s** lookup (**0 AI tokens**): OFF photo + floating **official Wikimedia SVG logo** + source badges | Dedicated basket score (`73`), distribution bar, sugar/additive flags & worst-first swap priority |

| History & Score Trend | Health Profile (IndexedDB) | Nutrition Bars (`per 100g`) |
| :---: | :---: | :---: |
| <img src="docs/screenshots/v2_history.png" alt="History view with Recharts score trend chart, search and calendar toggle" width="250" /> | <img src="docs/screenshots/v2_profile.png" alt="Health profile synced directly to IndexedDB with allergen overrides" width="250" /> | <img src="docs/screenshots/ui_nutrition.png" alt="Normalized nutrition bars grouped by good, moderate, and base" width="250" /> |
| Recharts **AreaChart** trend, live search, score filters, and `Lista / Calendario` switcher | Personal health profile synced directly to **IndexedDB** (`OVERRIDE_ALLERGEN` + strict thresholds) | Grouped bars (`Destaca a tu favor`, `A moderar`, `Base energética`) |

| Ingredients Donut Chart | Score Overview (`49 / Malo`) | Safety Radar Timeline |
| :---: | :---: | :---: |
| <img src="docs/screenshots/ui_ingredients.png" alt="Ingredient classification donut chart" width="250" /> | <img src="docs/screenshots/ui_overview.png" alt="Score overview showing 49 Malo coral radial dial" width="250" /> | <img src="docs/screenshots/ui_radar.png" alt="Verified safety radar timeline and EU restriction alert" width="250" /> |
| Interactive classification donut (`38%` caution, `25%` red-flag, `38%` neutral) | Color-coded coral dial matching `Malo`, KPI tiles & `ES/EN` toggle | Verified timeline & regulatory card (`Regulation (EC) No 1333/2008`) |

---

## System Architecture

LLMs **never** decide the health score. Vision models only transcribe structured label fields validated with strict **Zod** schemas; every score, cap, override, and ingredient rating is computed deterministically by versioned rules (`rules@2.0.0`, `lexicon@1.0.0`).

```mermaid
flowchart LR
    subgraph Client["Client PWA (Browser / Android Chrome)"]
        CAM["CameraView\n+ Live Barcode Loop"]
        IMG["Image Prep\n≤1800px JPEG, no EXIF"]
        IDB["IndexedDB\n(History + Health Profile)"]
        UI["ResultView + Cart\n(Score Dial, Charts, ES/EN)"]
    end

    subgraph API["Next.js 16 Route Handler (/api/scan)"]
        RL["Rate Limit\n+ 16MB Guard\n+ Zod .strict()"]
        PIPE["scanPipeline.ts\nSSE Stream + AbortSignal"]
    end

    subgraph External["External Data & AI (Server-Side)"]
        VIS["Vision Extractor\n(Gemini / OpenAI)\nStructured JSON"]
        OFF["Open Food Facts\n(Barcode + Search\nBounded Cache)"]
        FDA["openFDA\n(Recall Enforcement\nWord-Boundary Match)"]
        RAD["Web Radar\n(Grounding + 30m Breaker\n→ Bing News RSS)"]
    end

    subgraph Engine["Deterministic Engine (Zero LLM)"]
        MRG["merge.ts\nMulti-Photo Fusion"]
        LEX["lexicon.ts\nVersioned Ingredients"]
        NUT["nutrition.ts\nPer 100 g/ml Normalization"]
        SCR["scoringCore.ts\nrules@2.0.0 + Caps"]
    end

    CAM --> IMG --> RL --> PIPE
    IDB -.->|"Anonymous rule flags only"| RL
    PIPE --> VIS & OFF
    VIS & OFF --> MRG
    MRG --> LEX & NUT
    MRG --> FDA & RAD
    LEX & NUT & FDA & RAD --> SCR
    SCR -->|"SSE result (ES + EN)"| UI
    UI --> IDB
```

---

## Real-Time SSE Streaming Pipeline

`POST /api/scan` streams structured Server-Sent Events (`text/event-stream`) with heartbeats and end-to-end `AbortSignal` cancellation so the user sees progress immediately and cancelled requests stop burning API quota.

```mermaid
sequenceDiagram
    autonumber
    actor User
    participant App as ScannerApp (PWA)
    participant API as POST /api/scan
    participant AI as Vision + Radar
    participant DB as OFF + openFDA
    participant Eng as Deterministic Engine

    User->>App: Capture label photo(s) + optional barcode
    App->>API: POST JSON (images, barcodeHint, profileFlags?)
    API-->>App: stage: decode (active)
    par Parallel Extraction & Lookup
        API->>AI: extractLabel(image, clientSignal)
        API->>DB: fetchOffProduct(barcodeHint)
    end
    API-->>App: stage: decode (done)
    API-->>App: stage: audit (active)
    API->>Eng: mergeExtractions(extractions, off)
    API-->>App: stage: audit (done)
    opt Missing core info
        API-->>App: request_photo (nutrition / ingredients / identity)
    end
    API-->>App: stage: glossary (active)
    API->>Eng: resolveIngredients() + curated restrictions
    API-->>App: partial (source: curated)
    API-->>App: stage: glossary (done)
    API-->>App: stage: radar (active)
    par Parallel Safety Verification
        API->>DB: fetchOpenFdaRecalls(lots, plant, dates)
        API->>AI: runWebRadar() [grounding → RSS fallback]
    end
    API-->>App: partial (source: openfda / web)
    opt Active recall without visible lot code
        API-->>App: request_photo (blocking: traceability)
    end
    API->>Eng: evaluateScore() + renderVerdict(es, en)
    API-->>App: result (validated ScanResult ES + EN + meta)
```

---

## Deterministic Scoring Engine (`rules@2.0.0`)

Every product starts at **100 points** and is evaluated strictly from normalized `per 100 g/ml` values, resolved lexicon entries, verified radar signals, and optional on-device health profile rules:

| Dimension | Rules / Caps | Notes |
| :--- | :--- | :--- |
| **Base Score** | `100` | Reproducible: same inputs + same version = identical score |
| **Nutrition Penalty Cap** | max `-50` | Added/total sugars, sodium, saturated fat, trans fat (`-15`) |
| **Ingredients Penalty Cap** | max `-30` | Harmful (`-6` each distinct), caution (`-2` each distinct) |
| **Radar Penalty Cap** | max `-20` | Possible recalls (`-10`), regulatory bans/restrictions (`-8`), negative studies (`-3`) |
| **Bonuses Cap** | max `+10` | Fiber, protein, beneficial ingredients (max 5), positive verified evidence (max 2), post-workout profile |
| **Hard Cap — Trans Fat / PHO** | `≤ 45` | Triggered when `trans_fat_g > 0` |
| **Hard Cap — Multiple Red Flags** | `≤ 49` | Triggered when ≥ 2 distinct harmful ingredients exist |
| **Override — Confirmed Recall** | `≤ 15` | Grade forced to `Retiro activo` (verified barcode/lot/plant/date match) |
| **Override — Declared Allergen** | `0` | Word-boundary & synonym matching (`gluten`, `peanuts`, `milk`, `soy`, `eggs`, `tree_nuts`, `shellfish`, `fish`, `sesame`) |
| **Strict Profile Modifiers** | Deduplicated | Hypertension (sodium) and diabetes (added sugar) share `hazardKey` with base rules so the strictest tier wins without double-penalizing |

### Grade Scale

| Score | Label | Meaning |
| :---: | :--- | :--- |
| `85–100` | **Excelente** | Solid choice based on legible label data |
| `70–84` | **Bueno** | Good balance with minor points to watch |
| `50–69` | **Regular** | Acceptable, with clear factors to moderate |
| `30–49` | **Malo** | Multiple nutrients or ingredients work against it |
| `0–29` | **Evitar** | Better to skip and pick a simpler alternative |
| Override | **Retiro activo** | Matches a verified official recall |
| Incomplete | **Datos insuficientes** | Missing normalizable nutrition panel or ingredients (`score = null`) |

---

## Core Features

- **Dual Modes:**
  - **Analysis** — single-product deep dive (`Resumen`, `Nutrición`, `Ingredientes`, `Alertas`).
  - **Cart (Supermarket)** — local basket sorted worst-first with aggregated score, sugar/sodium/harmful counters, item replacement, and interactive trip calendar.
- **Bilingual (`ES` / `EN`)** — full UI dictionary and server-generated bilingual verdicts and ingredient evidence notes.
- **Privacy by Design** — health profiles, allergies, basket, and history live exclusively in local **IndexedDB**; `/api/scan` receives only images/barcode and anonymous boolean/allergen rule flags.
- **Resilient Free-Tier Operation** — Gemini structured JSON outputs with transient `429/502/503/504` retry, **30-minute grounding circuit-breaker** falling back to Bing News RSS, bounded in-memory caches for Open Food Facts (`500` entries) and openFDA (`200` entries), and full offline PWA shell.

---

## Project Structure

```text
src/
├── app/
│   ├── api/
│   │   ├── health/route.ts       # Provider, model & engine version diagnostics
│   │   └── scan/route.ts         # Hardened SSE endpoint (rate limit, Zod, AbortController)
│   ├── globals.css
│   ├── layout.tsx
│   ├── manifest.ts               # PWA manifest
│   └── page.tsx
├── components/
│   ├── three/LeafScene3D.tsx     # Lazy-loaded Three.js / R3F hero scene
│   ├── viz/
│   │   ├── NutritionViz.tsx      # ScoreDial, NutrientBars, ScoreBreakdownChart, RadarSpark
│   │   └── PieChart3D.tsx        # Ingredient classification donut chart
│   ├── CameraView.tsx            # High-res camera + native live barcode loop
│   ├── ResultView.tsx            # Tabbed bilingual results view + sticky score bar
│   ├── ScannerApp.tsx            # Top-level app orchestrator & SSE runner
│   ├── ScanOverlay.tsx           # 4-stage real-time scanning overlay
│   ├── Supermarket.tsx           # Local cart & aggregated health report
│   ├── TripsCalendar.tsx         # Interactive shopping trips calendar
│   └── ProfilePanel.tsx          # On-device personal/family health profile
└── lib/
    ├── ai/                       # vision.ts, radar.ts (circuit-breaker), prompts.ts, urlKey.ts
    ├── client/                   # barcode.ts, image.ts, history.ts (IndexedDB), healthSync.ts
    ├── contracts/                # Zod schemas & SSE stream event types
    ├── demo/fixtures.ts          # Locked demo fixtures (granola = 100, soda = 49)
    ├── engine/                   # lexicon.ts, normalize.ts, nutrition.ts, scoringCore.ts, scoring.ts, buildResults.ts
    ├── i18n/dictionary.ts        # Full ES/EN localization dictionary
    └── server/                   # env.ts, merge.ts, openfoodfacts.ts, openfda.ts, newsSearch.ts, scanPipeline.ts
```

---

## Tech Stack

| Layer | Technologies |
| :--- | :--- |
| **Framework** | Next.js 16 (App Router), React 19, TypeScript 5.9 (`strict: true`) |
| **Validation & Contracts** | Zod 3.25 (`.strict()` end-to-end contracts for AI, API, and SSE) |
| **AI & External Data** | Google Gemini (`x-goog-api-key`) / OpenAI-compatible Vision, Open Food Facts API v2, openFDA Food Enforcement, Bing News RSS |
| **Data Viz & Motion** | Recharts, Three.js / React Three Fiber, Motion, Lucide Icons |
| **Local Storage** | IndexedDB (`idb`) + Service Worker offline shell |
| **Testing** | Vitest 3.2 (**11 suites, 206 tests**) |

---

## Getting Started

```bash
git clone https://github.com/Goanarchy/pure-life-scanner.git
cd pure-life-scanner
npm install
cp .env.example .env.local   # Add GEMINI_API_KEY (free tier supported)
npm run dev                  # http://localhost:3000
```

### Verification Commands

```bash
npm run typecheck            # TypeScript strict check
npm test                     # 11 test files, 206 tests
npm run build                # Production Next.js build
```

### Environment Variables

| Variable | Required | Purpose |
| :--- | :---: | :--- |
| `GEMINI_API_KEY` | Live mode | Google Gemini Vision & Radar key (free tier works; demo mode needs no key) |
| `OPENAI_API_KEY` | Optional | Alternative OpenAI-compatible Vision & Radar provider |
| `AI_PROVIDER` | Optional | Force `gemini` or `openai` |
| `OPENFDA_API_KEY` | Optional | Higher rate limit for openFDA recall enforcement queries |
| `FORCE_DEMO` | Optional | Set `1` to enforce demo-only mode on `/api/health` and `/api/scan` |
| `OFF_USER_AGENT` | Optional | Custom User-Agent header for Open Food Facts |

---

## License

MIT — see [LICENSE](LICENSE).
