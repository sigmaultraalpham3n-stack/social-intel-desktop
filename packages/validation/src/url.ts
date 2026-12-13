/**
 * Only http(s) URLs without embedded credentials may be opened in the system browser.
 * Blocks file:, javascript:, custom protocol handlers and similar.
 */
export function isSafeExternalUrl(input: unknown): input is string {
  if (typeof input !== "string" || input.length > 2048) return false;
  let url: URL;
  try {
    url = new URL(input);
  } catch {
    return false;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return false;
  if (url.username || url.password) return false;
  return url.hostname.length > 0;
}
