/** Errors adapters raise. `retryable` drives the retry policy; nothing here ever contains credentials. */
export class AdapterError extends Error {
  constructor(
    message: string,
    readonly kind: "auth" | "rate_limited" | "budget_blocked" | "not_available" | "upstream" | "network" | "invalid_response",
    readonly retryable: boolean,
    readonly retryAfterMs?: number,
    options?: { cause?: unknown },
  ) {
    super(message, options);
    this.name = "AdapterError";
  }
}
