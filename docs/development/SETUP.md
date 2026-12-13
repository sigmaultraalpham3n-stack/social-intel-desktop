# Developer setup

## Prerequisites (Windows)
- Node.js LTS (22.12+; installed: 26.15.0) and npm
- pnpm 10+ (`npm install -g pnpm`; this Node build does not bundle corepack)
- Git

## Commands
| Command | Purpose |
|---|---|
| `pnpm install` | install all workspace dependencies (Electron downloads its binary) |
| `pnpm dev` | start the desktop app with hot reload |
| `pnpm typecheck` / `pnpm lint` / `pnpm test` | quality gates (also run in CI) |
| `pnpm secrets:check` | scan for committed credentials (also runs as a pre-commit hook) |
| `pnpm dist:win` | build the Windows NSIS installer |

## Rules
- Never put API keys or tokens in source files or `.env` files that are committed. Provider credentials live in Supabase Vault (see docs/architecture/ARCHITECTURE.md §8).
- Test fixtures must be clearly labelled as test data and must never be written to the production database.
- The renderer may not import Node or Electron modules (enforced by ESLint); all privileged work goes through allow-listed, zod-validated IPC.
