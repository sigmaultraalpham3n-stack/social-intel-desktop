# Notes for Claude sessions

- Spec owner: Jackson. Windows desktop only; never build mobile.
- Resume from PROGRESS.md; keep PROGRESS.md, TASKS.md, USER_ACTIONS.md, KNOWN_LIMITATIONS.md, CHANGELOG.md updated with each meaningful change.
- $20/month hard ceiling on paid external services; never enable paid services without Jackson's approval.
- Never fabricate metrics: unavailable values are `null` and shown as "Not available".
- Quality gates before commit: `pnpm typecheck && pnpm lint && pnpm test && pnpm secrets:check`.
- Downtime (Jackson's standing rule, 2026-12-15): EVERY new page, card, button flow or account-linking step must be registered in Downtime: add it to `DOWNTIME_FEATURES` in packages/shared/src/downtime.ts, wrap it in `<Paused feature="...">` where it renders (lib/downtime.tsx), and map any IPC action that uses it in `CHANNEL_FEATURES` / `PROFILE_ACTION_FEATURES`. New Edge Functions that link accounts call `downtimePause()` from runtime.ts. No migration needed.
