# Architecture

Status: draft for review (Phase 1). Decisions marked **ADR-n** are recorded so later changes are deliberate.

## 1. Big picture

```
┌──────────────────────── Windows PC ────────────────────────┐        ┌──────────────── Supabase (Free plan) ────────────────┐
│ Electron app                                               │        │ Postgres + pgvector + pg_cron + pg_net + Vault        │
│  ├─ Main process: windows, tray, toasts, IPC, auto-update  │ HTTPS  │ Auth (single owner account, sign-ups disabled)        │
│  ├─ Preload: typed, minimal IPC bridge (contextBridge)     │◄──────►│ Row Level Security on every table (owner only)        │
│  ├─ Renderer: React UI (no Node, strict CSP)               │ Realtime│ Edge Functions (Deno/TypeScript):                    │
│  └─ Utility process: sync worker, local SQLite cache,      │        │   collect-<platform>  (one per adapter)               │
│      notification rules, manual refresh triggers           │        │   trend-engine        (scoring, stages, matching)     │
│ Local: SQLite cache, settings, safeStorage (DPAPI) tokens  │        │   ai-worker           (Claude classify/explain)       │
└────────────────────────────────────────────────────────────┘        │   oauth-callback      (own-account connections)       │
                                                                       │   budget-guard        (shared by all paid calls)      │
                                                                       └───────────────────────────────────────────────────────┘
                                                                                  │ official APIs (YouTube, Twitch, X, Meta, …)
```

**ADR-1 Stack:** Electron + React + TypeScript + Vite (via `electron-vite`), pnpm workspaces monorepo. Matches the spec; no alternative offers a big enough advantage. (Tauri would give a smaller installer but needs Rust and has weaker Windows toast/tray/updater ecosystem for this use.)

**ADR-2 Collection runs server-side.** Collectors run as Supabase Edge Functions on `pg_cron` schedules, so history keeps building when the PC is off or asleep, API credentials never touch the desktop, and the desktop stays a fast client. The desktop can also trigger any collector manually (Ctrl+R) through an authenticated function call.

**ADR-3 Supabase Free plan ($0).** Pro is $25/month and alone exceeds the ceiling. Free-plan constraints and how we handle them:
| Constraint | Handling |
|---|---|
| 500 MB database | Compact observation rows, per-platform retention, nightly roll-up of raw snapshots into hourly/daily aggregates, storage meter in Settings with alerts at 70/85/95% |
| Pauses after ~1 week without activity | Scheduled collectors generate daily DB activity; desktop also pings on launch; pause/resume shown in status |
| 500k Edge Function invocations | ~10–20k/month expected |
| 2 active projects | One project (`prod`); local Supabase via Docker optional for development |

## 2. Monorepo layout

```
/apps/desktop/src/{main,preload,renderer}
/packages/shared        constants, utils, logger (pino-style structured JSON)
/packages/types         domain types (ContentItem, Observation, Topic, …)
/packages/validation    zod schemas for IPC, API payloads, adapter output
/packages/api-client    typed Supabase client used by desktop
/packages/database      SQL migrations, seed (test-only), generated types
/packages/ui            design system: tokens, table, chart, card, sidebar
/backend/integrations   adapter per platform + adapter SDK (runs in Edge Functions)
/backend/trend-engine   scoring, growth, stage classification, matching, confidence
/backend/ai             Claude client, prompts, cache, cost accounting
/backend/notifications  alert rules, dedupe, digest
/backend/jobs           schedules, job runner, retries, dead-letter
/docs/{architecture,integrations,setup,development}
```
Backend packages are plain TypeScript that compile for Deno (Edge Functions) and Node (tests). The renderer never imports backend packages.

## 3. Integration adapters

Every platform implements one interface:

```ts
interface PlatformAdapter {
  id: PlatformId;                                   // 'youtube' | 'twitch' | …
  capabilities(): Promise<CapabilityReport>;        // live check of what this key/approval allows
  auth: AuthManager;                                // api key | app token | user OAuth, refresh handling
  collect(job: CollectJob, ctx: AdapterContext): Promise<RawBatch>;
  normalize(raw: RawBatch): NormalizedBatch;        // -> ContentItem / Observation / Creator / Hashtag / Sound
  costOf(job: CollectJob): CostEstimate;            // units, $ — checked by budget-guard BEFORE calling
}
```
`AdapterContext` gives each adapter: rate limiter (token bucket per provider, honours `Retry-After` / `Ratelimit-*` headers), budget guard, HTTP client with timeouts and retry (exponential backoff with jitter, max 3), usage recorder, structured logger. Every stored row keeps `source_provider`, `source_endpoint`, `fetched_at`, `source_url`, and the raw metric exactly as returned.

Capability reports drive the UI: a metric the platform does not provide renders as "Not available from <platform>", never as 0.

## 4. Data flow

1. `pg_cron` fires `collect-<platform>` (schedule per platform, e.g. YouTube charts every 3h, Twitch every 20 min, X 3×/day).
2. Adapter asks **budget-guard** for permission (estimated cost); denied → job skipped and logged as `budget_blocked`.
3. Raw data normalized and upserted: `content_items` (identity), `content_observations` (time-stamped metric snapshot).
4. Data-quality checks run on insert (duplicates, missing timestamps, metric regressions, implausible jumps, stale sources) → `data_quality_flags`. Source metrics are never edited.
5. `trend-engine` runs after collections (and hourly): growth rates, scores, stage classification, topic clustering, genre popularity, confidence.
6. `ai-worker` processes queued jobs only for *new or materially changed* items/topics (content hash), cheapest model first.
7. Notification rules evaluate new scores → `alerts` rows (deduped per topic + rule + 24h window).
8. Desktop receives changes through Supabase Realtime (alerts, job status) and pulls view data on demand, caching it in SQLite for instant/offline display.

## 5. Trend engine (summary; full spec in docs/architecture/TREND_SCORING.md during Step 6)

All scores are explainable: the UI shows each component and its weight.

- **Velocity** for an item: `v = Δmetric / Δhours` between consecutive observations (views, likes, comments, shares when available).
- **Relative velocity:** compare `log(1+v)` against the robust baseline (median and MAD) of items in the same platform + content type + genre over the last 7 days → z-score. This is what lets a small, fast-growing item outrank a huge, slow one.
- **Acceleration:** change in velocity across the last 3 observations.
- **Engagement rate:** (likes+comments+shares)/views where views exist; otherwise flagged "not calculable".
- **Topic score** = weighted sum of: relative velocity of member items (top-k mean), source diversity (independent creators), cross-platform presence (number of platforms with rising members), mention growth, freshness decay (half-life configurable), multiplied by a **confidence factor**.
- **Stage:** Established = high absolute size percentile (≥80th) with positive or flat growth; Emerging = mid size with sustained positive z ≥ 1.5 for ≥2 windows; Early-stage = small size (≤40th percentile) with z ≥ 2.5 and growing mentions/sources. Thresholds live in a settings table and are user-adjustable.
- **Cross-platform matching:** embeddings (`gte-small`, 384-d, pgvector) of titles/descriptions/hashtags/topic labels → candidate clusters by cosine similarity; ambiguous clusters (similarity in a grey band) are confirmed or split by Claude Haiku. Keyword overlap alone never merges topics.
- **Confidence:** High / Moderate / Low / Insufficient from number of observations, number of independent sources, platform count, data-quality flags and staleness.
- **Genre popularity:** sum of topic scores per genre over a rolling window; genre order in the filter panel is computed from this, never hardcoded.

## 6. AI layer

- Provider: Claude API. **Haiku 5.5** for classification (genre, content type, topic labels, cluster confirmation, suspicious-pattern triage). **Sonnet 5.5** for on-demand explanations, opportunity and content-idea generation, weekly digest.
- Inputs are built only from stored observations; every AI output records the item/topic IDs and observation IDs it used. Outputs are structured (JSON schema) with separate sections: *Observed facts* (with numbers + sources), *Interpretation*, *Prediction* (with stated uncertainty).
- Cost control: content-hash cache (unchanged input → reuse), Batch API for non-urgent classification (50% off), prompt caching for shared instructions, minimal fields sent (no full comment dumps), per-month AI cap enforced by budget-guard.

## 7. Budget manager

- `budget_limits` table: total ceiling ($20 hard) and per-provider caps; `api_usage` ledger: every paid call records units and estimated $ *before* (reservation) and actual *after*.
- Guard rules: deny when reservation would exceed provider cap or total cap; warn at 50/80/95%; optional paid features auto-disable at cap until next month or until you raise the cap.
- Provider-side limits are also configured (X console spending limit) as a second safety net.

## 8. Authentication and security

- **Supabase Auth:** one owner account (email + password + optional TOTP MFA). Public sign-ups disabled. RLS policies: `owner_id = auth.uid()` on every table; Edge Functions verify the JWT.
- **Provider credentials** (API keys, app secrets, OAuth refresh tokens) live in **Supabase Vault / Edge Function secrets**, never in the desktop or Git. You enter keys either in the Supabase dashboard or in the app's Settings screen, which sends them over HTTPS to a function that writes them to Vault and never returns them.
- **Own-account OAuth:** desktop opens the system browser → provider consent → redirect to `oauth-callback` Edge Function → tokens stored in Vault. Read-only scopes only; the app never publishes, edits, deletes or interacts.
- **Desktop:** `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`, strict CSP (no remote scripts, `img-src` limited to https thumbnails), allow-listed IPC channels validated with zod, `shell.openExternal` only for http(s) URLs after validation, navigation and `window.open` blocked, no `eval`/remote code. Supabase session tokens stored with Electron `safeStorage` (Windows DPAPI, tied to your Windows account).
- **Repo hygiene:** `.env*` git-ignored, `gitleaks` pre-commit hook and CI secret scan.

## 9. Desktop application

- Window: frameless-optional custom title bar, resizable, min 1100×700, remembers size/position/maximized state.
- Persistent collapsible sidebar with the 14 sections; command palette (Ctrl+K); shortcuts Ctrl+R refresh view, Ctrl+S save, Ctrl+, settings, Esc close, Ctrl+1…9 jump to sections, F5 alias for refresh.
- UI kit: React + TanStack Table (virtualized large tables) + TanStack Query (cache/stale indicators) + ECharts (time series, comparisons) + Radix primitives (menus, dialogs, tooltips, context menus) + react-resizable-panels. Near-black theme (#0A0A0B base), one accent colour, compact density.
- Every data view shows: last updated, data source, real-time vs delayed badge, confidence badge.
- **Tray:** setting "Closing the window: exit / minimize to tray". Tray menu: open, pause/resume monitoring, refresh now, quit.
- **Notifications:** Electron `Notification` (native Windows toasts, AppUserModelID set by installer) + in-app notification center; filters by genre, platform, importance, stage; quiet hours; dedupe.
- **Local storage:** `better-sqlite3` cache of recent views, saved items and settings; restart recovery restores last route, filters and panel layout.
- **Packaging:** `electron-builder` NSIS installer (x64), per-user install, Start-menu shortcut, uninstaller. **Updates:** `electron-updater` from GitHub Releases (free). Unsigned builds show a SmartScreen warning (signing is optional, paid).

## 10. Background operation

| Job | Where | Default schedule |
|---|---|---|
| Platform collectors | Edge Functions + pg_cron | per platform (YouTube 3h, Twitch 20m, X 3×/day, own accounts daily) |
| Trend engine | Edge Function | after each collection + hourly |
| AI classification | Edge Function | every 30 min, batches |
| Roll-up and retention | SQL (pg_cron) | nightly |
| Alerts | Edge Function | after trend engine |
| Desktop sync | Utility process | on launch if stale, on Realtime events, every 15 min while open |

Global **pause monitoring** switch (in app and tray) flips a `monitoring_enabled` flag that every scheduled job checks first. Job runs are recorded (`job_runs`) with status, duration, items, errors, next run.

## 11. Testing strategy

- Unit: vitest for trend math, normalizers, budget guard, validation.
- Adapter contract tests with recorded fixtures (clearly labelled `__fixtures__/TEST_DATA_*`), plus live smoke tests gated on real credentials.
- DB: migrations applied to a disposable Postgres (Supabase CLI local or Testcontainers); RLS tests confirm a second user can read nothing.
- Desktop: Playwright for Electron (navigation, filters, shortcuts, tray setting), IPC fuzz tests for validation.
- Installer: build NSIS on Windows, install/uninstall/upgrade test on your PC.
- Fixture data is never written to the production project (seed scripts refuse to run against it).

## 12. Complexity review

- One backend (Supabase) instead of a separate server: fewer moving parts, $0.
- One job mechanism (pg_cron → Edge Functions); desktop worker only handles sync/cache/notifications.
- No multi-tenant features, no public registration, no mobile.
- Single AI provider, two models.
- Deferred until justified: local embedding fallback, code signing, YouTube compliance audit for long history.
