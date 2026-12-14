# Trendscope (Windows desktop)

Formerly "Social Intel" (renamed in 0.2.1). The repository names, the appId `app.socialintel.desktop`, the data folder `%APPDATA%\Social Intel` and the update feed keep the old name on purpose so existing installs keep updating. Website: https://sigmaultraalpham3n-stack.github.io/trendscope/

Personal AI-powered social intelligence platform for Windows 10/11. One user, no mobile app.

- Planning and decisions: [`docs/architecture`](docs/architecture), [`docs/integrations/PLATFORM_INTEGRATION_MATRIX.md`](docs/integrations/PLATFORM_INTEGRATION_MATRIX.md)
- Status: [`PROGRESS.md`](PROGRESS.md) · [`TASKS.md`](TASKS.md) · [`USER_ACTIONS.md`](USER_ACTIONS.md) · [`KNOWN_LIMITATIONS.md`](KNOWN_LIMITATIONS.md) · [`CHANGELOG.md`](CHANGELOG.md)
- Developer setup: [`docs/development/SETUP.md`](docs/development/SETUP.md)

## Quick start (Windows PowerShell)
```powershell
pnpm install
pnpm dev          # run the desktop app in development
pnpm typecheck; pnpm lint; pnpm test
pnpm dist:win     # build the NSIS installer into apps/desktop/release/
```
