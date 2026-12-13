Edge Functions are generated from `backend/edge/src/*.ts` by `pnpm build:functions` (esbuild bundle).
`bundle.js` files are not committed. Deploy with `node scripts/deploy-backend.mjs`.
JWT verification is disabled at the gateway because each function authorizes callers itself
(scheduler secret header, or a signed-in owner's token).
