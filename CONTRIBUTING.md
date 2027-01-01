# Contributing to Pure Life Scanner

Thank you for your interest in contributing! This project follows a deterministic, privacy-first architecture. Please read this guide before submitting PRs.

## Development Setup

```bash
# 1. Fork & clone
git clone https://github.com/<your-user>/pure-life-scanner.git
cd pure-life-scanner

# 2. Install deps
npm ci

# 3. Copy env example
cp .env.example .env.local
# Add your GEMINI_API_KEY or OPENAI_API_KEY to .env.local

# 4. Run dev server
npm run dev
# → http://localhost:3000
```

## Code Standards

- **TypeScript strict** — `npm run typecheck` must pass
- **199 tests** — `npm test` must pass (Vitest)
- **ESLint + Prettier** — configured via `package.json`
- **Conventional Commits** — `feat:`, `fix:`, `chore:`, `docs:`, `refactor:`, `test:`

## Architecture Principles

1. **Extraction ≠ Interpretation** — LLM only transcribes visible text; never classifies, scores, or infers
2. **Deterministic Engine** — All scoring, classification, and verdicts in TypeScript (`src/lib/engine/`)
3. **Verifiable Sources** — Every Radar claim needs URL + date; LLM-invented URLs are discarded
4. **Privacy First** — No PII leaves device; keys only in `.env.local` (gitignored)
5. **Bilingual ES/EN** — All UI strings and generated notes in `src/lib/i18n/dictionary.ts`

## Project Structure

```
src/
  app/                    # Next.js App Router (pages, API routes)
  components/             # React components (UI, sheets, tabs)
  lib/
    contracts/            # Zod schemas (shared client/server)
    engine/               # Deterministic core (scoring, nutrition, lexicon)
    ai/                   # LLM adapters (vision, radar, prompts)
    server/               # Server-only logic (pipeline, openFDA, OFF)
    client/               # Browser-only logic (SSE, camera, history)
    i18n/                 # ES/EN dictionary + interpolation
    demo/                 # Golden fixtures (granola=100, soda=49)
tests/                    # Vitest (199 tests)
docs/                     # Architecture, JSON Schemas, prompts
scripts/                  # ADB helpers, icon generator
public/                   # SW, icons, manifest
```

## Adding a New Feature

1. **Define contracts first** — Zod schemas in `src/lib/contracts/schemas.ts`
2. **Implement deterministic logic** — Pure functions in `src/lib/engine/`
3. **Add tests** — Vitest files in `tests/` (unit + integration)
4. **Wire UI** — Components in `src/components/`
5. **Update i18n** — Add ES/EN keys to `src/lib/i18n/dictionary.ts`
6. **Run full suite** — `npm run typecheck && npm test && npm run build`

## Testing

```bash
npm test              # All 199 tests
npm test -- --run     # CI mode (no watch)
npm test scoring      # Specific file
npm test -- --reporter=verbose
```

### Test Categories

| File | Purpose |
|------|---------|
| `scoring.test.ts` | Score tiers, caps, bonuses, overrides, profile v2.0 modifiers |
| `nutrition.test.ts` | Serving parsing, 100g scaling, red flags |
| `normalize.test.ts` | Text normalization, E-codes, lexicon matching |
| `ai.test.ts` | JSON extraction, Radar citation verification |
| `buildResults.test.ts` | Golden fixtures (granola=100, soda=49) |
| `merge.test.ts` | Multi-photo fusion, OFF enrichment |
| `pipeline.test.ts` | SSE demo, cancellation, config errors |
| `api.test.ts` | Real `POST /api/scan` with `Request` |
| `geminiTransport.test.ts` | Structured Outputs, `x-goog-api-key`, 503 retry |
| `openfda.test.ts` | Key only in fetch, clean `sourceUrl` |
| `newsFallback.test.ts` | Bing RSS parsing, grounding→RSS verification |

## Pull Request Checklist

- [ ] `npm run typecheck` passes
- [ ] `npm test` passes (199 tests)
- [ ] `npm run build` passes
- [ ] New tests added for new logic
- [ ] ES/EN strings added to `dictionary.ts`
- [ ] No hardcoded strings in components
- [ ] No PII in server logs or responses
- [ ] Deterministic logic only (no LLM scoring/classification)
- [ ] Updated relevant docs (`docs/`, `README.md`)

## Reporting Issues

Use the GitHub issue template. Include:

1. **Environment**: Node version, OS, browser (for UI bugs)
2. **Reproduction**: Minimal steps, demo vs live mode
3. **Expected vs Actual**: Screenshots if UI-related
4. **Logs**: Browser console, server output, `adb logcat` if Android

## Code of Conduct

This project follows the [Contributor Covenant](https://www.contributor-covenant.org/version/2/1/code_of_conduct/). Be respectful, inclusive, and constructive.

## License

By contributing, you agree that your contributions will be licensed under the [MIT License](LICENSE).