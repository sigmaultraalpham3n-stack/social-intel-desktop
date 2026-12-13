# Developer setup

## Prerequisites (Windows)
- Node.js LTS (22.12+; installed: 26.15.0) and npm
- pnpm 12 (`npm install -g pnpm@12`; this Node build does not bundle corepack). pnpm 12 refuses packages published under 24h ago and uses `allowBuilds` in pnpm-workspace.yaml.
- Git

## Commands
| Command | Purpose |
|---|---|
| `pnpm install` | install all workspace dependencies (Electron downloads its binary) |
| `pnpm dev` | start the desktop app with hot reload |
| `pnpm typecheck` / `pnpm lint` / `pnpm test` | quality gates (also run in CI) |
| `pnpm secrets:check` | scan for committed credentials (also runs as a pre-commit hook) |
| `pnpm dist:win` | build the Windows NSIS installer |

## Database tests
Migrations live in `supabase/migrations`. Integration tests (RLS, owner claim, budget caps) run when `TEST_DATABASE_URL` points at a disposable database:
```bash
docker run -d --name sid-testdb -e POSTGRES_PASSWORD=testpw -p 54329:5432 supabase/postgres:17.6.1.054
psql "postgres://postgres:testpw@localhost:54329/postgres" -c "alter default privileges for role postgres in schema public revoke select, insert, update, delete on tables from anon, authenticated, service_role"  # secretlint-disable-line -- mimic hosted Supabase
for f in supabase/migrations/*.sql; do psql "postgres://postgres:testpw@localhost:54329/postgres" -v ON_ERROR_STOP=1 -q -f "$f"; done  # secretlint-disable-line -- throwaway local test DB
TEST_DATABASE_URL=postgres://postgres:testpw@localhost:54329/postgres pnpm test  # secretlint-disable-line -- throwaway local test DB
```
CI runs the same steps on every push. Never point TEST_DATABASE_URL at the real Supabase project.

## Troubleshooting
- `pnpm dev` says Electron failed to install: run `node node_modules/electron/install.js` once from `apps/desktop`.

## Rules
- Never put API keys or tokens in source files or `.env` files that are committed. Provider credentials live in Supabase Vault (see docs/architecture/ARCHITECTURE.md §8).
- Test fixtures must be clearly labelled as test data and must never be written to the production database.
- The renderer may not import Node or Electron modules (enforced by ESLint); all privileged work goes through allow-listed, zod-validated IPC.
