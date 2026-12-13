# Notes for Claude sessions

- Spec owner: Jackson. Windows desktop only; never build mobile.
- Resume from PROGRESS.md; keep PROGRESS.md, TASKS.md, USER_ACTIONS.md, KNOWN_LIMITATIONS.md, CHANGELOG.md updated with each meaningful change.
- $20/month hard ceiling on paid external services; never enable paid services without Jackson's approval.
- Never fabricate metrics: unavailable values are `null` and shown as "Not available".
- Quality gates before commit: `pnpm typecheck && pnpm lint && pnpm test && pnpm secrets:check`.
