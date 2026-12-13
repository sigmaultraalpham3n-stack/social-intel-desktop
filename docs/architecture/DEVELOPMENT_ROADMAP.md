# Development Roadmap

Follows the spec's execution order. A step is "done" only when its acceptance checks pass and PROGRESS.md records the test results.

| Step | Scope | Needs from Jackson | Done when |
|---|---|---|---|
| **1. Environment** | Inspect Windows version, Node, pnpm, Git, disk, project folder; scaffold monorepo | Approve PC access; install Node LTS + Git if missing; create GitHub repo (private) | `pnpm install`, `pnpm typecheck`, `pnpm lint`, `pnpm test` pass on your PC; empty Electron window opens |
| **2. Integration research** | PLATFORM_INTEGRATION_MATRIX.md (drafted) | Review; decide on third-party providers | You approve the matrix and budget split |
| **3. Architecture** | ARCHITECTURE.md, DATABASE_SCHEMA.md, this roadmap (drafted) | Review | You approve |
| **4. Backend** | Supabase project, migrations, RLS, auth (owner only), adapter SDK, budget guard, usage ledger, job runner, logging, error handling | Create free Supabase account + project; give me the project URL; install Supabase CLI (or let me do it via Remote Control) | Migration + RLS tests pass; budget guard tests (deny at cap) pass; a dummy job runs on schedule and logs |
| **5a. YouTube** | Charts, video refresh, comments sample, categories → genres | Google Cloud project + API key | Real most-popular videos stored with observations; quota tracker matches Google console |
| **5b. Twitch** | Top categories, streams, clips, VODs | Twitch developer app (Client ID/secret) | Live viewer snapshots stored every 20 min |
| **5c. X** | Counts + targeted post reads for watchlist terms, trends | X developer account, buy credits (your approval), set console limit | Spend matches ledger; stops at cap |
| **5d. Own accounts** | YouTube Analytics, Twitch, Instagram, Facebook Pages, Threads, Pinterest, TikTok Display | Developer apps for Meta, Pinterest, TikTok; connect accounts via OAuth | Performance numbers match each platform's own dashboard |
| **5e. Approval-gated discovery** | Threads keyword search, Instagram hashtag search, Pinterest Trends | Submit app reviews (I prepare text and screencast script) | Enabled only if approved; otherwise shown as unavailable |
| **5f. Optional third-party** | TikTok / Reddit public data via provider | Your explicit go-ahead | Off unless approved |
| **6. Trend engine** | Velocity, z-scores, stages, topics, embeddings, cross-platform matching, confidence, genre popularity, history | — | Unit tests on labelled TEST fixtures; scoring doc complete; real data produces ranked topics |
| **7. AI** | Haiku classification, Sonnet explanations/ideas, reliability analysis, caching, cost tracking | Anthropic Console account + API key; approve AI cap | Explanations cite stored evidence; AI spend appears in budget page; cap enforced |
| **8. Desktop UI** | All 14 sections, filters, genre explorer, charts, tables, saved items, shortcuts, settings | Feedback on look and feel | Playwright tests for navigation, filters, shortcuts; every view wired to backend |
| **9. Background** | Tray, close behaviour, toasts, pause/resume, restart recovery, sync worker | — | UI stays responsive under load; toasts fire when minimized; recovers after restart |
| **10. Full testing** | Unit, integration, API failure, auth, DB, budget, desktop, background, security, installer | Run installer on your PC | All suites green; security checklist done |
| **11. Release prep** | NSIS installer, update channel, backend deploy guide, env config, migrations, backups, user guide | Approve GitHub Releases for updates | Installer installs, launches, upgrades, uninstalls cleanly on your PC |

**Order of integrations** (most coverage per dollar first): YouTube → Twitch → own accounts → X → approval-gated → optional third-party.

**Rough effort:** Steps 1–4 a few working sessions; each integration roughly one session; trend engine and UI are the largest pieces. Approval-gated items depend on Meta/Pinterest review times (typically days to weeks), so their applications start early, in parallel with Step 4.
