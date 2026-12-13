import { AdapterError } from "./errors";
import type { TokenBucket } from "./rate-limiter";

export interface HttpOptions {
  fetch?: typeof fetch;
  limiter?: TokenBucket;
  timeoutMs?: number;
  maxRetries?: number;
  baseDelayMs?: number;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
  random?: () => number;
}

/** Parses Retry-After (seconds or HTTP date) into milliseconds from now. */
export function parseRetryAfter(value: string | null, now: number): number | undefined {
  if (!value) return undefined;
  const secs = Number(value);
  if (Number.isFinite(secs)) return Math.max(0, secs * 1000);
  const date = Date.parse(value);
  return Number.isNaN(date) ? undefined : Math.max(0, date - now);
}

/**
 * GET/POST JSON with timeout, rate limiting and retries (exponential backoff + jitter).
 * Retries: network errors, timeouts, 429 and 5xx. Never retries 4xx auth/validation errors.
 */
export async function requestJson<T>(url: string, init: RequestInit = {}, opts: HttpOptions = {}): Promise<{ data: T; response: Response }> {
  const doFetch = opts.fetch ?? fetch;
  const sleep = opts.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const now = opts.now ?? Date.now;
  const random = opts.random ?? Math.random;
  const maxRetries = opts.maxRetries ?? 3;
  const base = opts.baseDelayMs ?? 500;
  const timeoutMs = opts.timeoutMs ?? 20_000;

  let lastError: AdapterError | undefined;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    if (attempt > 0) {
      const backoff = lastError?.retryAfterMs ?? base * 2 ** (attempt - 1) * (0.5 + random());
      await sleep(backoff);
    }
    await opts.limiter?.take();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    let response: Response;
    try {
      response = await doFetch(url, { ...init, signal: controller.signal });
    } catch (err) {
      lastError = new AdapterError(`Network error calling ${new URL(url).host}`, "network", true, undefined, { cause: err });
      continue;
    } finally {
      clearTimeout(timer);
    }

    if (response.ok) {
      try {
        return { data: (await response.json()) as T, response };
      } catch (err) {
        throw new AdapterError("Response was not valid JSON", "invalid_response", false, undefined, { cause: err });
      }
    }

    const retryAfterMs = parseRetryAfter(response.headers.get("retry-after"), now());
    if (response.status === 429) {
      if (retryAfterMs !== undefined) opts.limiter?.pauseUntil(now() + retryAfterMs);
      lastError = new AdapterError("Rate limited by provider", "rate_limited", true, retryAfterMs);
    } else if (response.status === 401 || response.status === 403) {
      throw new AdapterError(`Provider rejected credentials or permission (HTTP ${response.status})`, "auth", false);
    } else if (response.status >= 500) {
      lastError = new AdapterError(`Provider error HTTP ${response.status}`, "upstream", true, retryAfterMs);
    } else if (response.status === 404) {
      throw new AdapterError("Provider has no data for this request (HTTP 404)", "not_available", false);
    } else {
      throw new AdapterError(`Request failed HTTP ${response.status}`, "upstream", false);
    }
  }
  throw lastError ?? new AdapterError("Request failed", "upstream", false);
}
