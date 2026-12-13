// Build-time values from apps/desktop/.env.local (see scripts/setup-desktop-env.mjs). Not secrets: the publishable
// key only identifies the project; data access is enforced by sign-in + row level security.
interface ImportMetaEnv {
  readonly MAIN_VITE_SUPABASE_URL?: string;
  readonly MAIN_VITE_SUPABASE_PUBLISHABLE_KEY?: string;
}
interface ImportMeta {
  readonly env: ImportMetaEnv;
}
