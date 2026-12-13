# Tasks

## Step 1 — Environment
- [x] Inspect Windows version, Node, pnpm, Git, disk space
- [x] Install Node.js LTS + Git + pnpm (+ optional VS C++ Build Tools fallback for native modules)
- [x] Create repo and monorepo scaffold (pnpm workspaces, TS strict, ESLint, Prettier, Vitest)
- [x] Electron + Vite + React shell with secure defaults
- [x] secretlint pre-commit + CI + .gitignore for secrets
- [x] Launch shell on Jackson's PC and build NSIS installer
- [ ] App icon (Step 8)

## Step 2–3 — Research & architecture
- [x] Platform integration matrix
- [x] Architecture, database schema, roadmap drafts
- [ ] Jackson approval

## Step 4 — Backend
- [x] Migrations, RLS, owner claim (tested locally)
- [ ] Apply migrations to Jackson's Supabase project; create owner user; disable sign-ups
- [x] Adapter SDK, rate limiter, budget guard (SQL), usage ledger
- [ ] Supabase-backed BudgetGuard/CollectionStore/JobStore + Edge Function wrapper
- [x] Job runner with job_runs logging
- [ ] pg_cron schedules
