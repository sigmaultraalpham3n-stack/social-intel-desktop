// Build-time values from apps/desktop/.env.local (see scripts/setup-desktop-env.mjs). Not secrets: the publishable
// key only identifies the project; data access is enforced by sign-in + row level security.
interface ImportMetaEnv {
  readonly MAIN_VITE_SUPABASE_URL?: string;
  readonly MAIN_VITE_SUPABASE_PUBLISHABLE_KEY?: string;
  /** Folder the PC builds installers into (apps/desktop/release); the app looks there for updates. */
  readonly MAIN_VITE_RELEASE_DIR?: string;
}
interface ImportMeta {
  readonly env: ImportMetaEnv;
}
// electron-vite copies files imported with ?asset next to the main bundle and returns their runtime path.
declare module "*?asset" {
  const path: string;
  export default path;
}
