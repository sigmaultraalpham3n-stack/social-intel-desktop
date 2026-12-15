/**
 * The redirect URI Google must send people back to after "Connect YouTube Analytics".
 * GOOGLE_REDIRECT_URI (an https address, normally the website relay https://trendscopeapp.github.io/oauth/google/)
 * wins when set, so Google's consent screen shows the verified website domain. Otherwise it's the google-oauth
 * function's own Supabase address, as before. The same value must be used for the authorize link and the code exchange.
 */
export function googleRedirectUri(override: string | undefined, supabaseUrl: string | undefined): string {
  const o = (override ?? "").trim();
  if (/^https:\/\/[^\s?#]+$/.test(o)) return o;
  return `${supabaseUrl ?? ""}/functions/v1/google-oauth`;
}
