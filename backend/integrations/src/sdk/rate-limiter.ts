/**
 * Token bucket: `capacity` requests, refilled continuously at `refillPerSec`.
 * `pauseUntil` lets an adapter honour a provider's Retry-After / Ratelimit-Reset header.
 */
export class TokenBucket {
  private tokens: number;
  private last: number;
  private pausedUntil = 0;

  constructor(
    private readonly capacity: number,
    private readonly refillPerSec: number,
    private readonly now: () => number = () => Date.now(),
    private readonly sleep: (ms: number) => Promise<void> = (ms) => new Promise((r) => setTimeout(r, ms)),
  ) {
    if (capacity <= 0 || refillPerSec <= 0) throw new Error("capacity and refill must be positive");
    this.tokens = capacity;
    this.last = now();
  }

  private refill(): void {
    const t = this.now();
    this.tokens = Math.min(this.capacity, this.tokens + ((t - this.last) / 1000) * this.refillPerSec);
    this.last = t;
  }

  /** Milliseconds until a token is available (0 = now). */
  waitTimeMs(): number {
    this.refill();
    const pause = Math.max(0, this.pausedUntil - this.now());
    const deficit = this.tokens >= 1 ? 0 : ((1 - this.tokens) / this.refillPerSec) * 1000;
    return Math.max(pause, Math.ceil(deficit));
  }

  async take(): Promise<void> {
    for (;;) {
      const wait = this.waitTimeMs();
      if (wait === 0) {
        this.tokens -= 1;
        return;
      }
      await this.sleep(wait);
    }
  }

  pauseUntil(epochMs: number): void {
    this.pausedUntil = Math.max(this.pausedUntil, epochMs);
  }
}
